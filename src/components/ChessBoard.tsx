import { useState } from 'react'
import { Chess, type Square } from 'chess.js'

type Warna = 'white' | 'black'

type Props = {
  fen: string
  warnaSaya: Warna
  onMove: (from: string, to: string, promotion?: string) => void
  terhubung: boolean
}

const bentukBidak: Record<string, string> = {
  k: "M50 7 L50 29 M39 18 H61 M36 38 Q50 29 64 38 L69 72 H31 Z",
  q: "M25 31 L38 43 L50 20 L62 43 L75 31 L68 70 H32 Z",
  r: "M29 20 H40 V31 H47 V20 H58 V31 H71 V43 H66 V71 H34 V43 H29 Z",
  b: "M50 10 C68 25 66 38 50 49 C34 38 32 25 50 10 Z M40 48 Q50 54 60 48 L67 72 H33 Z",
  n: "M31 72 L31 53 Q32 37 49 27 L43 17 L57 22 L68 37 L62 44 L72 53 L68 72 Z M48 35 L56 39",
  p: "M50 13 A13 13 0 1 0 50 39 A13 13 0 1 0 50 13 M39 43 Q50 48 61 43 L67 72 H33 Z"
}

const GambarBidak = ({ warna, jenis }: { warna: string; jenis: string }) => {
  const putih = warna === 'w'
  return (
    <svg
      viewBox="0 0 100 100"
      className="gambar-bidak"
      aria-hidden="true"
    >
      <g
        fill={putih ? "#fffdf2" : "#20251e"}
        stroke={putih ? "#242424" : "#f1ead8"}
        strokeWidth="3"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path d="M25 78 H75 L82 92 H18 Z" />
        <path d="M30 72 H70 L75 78 H25 Z" />
        <path d={bentukBidak[jenis]} />
      </g>
    </svg>
  )
}

function ChessBoard({ fen, warnaSaya, onMove, terhubung }: Props) {
  const [pilihan, setPilihan] = useState<Square | null>(null)

  const game = new Chess(fen)
  const giliranSaya =
    (game.turn() === 'w' && warnaSaya === 'white') ||
    (game.turn() === 'b' && warnaSaya === 'black')

  const tujuan: Square[] = pilihan
    ? game.moves({ square: pilihan, verbose: true }).map((langkah) => langkah.to)
    : []

  const pilihKotak = (kotak: Square) => {
    if (!terhubung || game.isGameOver() || !giliranSaya) return

    const isi = game.get(kotak)

    if (pilihan && tujuan.includes(kotak)) {
      onMove(pilihan, kotak, 'q')
      setPilihan(null)
      return
    }

    if (isi && isi.color === (warnaSaya === 'white' ? 'w' : 'b')) {
      setPilihan(kotak)
      return
    }

    setPilihan(null)
  }

  const berkas = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']
  const urutanBaris = warnaSaya === 'white'
    ? [8, 7, 6, 5, 4, 3, 2, 1]
    : [1, 2, 3, 4, 5, 6, 7, 8]
  const urutanBerkas = warnaSaya === 'white'
    ? berkas
    : [...berkas].reverse()

  const pesan = !terhubung
    ? 'Menghubungkan ke server pertandingan...'
    : game.isCheckmate()
      ? `Skakmat! ${game.turn() === 'w' ? 'Hitam' : 'Putih'} menang.`
      : game.isDraw()
        ? 'Permainan berakhir remis.'
        : game.isCheck()
          ? giliranSaya ? 'Skak! Kamu harus melindungi rajamu.' : 'Skak! Giliran lawan.'
          : giliranSaya ? 'Giliranmu. Silakan melangkah.' : 'Menunggu langkah lawan...'

  return (
    <section className="catur">
      <div className="papan-header">
        <div>
          <strong>Papan pertandingan</strong>
          <span>
            {warnaSaya === 'white' ? 'Kamu: Putih' : 'Kamu: Hitam'}
            {' · '}
            {game.turn() === 'w' ? 'Giliran Putih' : 'Giliran Hitam'}
          </span>
        </div>
        <span className="status-server">
          {terhubung ? 'Terhubung' : 'Terputus'}
        </span>
      </div>

      <div className="papan">
        {urutanBaris.map((baris, indeksBaris) =>
          urutanBerkas.map((kolom, indeksKolom) => {
            const kotak = `${kolom}${baris}` as Square
            const isi = game.get(kotak)
            const warna = (baris + berkas.indexOf(kolom)) % 2 === 0
              ? 'terang'
              : 'gelap'
            const aktif = pilihan === kotak
            const sasaran = tujuan.includes(kotak)

            return (
              <button
                key={kotak}
                type="button"
                className={`kotak ${warna} ${aktif ? 'dipilih' : ''} ${sasaran ? 'sasaran' : ''}`}
                onClick={() => pilihKotak(kotak)}
                disabled={!terhubung || game.isGameOver()}
                aria-label={`${kotak}${isi ? ` ${isi.color === 'w' ? 'putih' : 'hitam'}` : ''}`}
              >
                {isi && (
                  <span className="buah">
                    <GambarBidak warna={isi.color} jenis={isi.type} />
                  </span>
                )}
                {indeksBaris === 7 && (
                  <span className="label-kolom">{kolom}</span>
                )}
                {indeksKolom === 0 && (
                  <span className="label-baris">{baris}</span>
                )}
              </button>
            )
          })
        )}
      </div>

      <div className="status-permainan">{pesan}</div>

      <div className="riwayat">
        <span>Langkah dimainkan</span>
        <strong>{game.history().length}</strong>
      </div>
    </section>
  )
}

export default ChessBoard
