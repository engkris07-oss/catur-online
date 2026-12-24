import { DurableObject } from "cloudflare:workers";
import { Chess } from "chess.js";

type Warna = "white" | "black";

type Env = {
  OWNER_USERNAME: string;
  OWNER_PASSWORD: string;
  OWNER_SESSION_SECRET: string;
};

const encoder = new TextEncoder();

function encodeBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function decodeBase64Url(value: string): Uint8Array {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - base64.length % 4) % 4));
  const hasil = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    hasil[i] = binary.charCodeAt(i);
  }
  return hasil;
}

async function kunciSesiPemilik(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw", encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false, ["sign", "verify"]
  );
}

async function buatSesiPemilik(secret: string) {
  const expiresAt = Date.now() + 12 * 60 * 60 * 1000;
  const payload = encodeBase64Url(
    encoder.encode(JSON.stringify({ exp: expiresAt }))
  );
  const key = await kunciSesiPemilik(secret);
  const signature = await crypto.subtle.sign(
    "HMAC", key, encoder.encode(payload)
  );
  return {
    token: `${payload}.${encodeBase64Url(new Uint8Array(signature))}`,
    expiresAt
  };
}

async function sesiPemilikSah(
  request: Request, secret: string
): Promise<boolean> {
  try {
    const header = request.headers.get("Authorization") || "";
    if (!header.startsWith("Bearer ")) return false;

    const bagian = header.slice(7).split(".");
    if (bagian.length !== 2) return false;

    const payload = JSON.parse(
      new TextDecoder().decode(decodeBase64Url(bagian[0]))
    ) as { exp?: number };

    if (typeof payload.exp !== "number" || payload.exp <= Date.now()) {
      return false;
    }

    const key = await kunciSesiPemilik(secret);
    const tandaTangan = decodeBase64Url(bagian[1]);
    const dataPesan = encoder.encode(bagian[0]);

    return crypto.subtle.verify(
      "HMAC",
      key,
      tandaTangan.buffer as ArrayBuffer,
      dataPesan.buffer as ArrayBuffer
    );
  } catch {
    return false;
  }
}

type Pemain = {
  nama: string;
  warna: Warna;
  token: string;
};

type DataRuang = {
  kode: string;
  idPertandingan?: string;
  status: "waiting" | "playing" | "finished";
  pemain: Pemain[];
  dibuat: number;
  fen: string;
  riwayat: string[];
  waktuPutih?: number;
  waktuHitam?: number;
  jamAktif?: Warna | null;
  jamMulai?: number | null;
  pemenang?: Warna | null;
  alasanSelesai?: "skakmat" | "seri" | "waktu";
  rematchSetuju?: Warna[];
  linkAktif?: boolean;
};

function dataPublik(data: DataRuang) {
  const sekarang = Date.now();
  const berjalan = data.jamAktif && data.jamMulai
    ? Math.max(0, sekarang - data.jamMulai)
    : 0;

  return {
    kode: data.kode,
    status: data.status,
    pemain: data.pemain.map(({ nama, warna }) => ({ nama, warna })),
    dibuat: data.dibuat,
    fen: data.fen,
    riwayat: data.riwayat,
    waktuPutih: Math.max(0, (data.waktuPutih ?? 600000) -
      (data.jamAktif === "white" ? berjalan : 0)),
    waktuHitam: Math.max(0, (data.waktuHitam ?? 600000) -
      (data.jamAktif === "black" ? berjalan : 0)),
    jamAktif: data.jamAktif ?? null,
    jamMulai: data.jamMulai ?? null,
    pemenang: data.pemenang ?? null,
    alasanSelesai: data.alasanSelesai ?? null,
    rematchSetuju: data.rematchSetuju ?? [],
    linkAktif: data.linkAktif !== false
  };
}

function kirim(ws: WebSocket, data: unknown) {
  try {
    ws.send(JSON.stringify(data));
  } catch {
    // Koneksi mungkin sudah terputus.
  }
}

