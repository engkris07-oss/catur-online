import { DurableObject } from "cloudflare:workers";
import { Chess } from "chess.js";

type Warna = "white" | "black";

type Pemain = {
  nama: string;
  warna: Warna;
  token: string;
};

type DataRuang = {
  kode: string;
  status: "waiting" | "playing" | "finished";
  pemain: Pemain[];
  dibuat: number;
  fen: string;
  riwayat: string[];
};

function dataPublik(data: DataRuang) {
  return {
    kode: data.kode,
    status: data.status,
    pemain: data.pemain.map(({ nama, warna }) => ({ nama, warna })),
    dibuat: data.dibuat,
    fen: data.fen,
    riwayat: data.riwayat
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
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const data = await this.ctx.storage.get<DataRuang>("ruang");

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
        riwayat: []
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

      if (data.status !== "waiting") {
        return Response.json(
          { ok: false, error: "Ruang sudah penuh." },
          { status: 409 }
        );
      }

      const token = crypto.randomUUID();

      data.pemain.push({ nama, warna: "black", token });
      data.status = "playing";

      await this.ctx.storage.put("ruang", data);

      return Response.json({
        ok: true,
        token,
        warna: "black",
        ruang: dataPublik(data)
      });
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

    try {
      game.move({
        from: pesan.from,
        to: pesan.to,
        promotion: pesan.promotion || "q"
      });

      data.fen = game.fen();
      data.riwayat = game.history();

      if (game.isGameOver()) {
        data.status = "finished";
      }

      await this.ctx.storage.put("ruang", data);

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
    _env: unknown,
    ctx: { exports: Record<string, unknown> }
  ): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      return Response.json({
        ok: true,
        service: "catur-online",
        status: "ready"
      });
    }

    if (url.pathname === "/api/rooms" && request.method === "POST") {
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
      /^\/api\/rooms\/([A-Z0-9]+)\/(join|status|ws)$/
    );

    if (cocok) {
      const [, kode, aksi] = cocok;
      const namespace = ctx.exports.ChessRoom as NamespaceRoom;
      const id = namespace.idFromName(kode);
      const room = namespace.get(id);

      if (aksi === "status") {
        return room.fetch("https://room.internal/status");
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
