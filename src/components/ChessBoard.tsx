import { useState } from 'react'
import { Chess, type Square } from 'chess.js'

const bidak: Record<string, string> = {
  wk: '♔', wq: '♕', wr: '♖', wb: '♗', wn: '♘', wp: '♙',
  bk: '♚', bq: '♛', br: '♜', bb: '♝', bn: '♞', bp: '♟',
}

function ChessBoard() {
  const [game, setGame] = useState(() => new Chess())
  const [pilihan, setPilihan] = useState<Square | null>(null)
  const [tujuan, setTujuan] = useState<Square[]>([])
  const [pesan, setPesan] = useState('Putih melangkah terlebih dahulu.')

  const pilihKotak = (kotak: Square) => {
    const isi = game.get(kotak)

    if (pilihan && tujuan.includes(kotak)) {
      const salinan = new Chess(game.fen())
      try {
        salinan.move({ from: pilihan, to: kotak, promotion: 'q' })
        setGame(salinan)
        setPilihan(null)
        setTujuan([])

        if (salinan.isCheckmate()) {
          setPesan(`Skakmat! ${salinan.turn() === 'w' ? 'Hitam' : 'Putih'} menang.`)
        } else if (salinan.isDraw()) {
          setPesan('Permainan berakhir remis.')
        } else if (salinan.isCheck()) {
          setPesan('Skak! Giliran lawan.')
        } else {
          setPesan(`Giliran ${salinan.turn() === 'w' ? 'Putih' : 'Hitam'}.`)
        }
      } catch {
        setPesan('Langkah tidak sah.')
      }
      return
    }

    if (isi && isi.color === game.turn()) {
      setPilihan(kotak)
      setTujuan(
        game.moves({ square: kotak, verbose: true }).map((langkah) => langkah.to)
      )
      return
    }

    setPilihan(null)
    setTujuan([])
  }

  const mulaiUlang = () => {
    setGame(new Chess())
    setPilihan(null)
    setTujuan([])
    setPesan('Permainan baru. Putih melangkah terlebih dahulu.')
  }

  const berkas = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']

  return (
    <section className="catur">
      <div className="papan-header">
        <div>
          <strong>Papan pertandingan</strong>
          <span>Putih vs Hitam</span>
        </div>
        <button className="ulang" onClick={mulaiUlang}>↻ Ulang</button>
      </div>

      <div className="papan">
        {Array.from({ length: 8 }, (_, baris) =>
          berkas.map((kolom, indeks) => {
            const kotak = `${kolom}${8 - baris}` as Square
            const isi = game.get(kotak)
            const warna = (baris + indeks) % 2 === 0 ? 'terang' : 'gelap'
            const aktif = pilihan === kotak
            const sasaran = tujuan.includes(kotak)

            return (
              <button
                key={kotak}
                className={`kotak ${warna} ${aktif ? 'dipilih' : ''} ${sasaran ? 'sasaran' : ''}`}
                onClick={() => pilihKotak(kotak)}
                aria-label={`${kotak}${isi ? ` ${isi.color === 'w' ? 'putih' : 'hitam'}` : ''}`}
              >
                {isi && (
                  <span className={`buah ${isi.color === 'w' ? 'putih' : 'hitam'}`}>
                    {bidak[isi.color + isi.type]}
                  </span>
                )}
                {baris === 7 && <span className="label-kolom">{kolom}</span>}
                {indeks === 0 && <span className="label-baris">{8 - baris}</span>}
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
