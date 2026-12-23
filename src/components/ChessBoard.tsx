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
  k: `
    M46 8 H54 V17 H62 V23 H55 V31
    Q68 34 68 47 L73 72 H27 L32 47
    Q32 34 45 31 V23 H38 V17 H46 Z
  `,
  q: `
    M50 9 L56 24 L70 16 L65 32 L83 31
    L72 44 L68 70 H32 L28 44 L17 31
    L35 32 L30 16 L44 24 Z
  `,
  r: `
    M25 15 H37 V29 H44 V15 H56 V29 H63
    V15 H75 V43 H68 V70 H32 V43 H25 Z
  `,
  b: `
    M50 8
    C65 20 68 34 57 45
    L65 54 L70 72 H30 L35 54 L43 45
    C32 34 35 20 50 8 Z
  `,
  n: `
    M29 72 L29 58
    Q29 47 39 39
    L35 27 Q34 20 42 16
    L49 28 Q58 24 65 31
    L76 45 L65 49
    Q75 56 72 72 Z
    M43 39 Q53 43 63 39
  `,
  p: `
    M50 10
    A13 13 0 1 1 50 36
    A13 13 0 0 1 50 10
    M41 39 Q50 44 59 39
    L63 48 Q67 55 68 72
    H32 Q33 55 37 48 Z
  `
}

const GambarBidak = ({ warna, jenis }: { warna: string; jenis: string }) => {
  const putih = warna === 'w'
  const isi = putih ? "#fffdf2" : "#20251e"
  const garis = putih ? "#242424" : "#f1ead8"

  return (
    <svg
      viewBox="0 0 100 100"
      className="gambar-bidak"
      aria-hidden="true"
    >
      <g
        fill={isi}
        stroke={garis}
        strokeWidth="2.8"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path d="M24 77 H76 L83 91 H17 Z" />
        <path d="M29 71 H71 L76 78 H24 Z" />
        <path d={bentukBidak[jenis]} />
      </g>

      <g
        fill="none"
        stroke={putih ? "#b8aa8c" : "#ffffff"}
        strokeWidth="1.5"
        opacity="0.65"
        strokeLinecap="round"
      >
        <path d="M27 83 H73" />
        <path d="M35 74 H65" />
        {jenis === "k" && <path d="M43 13 H57 M46 20 H54" />}
        {jenis === "q" && <path d="M35 38 Q50 45 65 38" />}
        {jenis === "r" && <path d="M34 48 H66 M36 63 H64" />}
        {jenis === "b" && <path d="M46 20 L55 29 L46 38" />}
        {jenis === "n" && <path d="M43 33 Q51 30 59 35" />}
        {jenis === "p" && <path d="M39 53 H61" />}
      </g>

      {jenis === "n" && (
        <circle cx="57" cy="32" r="2.3" fill={garis} />
      )}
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