export class ChessRoom extends DurableObject {
  private async simpanHasilPertandingan(data: DataRuang): Promise<void> {
    if (!data.idPertandingan) {
      data.idPertandingan = crypto.randomUUID();
    }

    // Simpan ID pada ruang agar pengiriman ulang tidak membuat catatan ganda.
    await this.ctx.storage.put("ruang", data);

    const putih = data.pemain.find((p) => p.warna === "white");
    const hitam = data.pemain.find((p) => p.warna === "black");
    const pemainMenang = data.pemenang
      ? data.pemain.find((p) => p.warna === data.pemenang)
      : undefined;

    const catatan = {
      id: data.idPertandingan,
      kode: data.kode,
      putih: putih?.nama ?? "Tidak diketahui",
      hitam: hitam?.nama ?? "Tidak diketahui",
      pemenang: data.pemenang ?? null,
      namaPemenang: pemainMenang?.nama ?? null,
      alasanSelesai: data.alasanSelesai ?? "seri",
      selesaiPada: Date.now()
    };

    const namespace = (this.ctx.exports as unknown as { ChessRoom: unknown }).ChessRoom as NamespaceRoom;
    const penyimpanan = namespace.get(
      namespace.idFromName("__owner_match_history__")
    );

    const response = await penyimpanan.fetch(
      new Request("https://room.internal/match-history", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(catatan)
      })
    );

