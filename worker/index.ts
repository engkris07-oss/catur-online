import { DurableObject } from "cloudflare:workers";

type Pemain = {
  nama: string;
  warna: "white" | "black";
};

type DataRuang = {
  kode: string;
  status: "waiting" | "playing";
  pemain: Pemain[];
  dibuat: number;
};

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

      const ruang: DataRuang = {
        kode: url.searchParams.get("kode") || "",
        status: "waiting",
        pemain: [{ nama, warna: "white" }],
        dibuat: Date.now()
      };

      await this.ctx.storage.put("ruang", ruang);

      return Response.json({ ok: true, ruang });
    }

    if (url.pathname === "/join" && request.method === "POST") {
      if (!data) {
        return Response.json(
          { ok: false, error: "Ruang tidak ditemukan." },
          { status: 404 }
        );
      }

      if (data.status !== "waiting") {
        return Response.json(
          { ok: false, error: "Ruang sudah penuh." },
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

      data.pemain.push({ nama, warna: "black" });
      data.status = "playing";

      await this.ctx.storage.put("ruang", data);

      return Response.json({ ok: true, ruang: data });
    }

    if (url.pathname === "/status") {
      if (!data) {
        return Response.json(
          { ok: false, error: "Ruang tidak ditemukan." },
          { status: 404 }
        );
      }

      return Response.json({ ok: true, ruang: data });
    }

    return Response.json(
      { ok: false, error: "Endpoint tidak ditemukan." },
      { status: 404 }
    );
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

export default {
  async fetch(
    request: Request,
    _env: unknown,
    ctx: { exports: Record<string, any> }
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
      const namespace = ctx.exports.ChessRoom;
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

    const cocok = url.pathname.match(/^\/api\/rooms\/([A-Z0-9]+)\/(join|status)$/);

    if (cocok) {
      const [, kode, aksi] = cocok;
      const namespace = ctx.exports.ChessRoom;
      const id = namespace.idFromName(kode);
      const room = namespace.get(id);

      if (aksi === "status") {
        return room.fetch("https://room.internal/status");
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
