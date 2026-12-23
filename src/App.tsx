import { useEffect, useRef, useState } from 'react'
import ChessBoard from './components/ChessBoard'
import './App.css'

type Warna = 'white' | 'black'

type Pemain = {
  nama: string
  warna: Warna
}

type Ruang = {
  kode: string
  status: 'waiting' | 'playing' | 'finished'
  pemain: Pemain[]
  dibuat: number
  fen: string
  riwayat: string[]
}

type ResponsApi = {
  ok: boolean
  token?: string
  ruang?: Ruang
  error?: string
}

function App() {
  const [nama, setNama] = useState('')
  const [kodeRuang, setKodeRuang] = useState('')
  const [pesan, setPesan] = useState('')
  const [ruang, setRuang] = useState<Ruang | null>(null)
  const [token, setToken] = useState('')
  const [warnaSaya, setWarnaSaya] = useState<Warna | null>(null)
  const [fen, setFen] = useState(
    'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
  )
  const [terhubung, setTerhubung] = useState(false)
  const [memuat, setMemuat] = useState(false)
  const socketRef = useRef<WebSocket | null>(null)

  const buatRuang = async () => {
    if (!nama.trim()) {
      setPesan('Masukkan nama pemain terlebih dahulu.')
      return
    }

    setMemuat(true)
    setPesan('Sedang membuat ruang...')

    try {
      const respons = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nama: nama.trim() })
      })

      const data = await respons.json() as ResponsApi

      if (!respons.ok || !data.ok || !data.ruang || !data.token) {
        throw new Error(data.error || 'Ruang gagal dibuat.')
      }

      setRuang(data.ruang)
      setToken(data.token)
      setKodeRuang(data.ruang.kode)
      setWarnaSaya('white')
      setFen(data.ruang.fen)
      setPesan('Ruang berhasil dibuat. Bagikan kode kepada teman.')
    } catch (error) {
      setPesan(error instanceof Error ? error.message : 'Tidak dapat menghubungi server.')
    } finally {
      setMemuat(false)
    }
  }

  const gabungRuang = async () => {
    if (!nama.trim()) {
      setPesan('Masukkan nama pemain terlebih dahulu.')
      return
    }

    const kode = kodeRuang.trim().toUpperCase()

    if (!kode) {
      setPesan('Masukkan kode ruang pertandingan.')
      return
    }

    setMemuat(true)
    setPesan('Sedang bergabung...')

    try {
      const respons = await fetch(
        `/api/rooms/${encodeURIComponent(kode)}/join`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ nama: nama.trim() })
        }
      )

      const data = await respons.json() as ResponsApi

      if (!respons.ok || !data.ok || !data.ruang || !data.token) {
        throw new Error(data.error || 'Tidak dapat bergabung ke ruang.')
      }

      setRuang(data.ruang)
      setToken(data.token)
      setKodeRuang(data.ruang.kode)
      setWarnaSaya('black')
      setFen(data.ruang.fen)
      setPesan('Berhasil bergabung! Kamu bermain sebagai Hitam.')
    } catch (error) {
      setPesan(error instanceof Error ? error.message : 'Tidak dapat menghubungi server.')
    } finally {
      setMemuat(false)
    }
  }

  const kodeRuangAktif = ruang?.kode
  const statusRuangAktif = ruang?.status

  useEffect(() => {
    if (!kodeRuangAktif || statusRuangAktif !== 'waiting') return

    let aktif = true

    const periksa = async () => {
      try {
        const respons = await fetch(
          `/api/rooms/${encodeURIComponent(kodeRuangAktif)}/status`
        )
        const data = await respons.json() as ResponsApi

        if (aktif && respons.ok && data.ok && data.ruang) {
          setRuang(data.ruang)
          setFen(data.ruang.fen)

          if (data.ruang.status === 'playing') {
            setPesan('Lawan sudah bergabung! Menghubungkan papan...')
          }
        }
      } catch {
        // Pemeriksaan akan diulang.
      }
    }

    const timer = window.setInterval(periksa, 2000)

    return () => {
      aktif = false
      window.clearInterval(timer)
    }
  }, [kodeRuangAktif, statusRuangAktif])

  useEffect(() => {
    if (!kodeRuangAktif || statusRuangAktif !== 'playing' || !token) return

    const protokol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    const alamat = `${protokol}//${window.location.host}/api/rooms/${encodeURIComponent(kodeRuangAktif)}/ws?token=${encodeURIComponent(token)}`
    const socket = new WebSocket(alamat)

    socketRef.current = socket
    socket.onopen = () => {
      setTerhubung(true)
      setPesan('Terhubung ke server pertandingan.')
    }

    socket.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data) as {
          type?: string
          error?: string
          warnaSaya?: Warna
          ruang?: Ruang
        }

        if (data.type === 'error') {
          setPesan(data.error || 'Langkah ditolak server.')
          return
        }

        if (data.type === 'state' && data.ruang) {
          setRuang(data.ruang)
          setFen(data.ruang.fen)

          if (data.warnaSaya) {
            setWarnaSaya(data.warnaSaya)
          }
        }
      } catch {
        setPesan('Data dari server tidak dapat dibaca.')
      }
    }

    socket.onclose = () => {
      setTerhubung(false)
      if (socketRef.current === socket) {
        socketRef.current = null
      }
    }

    socket.onerror = () => {
      setPesan('Koneksi pertandingan bermasalah.')
    }

    return () => {
      socket.close()
      if (socketRef.current === socket) {
        socketRef.current = null
      }
    }
  }, [kodeRuangAktif, statusRuangAktif, token])

  const kirimLangkah = (from: string, to: string, promotion = 'q') => {
    const socket = socketRef.current

    if (!socket || socket.readyState !== WebSocket.OPEN) {
      setPesan('Belum terhubung ke server.')
      return
    }

    socket.send(JSON.stringify({
      type: 'move',
      from,
      to,
      promotion
    }))
  }

  return (
    <main className="halaman">
      <header className="header">
        <div className="logo">
          <span className="logo-icon">♞</span>
          <span>Catur Klasik Online</span>
        </div>
        <span className="status-server">
          <span className="status-dot" />
          Multiplayer
        </span>
      </header>

      <section className="hero">
        <div className="hero-label">♟ &nbsp; SATU PAPAN, DUA PEMAIN</div>
        <h1>Uji strategi.<br /><span>Menangkan permainan.</span></h1>
        <p className="hero-desc">
          Tantang teman dalam pertandingan catur klasik secara langsung.
          Buat ruang atau bergabung menggunakan kode pertandingan.
        </p>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <h2>Mulai bermain</h2>
          <p>Masukkan nama yang akan ditampilkan selama pertandingan.</p>
        </div>

        <label htmlFor="nama">Nama pemain</label>
        <input
          id="nama"
          type="text"
          placeholder="Contoh: RajaCatur"
          value={nama}
          maxLength={24}
          disabled={memuat || !!ruang}
          onChange={(e) => {
            setNama(e.target.value)
            setPesan('')
          }}
        />

        <button
          className="tombol-buat"
          onClick={buatRuang}
          disabled={memuat || !!ruang}
        >
          <span>♔</span> {memuat ? 'Memproses...' : 'Buat ruang pertandingan'}
        </button>

        <div className="pemisah"><span>ATAU</span></div>

        <label htmlFor="kode">Kode ruang</label>
        <div className="gabung">
          <input
            id="kode"
            type="text"
            placeholder="Masukkan kode ruang"
            value={kodeRuang}
            maxLength={12}
            disabled={memuat || !!ruang}
            onChange={(e) => {
              setKodeRuang(e.target.value.toUpperCase())
              setPesan('')
            }}
          />
          <button
            className="tombol-gabung"
            onClick={gabungRuang}
            disabled={memuat || !!ruang}
          >
            {memuat ? '...' : 'Gabung'}
          </button>
        </div>

        {ruang && (
          <div className="pesan" role="status">
            <strong>Kode ruang: {ruang.kode}</strong>
            <p>{pesan}</p>
            <p>
              Status: {ruang.status === 'waiting'
                ? 'Menunggu lawan bergabung'
                : ruang.status === 'playing'
                  ? 'Kedua pemain sudah masuk'
                  : 'Pertandingan selesai'}
            </p>
            <p>
              {ruang.pemain.map((p) =>
                `${p.nama} (${p.warna === 'white' ? 'Putih' : 'Hitam'})`
              ).join(' · ')}
            </p>
            {ruang.status === 'waiting' && (
              <button
                type="button"
                onClick={() => navigator.clipboard?.writeText(ruang.kode)}
              >
                Salin kode ruang
              </button>
            )}
            {ruang.status === 'playing' && (
              <p>
                Peran: {warnaSaya === 'white' ? 'Putih' : 'Hitam'}
                {' · '}
                Koneksi: {terhubung ? 'Terhubung' : 'Menghubungkan...'}
              </p>
            )}
          </div>
        )}

        {!ruang && pesan && (
          <p className="pesan" role="status">{pesan}</p>
        )}
      </section>

      {ruang?.status === 'playing' && warnaSaya && (
        <ChessBoard
          fen={fen}
          warnaSaya={warnaSaya}
          onMove={kirimLangkah}
          terhubung={terhubung}
        />
      )}

      <section className="info">
        <div className="info-item">
          <span className="info-icon">⏱</span>
          <div><strong>10 menit</strong><small>Waktu setiap pemain</small></div>
        </div>
        <div className="info-item">
          <span className="info-icon">♜</span>
          <div><strong>1 lawan 1</strong><small>Pertandingan klasik</small></div>
        </div>
        <div className="info-item">
          <span className="info-icon">♙</span>
          <div><strong>Lintas perangkat</strong><small>Bermain bersama teman</small></div>
        </div>
      </section>

      <footer>
        <span>CATUR KLASIK ONLINE</span>
        <span>Strategi dimulai dari langkah pertama.</span>
      </footer>
    </main>
  )
}

export default App