    if (!response.ok) {
      throw new Error("Server menolak penyimpanan riwayat pertandingan.");
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const data = await this.ctx.storage.get<DataRuang>("ruang");

    if (url.pathname === "/match-history") {
      type CatatanPertandingan = {
        id: string;
        kode: string;
        putih: string;
        hitam: string;
        pemenang: Warna | null;
        namaPemenang: string | null;
        alasanSelesai: "skakmat" | "seri" | "waktu";
        selesaiPada: number;
      };

      if (request.method === "GET") {
        const riwayat =
          await this.ctx.storage.get<CatatanPertandingan[]>(
            "riwayat-pertandingan"
          ) ?? [];

        return Response.json({ ok: true, riwayat });
      }

      if (request.method === "POST") {
        const catatan =
          await request.json() as CatatanPertandingan;

        if (
          !catatan.id ||
          !catatan.kode ||
          !catatan.putih ||
          !catatan.hitam
        ) {
          return Response.json(
            { ok: false, error: "Data pertandingan tidak lengkap." },
            { status: 400 }
          );
        }

        const riwayat =
          await this.ctx.storage.get<CatatanPertandingan[]>(
            "riwayat-pertandingan"
          ) ?? [];

        if (!riwayat.some((item) => item.id === catatan.id)) {
          riwayat.unshift(catatan);
          await this.ctx.storage.put("riwayat-pertandingan", riwayat);
        }

        return Response.json({ ok: true });
      }
    }

    if (
      url.pathname === "/owner-settings" &&
      (request.method === "GET" || request.method === "POST")
    ) {
      let pengaturan = await this.ctx.storage.get<{ aktif?: boolean }>(
        "pengaturan-pemilik"
      );

      if (request.method === "POST") {
        const body = await request.json() as { aktif?: boolean };

        if (typeof body.aktif !== "boolean") {
          return Response.json(
            { ok: false, error: "Status pembuatan ruang tidak valid." },
            { status: 400 }
          );
        }

        pengaturan = { aktif: body.aktif };
        await this.ctx.storage.put("pengaturan-pemilik", pengaturan);
      }

      return Response.json({
        ok: true,
        aktif: pengaturan?.aktif !== false
      });
    }

    if (url.pathname === "/create" && request.method === "POST") {
      if (data) {
        return Response.json(
          { ok: false, error: "Ruang sudah dibuat." },
          { status: 409 }
        );
      }

      const body = await request.json() as { nama?: string };
      const nama = body.nama?.trim();

      if (!nama) {
        return Response.json(
          { ok: false, error: "Nama pemain wajib diisi." },
          { status: 400 }
        );
      }

      const token = crypto.randomUUID();
      const game = new Chess();

      const ruang: DataRuang = {
        kode: url.searchParams.get("kode") || "",
        status: "waiting",
        pemain: [{ nama, warna: "white", token }],
        dibuat: Date.now(),
        fen: game.fen(),
        riwayat: [],
        linkAktif: true
      };

      await this.ctx.storage.put("ruang", ruang);

      return Response.json({
        ok: true,
        token,
        ruang: dataPublik(ruang)
      });
    }

    if (url.pathname === "/join" && request.method === "POST") {
      if (!data) {
        return Response.json(
          { ok: false, error: "Ruang tidak ditemukan." },
          { status: 404 }
        );
      }

      const body = await request.json() as { nama?: string; token?: string };
      const nama = body.nama?.trim();

      if (!nama) {
        return Response.json(
          { ok: false, error: "Nama pemain wajib diisi." },
          { status: 400 }
        );
      }

      // Token yang cocok berarti pemain lama sedang masuk kembali.
      const pemainLama = body.token
        ? data.pemain.find((p) => p.token === body.token)
        : undefined;

      if (pemainLama) {
        return Response.json({
          ok: true,
          token: pemainLama.token,
          warna: pemainLama.warna,
          ruang: dataPublik(data)
        });
      }

      if (data.linkAktif === false) {
        return Response.json(
          { ok: false, error: "Link ruang ini sedang dinonaktifkan oleh pemilik." },
          { status: 403 }
        );
      }

      if (data.status !== "waiting" || data.pemain.length >= 2) {
        return Response.json(
          { ok: false, error: "Ruang sudah penuh atau belum tersedia." },
          { status: 409 }
        );
      }

      const token = crypto.randomUUID();
      const warna: Warna = data.pemain.some(
        (p) => p.warna === "white"
      ) ? "black" : "white";

      data.pemain.push({ nama, warna, token });

      const game = new Chess();
      data.fen = game.fen();
      data.riwayat = [];
      data.status = "playing";
      data.waktuPutih = 600000;
      data.waktuHitam = 600000;
      data.jamAktif = "white";
      data.jamMulai = Date.now();
      data.pemenang = null;
      data.alasanSelesai = undefined;
      data.rematchSetuju = [];

      await this.ctx.storage.put("ruang", data);
      await this.ctx.storage.setAlarm(data.jamMulai + data.waktuPutih);

      return Response.json({
        ok: true,
        token,
        warna,
        ruang: dataPublik(data)
      });
    }

    if (url.pathname === "/rematch" && request.method === "POST") {
      if (!data || data.status !== "finished") {
        return Response.json(
          { ok: false, error: "Pertandingan belum selesai atau ruang tidak tersedia." },
          { status: 409 }
        );
      }

      const body = await request.json() as { token?: string };
      const pemain = data.pemain.find((p) => p.token === body.token);

      if (!pemain || data.pemain.length !== 2) {
        return Response.json(
          { ok: false, error: "Identitas pemain tidak sah." },
          { status: 403 }
        );
      }

      const setuju = new Set(data.rematchSetuju ?? []);
      setuju.add(pemain.warna);
      data.rematchSetuju = Array.from(setuju);

      if (data.rematchSetuju.includes("white") &&
          data.rematchSetuju.includes("black")) {
        const game = new Chess();
        data.fen = game.fen();
        data.riwayat = [];
        data.status = "playing";
        data.waktuPutih = 600000;
        data.waktuHitam = 600000;
        data.jamAktif = "white";
        data.jamMulai = Date.now();
        data.pemenang = null;
        data.alasanSelesai = undefined;
        data.rematchSetuju = [];

        await this.ctx.storage.setAlarm(data.jamMulai + data.waktuPutih);
      }

      await this.ctx.storage.put("ruang", data);

      return Response.json({
        ok: true,
        mulaiUlang: data.status === "playing",
        ruang: dataPublik(data)
      });
    }

    if (url.pathname === "/leave" && request.method === "POST") {
      if (!data) {
        return Response.json(
          { ok: false, error: "Ruang tidak ditemukan." },
          { status: 404 }
        );
      }

      const body = await request.json() as { token?: string };
      const token = body.token;

      const indeks = data.pemain.findIndex((p) => p.token === token);
      if (!token || indeks < 0) {
        return Response.json(
          { ok: false, error: "Identitas pemain tidak sah." },
          { status: 403 }
        );
      }

      data.pemain.splice(indeks, 1);

      // Hentikan koneksi milik pemain yang keluar.
      for (const koneksi of this.ctx.getWebSockets()) {
        const identitas = koneksi.deserializeAttachment() as {
          token?: string;
        } | null;

        if (identitas?.token === token) {
          try {
            koneksi.close(1000, "Pemain keluar");
          } catch {}
        }
      }

      await this.ctx.storage.deleteAlarm();

      if (data.pemain.length === 0) {
        await this.ctx.storage.delete("ruang");
        return Response.json({ ok: true, kosong: true });
      }

      // Pemain tersisa menunggu pengganti.
      data.status = "waiting";
      data.fen = new Chess().fen();
      data.riwayat = [];
      data.waktuPutih = 600000;
      data.waktuHitam = 600000;
      data.jamAktif = null;
      data.jamMulai = null;
      data.pemenang = null;
      data.alasanSelesai = undefined;
      data.rematchSetuju = [];

      await this.ctx.storage.put("ruang", data);

      const pembaruan = {
        type: "state",
        ruang: dataPublik(data)
      };

      for (const koneksi of this.ctx.getWebSockets()) {
        kirim(koneksi, pembaruan);
      }

      return Response.json({
        ok: true,
        ruang: dataPublik(data)
      });
    }

    if (
      url.pathname === "/owner-link" &&
      (request.method === "GET" || request.method === "POST")
    ) {
      if (!data) {
        return Response.json(
          { ok: false, error: "Ruang tidak ditemukan." },
          { status: 404 }
        );
      }

      if (request.method === "POST") {
        const body = await request.json() as { aktif?: boolean };

        if (typeof body.aktif !== "boolean") {
          return Response.json(
            { ok: false, error: "Status link tidak valid." },
            { status: 400 }
          );
        }

        data.linkAktif = body.aktif;
        await this.ctx.storage.put("ruang", data);
      }

      return Response.json({ ok: true, ruang: dataPublik(data) });
    }

    if (url.pathname === "/status") {
      if (!data) {
        return Response.json(
          { ok: false, error: "Ruang tidak ditemukan." },
          { status: 404 }
        );
      }

      return Response.json({ ok: true, ruang: dataPublik(data) });
    }

    if (url.pathname === "/ws" && request.headers.get("Upgrade") === "websocket") {
      if (!data || data.status === "waiting") {
        return Response.json(
          { ok: false, error: "Ruang belum siap dimainkan." },
          { status: 409 }
        );
      }

      const token = url.searchParams.get("token");
      const pemain = data.pemain.find((p) => p.token === token);

      if (!pemain) {
        return Response.json(
          { ok: false, error: "Identitas pemain tidak sah." },
          { status: 403 }
        );
      }

      const pasangan = new WebSocketPair();
      const client = pasangan[0];
      const server = pasangan[1];

      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({
        warna: pemain.warna,
        token: pemain.token
      });

      kirim(server, {
        type: "state",
        ruang: dataPublik(data),
        warnaSaya: pemain.warna
      });

      return new Response(null, {
        status: 101,
        webSocket: client
      });
    }

    return Response.json(
      { ok: false, error: "Endpoint tidak ditemukan." },
      { status: 404 }
    );
  }

