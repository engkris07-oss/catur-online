import { useState } from 'react'
import ChessBoard from './components/ChessBoard'
import './App.css'

function App() {
  const [nama, setNama] = useState('')
  const [kodeRuang, setKodeRuang] = useState('')
  const [pesan, setPesan] = useState('')

  const buatRuang = () => {
    if (!nama.trim()) {
      setPesan('Masukkan nama pemain terlebih dahulu.')
      return
    }
    setPesan('Pembuatan ruang akan diaktifkan setelah server pertandingan selesai dibuat.')
  }

  const gabungRuang = () => {
    if (!nama.trim()) {
      setPesan('Masukkan nama pemain terlebih dahulu.')
      return
    }
    if (!kodeRuang.trim()) {
      setPesan('Masukkan kode ruang pertandingan.')
      return
    }
    setPesan('Fitur bergabung akan diaktifkan setelah server pertandingan selesai dibuat.')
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
          onChange={(e) => {
            setNama(e.target.value)
            setPesan('')
          }}
        />

        <button className="tombol-buat" onClick={buatRuang}>
          <span>♔</span> Buat ruang pertandingan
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
            onChange={(e) => {
              setKodeRuang(e.target.value.toUpperCase())
              setPesan('')
            }}
          />
          <button className="tombol-gabung" onClick={gabungRuang}>
            Gabung
          </button>
        </div>

        {pesan && <p className="pesan" role="status">{pesan}</p>}
      </section>

      <ChessBoard />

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