  async alarm(): Promise<void> {
    const data = await this.ctx.storage.get<DataRuang>("ruang");
    if (!data || data.status !== "playing" || !data.jamAktif || !data.jamMulai) {
      return;
    }

    const sekarang = Date.now();
    const berjalan = Math.max(0, sekarang - data.jamMulai);
    const sisa = data.jamAktif === "white"
      ? (data.waktuPutih ?? 600000) - berjalan
      : (data.waktuHitam ?? 600000) - berjalan;

    if (sisa > 0) {
      await this.ctx.storage.setAlarm(sekarang + sisa);
      return;
    }

    const kalah = data.jamAktif;
    data.waktuPutih = data.jamAktif === "white" ? 0 : (data.waktuPutih ?? 600000);
    data.waktuHitam = data.jamAktif === "black" ? 0 : (data.waktuHitam ?? 600000);
    data.pemenang = kalah === "white" ? "black" : "white";
    data.alasanSelesai = "waktu";
    data.rematchSetuju = [];
    data.status = "finished";
    data.jamAktif = null;
    data.jamMulai = null;

    await this.ctx.storage.put("ruang", data);
    await this.ctx.storage.deleteAlarm();

    try {
      await this.simpanHasilPertandingan(data);
    } catch (error) {
      console.error("Gagal menyimpan hasil pertandingan:", error);
    }

    const pembaruan = {
      type: "state",
      ruang: dataPublik(data)
    };

    for (const koneksi of this.ctx.getWebSockets()) {
      kirim(koneksi, pembaruan);
    }
  }

  async webSocketMessage(
    ws: WebSocket,
    message: string | ArrayBuffer
  ): Promise<void> {
    if (typeof message !== "string") return;

    const identitas = ws.deserializeAttachment() as {
      warna?: Warna;
      token?: string;
    } | null;

    if (!identitas?.warna || !identitas.token) return;

    const data = await this.ctx.storage.get<DataRuang>("ruang");
    if (!data || data.status !== "playing") return;

    const pemain = data.pemain.find(
      (p) => p.token === identitas.token
    );

    if (!pemain || pemain.warna !== identitas.warna) return;

    let pesan: {
      type?: string;
      from?: string;
      to?: string;
      promotion?: string;
    };

    try {
      pesan = JSON.parse(message);
    } catch {
      kirim(ws, { type: "error", error: "Pesan tidak valid." });
      return;
    }

    if (pesan.type !== "move" || !pesan.from || !pesan.to) return;

    const game = new Chess(data.fen);
    const giliran: Warna = game.turn() === "w" ? "white" : "black";

    if (giliran !== pemain.warna) {
      kirim(ws, {
        type: "error",
        error: "Belum giliranmu."
      });
      return;
    }

    const sekarang = Date.now();
    const jamAktif = data.jamAktif ?? giliran;
    const jamMulai = data.jamMulai ?? sekarang;
    const berjalan = jamAktif === giliran
      ? Math.max(0, sekarang - jamMulai)
      : 0;

    const sisaSebelumLangkah = giliran === "white"
      ? (data.waktuPutih ?? 600000) - berjalan
      : (data.waktuHitam ?? 600000) - berjalan;

    if (sisaSebelumLangkah <= 0) {
      if (giliran === "white") data.waktuPutih = 0;
      else data.waktuHitam = 0;

      data.status = "finished";
      data.pemenang = giliran === "white" ? "black" : "white";
      data.alasanSelesai = "waktu";
      data.rematchSetuju = [];
      data.jamAktif = null;
      data.jamMulai = null;

      await this.ctx.storage.put("ruang", data);
      await this.ctx.storage.deleteAlarm();

      try {
        await this.simpanHasilPertandingan(data);
      } catch (error) {
        console.error("Gagal menyimpan hasil pertandingan:", error);
      }

      const pembaruan = { type: "state", ruang: dataPublik(data) };
      for (const koneksi of this.ctx.getWebSockets()) {
        kirim(koneksi, pembaruan);
      }
      return;
    }

    try {
      game.move({
        from: pesan.from,
        to: pesan.to,
        promotion: pesan.promotion || "q"
      });

      if (giliran === "white") {
        data.waktuPutih = Math.max(0, (data.waktuPutih ?? 600000) - berjalan);
      } else {
        data.waktuHitam = Math.max(0, (data.waktuHitam ?? 600000) - berjalan);
      }

      data.fen = game.fen();
      data.riwayat = game.history();

      if (game.isGameOver()) {
        data.status = "finished";
        data.jamAktif = null;
        data.jamMulai = null;
        data.pemenang = game.isCheckmate()
          ? (game.turn() === "w" ? "black" : "white")
          : null;
        data.alasanSelesai = game.isCheckmate() ? "skakmat" : "seri";
        data.rematchSetuju = [];
        await this.ctx.storage.deleteAlarm();
      } else {
        data.jamAktif = game.turn() === "w" ? "white" : "black";
        data.jamMulai = Date.now();

        const waktuBerikutnya = data.jamAktif === "white"
          ? (data.waktuPutih ?? 600000)
          : (data.waktuHitam ?? 600000);

        await this.ctx.storage.setAlarm(data.jamMulai + waktuBerikutnya);
      }

      await this.ctx.storage.put("ruang", data);

      if (data.status === "finished") {
        try {
          await this.simpanHasilPertandingan(data);
        } catch (error) {
          console.error("Gagal menyimpan hasil pertandingan:", error);
        }
      }

      const pembaruan = {
        type: "state",
        ruang: dataPublik(data)
      };

      for (const koneksi of this.ctx.getWebSockets()) {
        kirim(koneksi, pembaruan);
      }
    } catch {
      kirim(ws, {
        type: "error",
        error: "Langkah catur tidak sah."
      });
    }
  }

}

function buatKode(): string {
  const karakter = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const nilai = new Uint32Array(6);
  crypto.getRandomValues(nilai);

  return Array.from(
    nilai,
    (angka) => karakter[angka % karakter.length]
  ).join("");
}

type NamespaceRoom = {
  idFromName(name: string): unknown;
  get(id: unknown): {
    fetch(request: Request | string): Promise<Response>;
  };
};

export default {
  async fetch(
    request: Request,
    env: Env,
    ctx: { exports: Record<string, unknown> }
  ): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api/owner/login" && request.method === "POST") {
      if (
        !env.OWNER_USERNAME ||
        !env.OWNER_PASSWORD ||
        !env.OWNER_SESSION_SECRET
      ) {
        return Response.json(
          { ok: false, error: "Akun pemilik belum dikonfigurasi di Cloudflare." },
          { status: 503 }
        );
      }

      const body = await request.json() as {
        username?: string;
        password?: string;
      };

      if (
        body.username !== env.OWNER_USERNAME ||
        body.password !== env.OWNER_PASSWORD
      ) {
        return Response.json(
          { ok: false, error: "Username atau password pemilik salah." },
          { status: 401 }
        );
      }

      return Response.json({
        ok: true,
        ...await buatSesiPemilik(env.OWNER_SESSION_SECRET)
      });
    }

    const kelolaLink = url.pathname.match(
      /^\/api\/owner\/rooms\/([A-Z0-9]+)\/link$/
    );

    if (
      kelolaLink &&
      (request.method === "GET" || request.method === "POST")
    ) {
      if (
        !env.OWNER_SESSION_SECRET ||
        !(await sesiPemilikSah(request, env.OWNER_SESSION_SECRET))
      ) {
        return Response.json(
          { ok: false, error: "Akses pemilik ditolak. Silakan login kembali." },
          { status: 401 }
        );
      }

      const kode = kelolaLink[1];
      const namespace = ctx.exports.ChessRoom as NamespaceRoom;
      const room = namespace.get(namespace.idFromName(kode));

      if (request.method === "GET") {
        return room.fetch("https://room.internal/owner-link");
      }

      return room.fetch(new Request("https://room.internal/owner-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: await request.text()
      }));
    }

    if (url.pathname === "/api/health") {
      return Response.json({
        ok: true,
        service: "catur-online",
        status: "ready"
      });
    }

    if (
      url.pathname === "/api/owner/matches" &&
      request.method === "GET"
    ) {
      if (
        !env.OWNER_SESSION_SECRET ||
        !(await sesiPemilikSah(request, env.OWNER_SESSION_SECRET))
      ) {
        return Response.json(
          { ok: false, error: "Sesi pemilik tidak sah atau sudah berakhir." },
          { status: 401 }
        );
      }

      const namespace = ctx.exports.ChessRoom as NamespaceRoom;
      const penyimpanan = namespace.get(
        namespace.idFromName("__owner_match_history__")
      );

      return penyimpanan.fetch("https://room.internal/match-history");
    }

    if (
      url.pathname === "/api/owner/settings/room-creation" &&
      (request.method === "GET" || request.method === "POST")
    ) {
      if (
        !env.OWNER_SESSION_SECRET ||
        !(await sesiPemilikSah(request, env.OWNER_SESSION_SECRET))
      ) {
        return Response.json(
          { ok: false, error: "Sesi pemilik tidak sah atau sudah berakhir." },
          { status: 401 }
        );
      }

      const namespace = ctx.exports.ChessRoom as NamespaceRoom;
      const id = namespace.idFromName("__owner_settings__");
      const settingsRoom = namespace.get(id);

      return settingsRoom.fetch(
        new Request("https://room.internal/owner-settings", {
          method: request.method,
          headers: { "Content-Type": "application/json" },
          body: request.method === "POST" ? await request.text() : undefined
        })
      );
    }

    if (url.pathname === "/api/rooms" && request.method === "POST") {
      const namespacePengaturan = ctx.exports.ChessRoom as NamespaceRoom;
      const idPengaturan = namespacePengaturan.idFromName("__owner_settings__");
      const ruangPengaturan = namespacePengaturan.get(idPengaturan);
      const responsePengaturan = await ruangPengaturan.fetch(
        new Request("https://room.internal/owner-settings", {
          method: "GET"
        })
      );
      const pengaturanGlobal = await responsePengaturan.json() as {
        ok?: boolean;
        aktif?: boolean;
      };

      if (pengaturanGlobal.aktif === false) {
        return Response.json(
          {
            ok: false,
            error: "Pembuatan ruang baru sedang dinonaktifkan oleh pemilik."
          },
          { status: 403 }
        );
      }

      const body = await request.json() as { nama?: string };
      const nama = body.nama?.trim();

      if (!nama) {
        return Response.json(
          { ok: false, error: "Nama pemain wajib diisi." },
          { status: 400 }
        );
      }

      const kode = buatKode();
      const namespace = ctx.exports.ChessRoom as NamespaceRoom;
      const id = namespace.idFromName(kode);
      const room = namespace.get(id);

      return room.fetch(
        new Request(`https://room.internal/create?kode=${kode}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ nama })
        })
      );
    }

    const cocok = url.pathname.match(
      /^\/api\/rooms\/([A-Z0-9]+)\/(join|leave|status|ws|rematch)$/
    );

    if (cocok) {
      const [, kode, aksi] = cocok;
      const namespace = ctx.exports.ChessRoom as NamespaceRoom;
      const id = namespace.idFromName(kode);
      const room = namespace.get(id);

      if (aksi === "status") {
        return room.fetch("https://room.internal/status");
      }

      if (aksi === "rematch") {
        return room.fetch(
          new Request("https://room.internal/rematch", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: await request.text()
          })
        );
      }

      if (aksi === "leave") {
        return room.fetch(
          new Request("https://room.internal/leave", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: await request.text()
          })
        );
      }

      if (aksi === "ws") {
        const tujuan = new URL("https://room.internal/ws");
        tujuan.search = url.search;

        return room.fetch(
          new Request(tujuan, {
            headers: request.headers
          })
        );
      }

      return room.fetch(
        new Request("https://room.internal/join", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: await request.text()
        })
      );
    }

    return new Response("Catur Klasik Online API", { status: 200 });
  }
};
