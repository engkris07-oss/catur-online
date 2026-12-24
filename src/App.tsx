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
  waktuPutih?: number
  waktuHitam?: number
  jamAktif?: Warna | null
  jamMulai?: number | null
  pemenang?: Warna | null
  alasanSelesai?: 'skakmat' | 'seri' | 'waktu' | null
  rematchSetuju?: Warna[]
  linkAktif?: boolean
}

type ResponsApi = {
  ok: boolean
  token?: string
  ruang?: Ruang
  error?: string
}

type SesiTersimpan = {
  kode: string
  token: string
  warna: Warna
}

function formatJamCatur(ms: number): string {
  const detik = Math.ceil(Math.max(0, ms) / 1000)
  const menit = Math.floor(detik / 60)
  const sisaDetik = detik % 60
  return `${menit}:${String(sisaDetik).padStart(2, '0')}`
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
  const kunciSesi = 'catur-online-sesi'
  const [waktuSekarang, setWaktuSekarang] = useState(Date.now())

  const [pemilikToken, setPemilikToken] = useState(() => {
    try {
      return sessionStorage.getItem('catur-owner-session') || ''
    } catch {
      return ''
    }
  })
  const [usernamePemilik, setUsernamePemilik] = useState('')
  const [passwordPemilik, setPasswordPemilik] = useState('')
  const [kodeKelola, setKodeKelola] = useState('')
  const [linkKelola, setLinkKelola] = useState<boolean | null>(null)
  const [pesanPemilik, setPesanPemilik] = useState('')
  const [memuatPemilik, setMemuatPemilik] = useState(false)
  const [riwayatPertandingan, setRiwayatPertandingan] = useState<Array<{
    id: string
    kode: string
    putih: string
    hitam: string
    pemenang: "white" | "black" | null
    namaPemenang: string | null
    alasanSelesai: string
    selesaiPada: number
  }>>([])
  const [memuatRiwayat, setMemuatRiwayat] = useState(false)

const [pembuatanRuangAktif, setPembuatanRuangAktif] = useState<boolean | null>(null)

useEffect(() => {
  if (!pemilikToken) {
    setPembuatanRuangAktif(null)
    return
  }

  let dibatalkan = false

  const muatPengaturan = async () => {
    try {
      const response = await fetch("/api/owner/settings/room-creation", {
        headers: { Authorization: `Bearer ${pemilikToken}` }
      })
      const data = await response.json() as {
        ok?: boolean
        aktif?: boolean
        error?: string
      }

      if (!response.ok || !data.ok) {
        throw new Error(data.error || "Gagal membaca pengaturan global.")
      }

      if (!dibatalkan) {
        setPembuatanRuangAktif(data.aktif !== false)
      }
    } catch (error) {
      if (!dibatalkan) {
        setPembuatanRuangAktif(null)
        setPesanPemilik(
          error instanceof Error ? error.message : "Gagal membaca pengaturan global."
        )
      }
    }
  }

  void muatPengaturan()

  return () => {
    dibatalkan = true
  }
}, [pemilikToken])


  useEffect(() => {
    if (ruang?.status !== 'playing') return

    const interval = window.setInterval(() => {
      setWaktuSekarang(Date.now())
    }, 250)

    return () => window.clearInterval(interval)
  }, [ruang?.status])

  const simpanSesi = (sesi: SesiTersimpan) => {
    try {
      localStorage.setItem(kunciSesi, JSON.stringify(sesi))
    } catch {
      setPesan('Sesi tidak dapat disimpan di perangkat ini.')
    }
  }

  useEffect(() => {
    let aktif = true

    const pulihkanSesi = async () => {
      let sesi: SesiTersimpan

      try {
        const tersimpan = localStorage.getItem(kunciSesi)
        if (!tersimpan) return

        const data = JSON.parse(tersimpan) as Partial<SesiTersimpan>
        if (
          typeof data.kode !== 'string' ||
          typeof data.token !== 'string' ||
          (data.warna !== 'white' && data.warna !== 'black')
        ) {
          localStorage.removeItem(kunciSesi)
          return
        }

        sesi = {
          kode: data.kode,
          token: data.token,
          warna: data.warna
        }
      } catch {
        return
      }

      try {
        const respons = await fetch(
          `/api/rooms/${encodeURIComponent(sesi.kode)}/status`
        )

        if (!aktif) return

        if (respons.status === 404) {
          localStorage.removeItem(kunciSesi)
          setPesan('Ruang sebelumnya sudah tidak tersedia. Silakan buat atau gabung ruang baru.')
          return
        }

        if (!respons.ok) {
          setPesan('Belum dapat memulihkan ruang. Muat ulang halaman untuk mencoba lagi.')
          return
        }

        const data = await respons.json() as ResponsApi
        if (!data.ok || !data.ruang) {
          setPesan('Data ruang sebelumnya tidak dapat dipulihkan.')
          return
        }

        setRuang(data.ruang)
        setKodeRuang(data.ruang.kode)
        setToken(sesi.token)
        setWarnaSaya(sesi.warna)
        setFen(data.ruang.fen)

        const pemainSaya = data.ruang.pemain.find(
          (p) => p.warna === sesi.warna
        )
        if (pemainSaya) setNama(pemainSaya.nama)

        setPesan('Berhasil memulihkan sesi pertandingan.')
      } catch {
        if (aktif) {
          setPesan('Koneksi gagal saat memulihkan ruang. Sesi tetap tersimpan; coba muat ulang.')
        }
      }
    }

    void pulihkanSesi()

    return () => {
      aktif = false
    }
  }, [])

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

      simpanSesi({
        kode: data.ruang.kode,
        token: data.token,
        warna: 'white'
      })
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

    setMemuat(true)
    setPesan('Sedang bergabung...')

    try {
      let sesiLama: SesiTersimpan | null = null
      try {
        const tersimpan = localStorage.getItem('catur-online-sesi')
        if (tersimpan) {
          const parsed = JSON.parse(tersimpan) as SesiTersimpan
          if (parsed.kode === kode && parsed.token) {
            sesiLama = parsed
          }
        }
      } catch {
        sesiLama = null
      }

      const respons = await fetch(
        `/api/rooms/${encodeURIComponent(kode)}/join`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            nama: nama.trim(),
            token: sesiLama?.token
          })
        }
      )

      const data = await respons.json() as ResponsApi & { warna?: Warna }

      if (!respons.ok || !data.ok || !data.ruang || !data.token) {
        throw new Error(data.error || 'Tidak dapat bergabung ke ruang.')
      }

      const warna = data.warna ||
        (sesiLama?.token === data.token ? sesiLama.warna : 'black')

      simpanSesi({
        kode: data.ruang.kode,
        token: data.token,
        warna
      })
      setRuang(data.ruang)
      setToken(data.token)
      setKodeRuang(data.ruang.kode)
      setWarnaSaya(warna)
      setFen(data.ruang.fen)
      setPesan(
        warna === 'white'
          ? 'Berhasil masuk kembali! Kamu bermain sebagai Putih.'
          : 'Berhasil bergabung! Kamu bermain sebagai Hitam.'
      )
    } catch (error) {
      setPesan(error instanceof Error ? error.message : 'Tidak dapat menghubungi server.')
    } finally {
      setMemuat(false)
    }
  }

  const ulangPermainan = async () => {
    if (!ruang || !token || !warnaSaya || memuat) return
    if (ruang.rematchSetuju?.includes(warnaSaya)) return

    setMemuat(true)
    setPesan('Mengirim persetujuan untuk bermain ulang...')

    try {
      const respons = await fetch(
        `/api/rooms/${encodeURIComponent(ruang.kode)}/rematch`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token })
        }
      )

      const data = await respons.json() as ResponsApi & { mulaiUlang?: boolean }

      if (!respons.ok || !data.ok || !data.ruang) {
        throw new Error(data.error || 'Persetujuan rematch gagal dikirim.')
      }

      setRuang(data.ruang)
      setFen(data.ruang.fen)
      setWaktuSekarang(Date.now())
      setPesan(
        data.mulaiUlang
          ? 'Kedua pemain setuju. Pertandingan baru dimulai!'
          : 'Persetujuan terkirim. Menunggu lawan menyetujui...'
      )
    } catch (error) {
      setPesan(error instanceof Error ? error.message : 'Tidak dapat menghubungi server.')
    } finally {
      setMemuat(false)
    }
  }

  const keluarRuang = async () => {
    if (!ruang || !token || memuat) return;

    setMemuat(true);
    setPesan("Sedang keluar dari ruang...");

    try {
      const respons = await fetch(
        `/api/rooms/${encodeURIComponent(ruang.kode)}/leave`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token })
        }
      );

      const data = await respons.json() as ResponsApi;

      if (!respons.ok || !data.ok) {
        throw new Error(data.error || "Tidak dapat keluar dari ruang.");
      }

      socketRef.current?.close();
      socketRef.current = null;

      localStorage.removeItem(kunciSesi);
      setTerhubung(false);
      setRuang(null);
      setToken("");
      setWarnaSaya(null);
      setFen("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
      setPesan("Kamu sudah keluar. Slot pemain sekarang tersedia untuk pengganti.");
    } catch (error) {
      setPesan(error instanceof Error ? error.message : "Gagal keluar dari ruang.");
    } finally {
      setMemuat(false);
    }
  };

  const loginPemilik = async () => {
    if (!usernamePemilik.trim() || !passwordPemilik) {
      setPesanPemilik('Masukkan username dan kata sandi.')
      return
    }

    setMemuatPemilik(true)
    setPesanPemilik('Memeriksa akun pemilik...')

    try {
      const respons = await fetch('/api/owner/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: usernamePemilik.trim(),
          password: passwordPemilik
        })
      })

      const data = await respons.json() as {
        ok?: boolean
        token?: string
        error?: string
      }

      if (!respons.ok || !data.ok || !data.token) {
        throw new Error(data.error || 'Login pemilik gagal.')
      }

      sessionStorage.setItem('catur-owner-session', data.token)
      setPemilikToken(data.token)
      setPasswordPemilik('')
      setPesanPemilik('Login berhasil. Masukkan kode ruang yang ingin dikelola.')
    } catch (error) {
      setPesanPemilik(
        error instanceof Error ? error.message : 'Tidak dapat menghubungi server.'
      )
    } finally {
      setMemuatPemilik(false)
    }
  }

  const periksaLinkRuang = async () => {
    const kode = kodeKelola.trim().toUpperCase()

    if (!kode) {
      setPesanPemilik('Masukkan kode ruang terlebih dahulu.')
      return
    }

    setKodeKelola(kode)
    setMemuatPemilik(true)
    setPesanPemilik('Memeriksa ruang...')

    try {
      const respons = await fetch(
        `/api/owner/rooms/${encodeURIComponent(kode)}/link`,
        {
          headers: { Authorization: `Bearer ${pemilikToken}` }
        }
      )

      const data = await respons.json() as {
        ok?: boolean
        ruang?: Ruang
        error?: string
      }

      if (respons.status === 401) {
        sessionStorage.removeItem('catur-owner-session')
        setPemilikToken('')
        setLinkKelola(null)
        throw new Error('Sesi pemilik berakhir. Silakan login kembali.')
      }

      if (!respons.ok || !data.ok || !data.ruang) {
        throw new Error(data.error || 'Ruang tidak ditemukan.')
      }

      setLinkKelola(data.ruang.linkAktif !== false)
      setPesanPemilik(`Ruang ${kode} berhasil ditemukan.`)
    } catch (error) {
      setLinkKelola(null)
      setPesanPemilik(
        error instanceof Error ? error.message : 'Tidak dapat menghubungi server.'
      )
    } finally {
      setMemuatPemilik(false)
    }
  }

  const ubahStatusLink = async () => {
    if (!pemilikToken || linkKelola === null || !kodeKelola.trim()) return

    const aktifBaru = !linkKelola
    setMemuatPemilik(true)
    setPesanPemilik('Menyimpan pengaturan link...')

    try {
      const respons = await fetch(
        `/api/owner/rooms/${encodeURIComponent(kodeKelola.trim())}/link`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${pemilikToken}`
          },
          body: JSON.stringify({ aktif: aktifBaru })
        }
      )

      const data = await respons.json() as {
        ok?: boolean
        ruang?: Ruang
        error?: string
      }

      if (respons.status === 401) {
        sessionStorage.removeItem('catur-owner-session')
        setPemilikToken('')
        setLinkKelola(null)
        throw new Error('Sesi pemilik berakhir. Silakan login kembali.')
      }

      if (!respons.ok || !data.ok || !data.ruang) {
        throw new Error(data.error || 'Pengaturan link gagal disimpan.')
      }

      setLinkKelola(data.ruang.linkAktif !== false)
      setPesanPemilik(
        aktifBaru
          ? 'Link ruang berhasil diaktifkan.'
          : 'Link ruang berhasil dinonaktifkan.'
      )
    } catch (error) {
      setPesanPemilik(
        error instanceof Error ? error.message : 'Tidak dapat menghubungi server.'
      )
    } finally {
      setMemuatPemilik(false)
    }
  }

  const ubahStatusPembuatanRuang = async () => {
  if (pembuatanRuangAktif === null) return

  setMemuatPemilik(true)
  setPesanPemilik("")

  try {
    const response = await fetch("/api/owner/settings/room-creation", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${pemilikToken}`
      },
      body: JSON.stringify({ aktif: !pembuatanRuangAktif })
    })

    const data = await response.json() as {
      ok?: boolean
      aktif?: boolean
      error?: string
    }

    if (!response.ok || !data.ok) {
      throw new Error(data.error || "Gagal menyimpan pengaturan.")
    }

    setPembuatanRuangAktif(data.aktif !== false)
    setPesanPemilik(
      data.aktif
        ? "Pembuatan ruang baru berhasil diaktifkan."
        : "Pembuatan ruang baru berhasil dinonaktifkan."
    )
  } catch (error) {
    setPesanPemilik(
      error instanceof Error ? error.message : "Gagal menyimpan pengaturan."
    )
  } finally {
    setMemuatPemilik(false)
  }
}

  const muatRiwayatPertandingan = async () => {
    if (!pemilikToken) return

    setMemuatRiwayat(true)

    try {
      const response = await fetch("/api/owner/matches", {
        headers: { Authorization: `Bearer ${pemilikToken}` }
      })

      const data = await response.json() as {
        ok?: boolean
        riwayat?: typeof riwayatPertandingan
        error?: string
      }

      if (response.status === 401) {
        sessionStorage.removeItem("catur-owner-session")
        setPemilikToken("")
        setRiwayatPertandingan([])
        throw new Error("Sesi pemilik berakhir. Silakan login kembali.")
      }

      if (!response.ok || !data.ok) {
        throw new Error(data.error || "Gagal memuat riwayat pertandingan.")
      }

      setRiwayatPertandingan(data.riwayat ?? [])
    } catch (error) {
      setPesanPemilik(
        error instanceof Error
          ? error.message
          : "Tidak dapat memuat riwayat pertandingan."
      )
    } finally {
      setMemuatRiwayat(false)
    }
  }

  useEffect(() => {
    if (!pemilikToken) {
      setRiwayatPertandingan([])
      return
    }

    void muatRiwayatPertandingan()
  }, [pemilikToken])

const logoutPemilik = () => {
    setPembuatanRuangAktif(null)
    setRiwayatPertandingan([])
    try {
      sessionStorage.removeItem('catur-owner-session')
    } catch {
      // Sesi lokal mungkin tidak tersedia.
    }

    setPemilikToken('')
    setUsernamePemilik('')
    setPasswordPemilik('')
    setKodeKelola('')
    setLinkKelola(null)
    setPesanPemilik('Kamu sudah logout dari akun pemilik.')
  }

  const kodeRuangAktif = ruang?.kode
  const statusRuangAktif = ruang?.status

  useEffect(() => {
    if (
      !kodeRuangAktif ||
      (statusRuangAktif !== 'waiting' && statusRuangAktif !== 'finished')
    ) return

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
            setPesan('Pertandingan berlangsung. Menghubungkan papan...')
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

  if (
    window.location.pathname !== '/pemilik' &&
    ruang &&
    (ruang.status === 'playing' || ruang.status === 'finished') &&
    warnaSaya
  ) {
    const pemainAtas = ruang.pemain.find((p) => p.warna === 'black')
    const pemainBawah = ruang.pemain.find((p) => p.warna === 'white')

    const pemainPemenang = ruang.pemenang
      ? ruang.pemain.find((p) => p.warna === ruang.pemenang)
      : undefined
    const sudahSetujuSaya = !!warnaSaya &&
      !!ruang.rematchSetuju?.includes(warnaSaya)
    const warnaLawan: Warna = warnaSaya === 'white' ? 'black' : 'white'
    const sudahSetujuLawan = !!ruang.rematchSetuju?.includes(warnaLawan)

    const hitungSisaJam = (warna: Warna) => {
      const dasar = warna === 'white'
        ? (ruang.waktuPutih ?? 600000)
        : (ruang.waktuHitam ?? 600000)

      const berjalan =
        ruang.jamAktif === warna && ruang.jamMulai
          ? Math.max(0, waktuSekarang - ruang.jamMulai)
          : 0

      return Math.max(0, dasar - berjalan)
    }

    return (
      <main className="halaman-pertandingan">
        <header className="header-pertandingan">
          <div className="logo">
            <span className="logo-icon">♞</span>
            <span>Catur Klasik Online</span>
          </div>
          <span className="status-server">
            <span className={`status-dot ${terhubung ? '' : 'terputus'}`} />
            {ruang.status === 'finished'
              ? 'Pertandingan selesai'
              : terhubung ? 'Terhubung' : 'Menghubungkan...'}
          </span>
        </header>

        <div className="info-pertandingan">
          <span>RUANG {ruang.kode}</span>
          <span>
            Kamu bermain sebagai {warnaSaya === 'white' ? 'Putih' : 'Hitam'}
          </span>
        </div>

        <section className="area-pertandingan">
          <div className="pemain-pertandingan">
            <span className="simbol-pemain hitam">♚</span>
            <div className="identitas-pemain">
              <strong>{pemainAtas?.nama || 'Menunggu lawan'}</strong>
              <small>HITAM · {warnaSaya === 'black' ? 'KAMU' : 'LAWAN'}</small>
            </div>
            <span className={`jam-pemain ${ruang.jamAktif === 'black' && ruang.status === 'playing' ? 'jam-aktif' : ''}`}>
              {formatJamCatur(hitungSisaJam('black'))}
            </span>
          </div>

          <div className="wadah-papan">
            <ChessBoard
              fen={fen}
              warnaSaya={warnaSaya}
              onMove={kirimLangkah}
              terhubung={terhubung || ruang.status === 'finished'}
            />
          </div>

          <div className="pemain-pertandingan">
            <span className="simbol-pemain putih">♔</span>
            <div className="identitas-pemain">
              <strong>{pemainBawah?.nama || 'Menunggu lawan'}</strong>
              <small>PUTIH · {warnaSaya === 'white' ? 'KAMU' : 'LAWAN'}</small>
            </div>
            <span className={`jam-pemain ${ruang.jamAktif === 'white' && ruang.status === 'playing' ? 'jam-aktif' : ''}`}>
              {formatJamCatur(hitungSisaJam('white'))}
            </span>
          </div>
        </section>

        {ruang.status === 'finished' && (
          <section className="hasil-pertandingan" aria-live="polite">
            <strong className="judul-hasil">
              {ruang.pemenang
                ? ruang.pemenang === warnaSaya ? 'KAMU MENANG!' : 'KAMU KALAH'
                : 'PERTANDINGAN SERI'}
            </strong>
            <p>
              {ruang.pemenang
                ? `${pemainPemenang?.nama || 'Pemenang'} menang${ruang.alasanSelesai === 'waktu' ? ' karena waktu lawan habis.' : ' dengan skakmat.'}`
                : 'Tidak ada pemenang dalam pertandingan ini.'}
            </p>
            <button
              type="button"
              className="tombol-ulang"
              onClick={() => void ulangPermainan()}
              disabled={memuat || sudahSetujuSaya}
            >
              {memuat
                ? 'Memproses...'
                : sudahSetujuSaya
                  ? 'Menunggu persetujuan lawan...'
                  : '↻ Ulang Permainan'}
            </button>
            {sudahSetujuLawan && !sudahSetujuSaya && (
              <small>Lawan sudah setuju bermain ulang.</small>
            )}
            {sudahSetujuSaya && (
              <small>Persetujuanmu sudah dikirim. Menunggu lawan.</small>
            )}
          </section>
        )}

        <footer className="footer-pertandingan">
          <span>CATUR KLASIK ONLINE</span>
          <span>{terhubung ? 'Permainan tersinkronisasi' : 'Koneksi sedang dipulihkan'}</span>
          <button
            type="button"
            className="tombol-gabung"
            onClick={() => void keluarRuang()}
            disabled={memuat}
          >
            {memuat ? "Memproses..." : "Keluar dari permainan"}
          </button>
        </footer>
      </main>
    )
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

      {window.location.pathname !== '/pemilik' && (
      <>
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
            <button
              type="button"
              className="tombol-gabung"
              onClick={() => void keluarRuang()}
              disabled={memuat}
            >
              {memuat ? "Memproses..." : "Keluar dari ruang"}
            </button>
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
      </>
      )}

      {window.location.pathname === '/pemilik' && (
      <section className="panel panel-pemilik">
        <div className="panel-heading">
          <h2>Pemilik Utama</h2>
          <p>Pengaturan akses link ruang pertandingan.</p>
        </div>

        {!pemilikToken ? (
          <>
            <label htmlFor="username-pemilik">Username pemilik</label>
            <input
              id="username-pemilik"
              type="text"
              autoComplete="username"
              placeholder="Username"
              value={usernamePemilik}
              disabled={memuatPemilik}
              onChange={(e) => setUsernamePemilik(e.target.value)}
            />

            <label htmlFor="password-pemilik">Kata sandi</label>
            <input
              id="password-pemilik"
              type="password"
              autoComplete="current-password"
              placeholder="Kata sandi"
              value={passwordPemilik}
              disabled={memuatPemilik}
              onChange={(e) => setPasswordPemilik(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void loginPemilik()
              }}
            />

            <button
              type="button"
              className="tombol-buat"
              onClick={() => void loginPemilik()}
              disabled={memuatPemilik}
            >
              {memuatPemilik ? 'Memproses...' : 'Login Pemilik'}
            </button>
          </>
        ) : (
          <>
            <p className="pemilik-info">Login sebagai Pemilik Utama</p>

            <div className="status-link-pemilik">
              <p>
                Pembuatan ruang baru:{" "}
                <strong>
                  {pembuatanRuangAktif === null
                    ? "MEMUAT..."
                    : pembuatanRuangAktif
                      ? "AKTIF"
                      : "NONAKTIF"}
                </strong>
              </p>
              <button
                type="button"
                className="tombol-buat"
                onClick={() => void ubahStatusPembuatanRuang()}
                disabled={memuatPemilik || pembuatanRuangAktif === null}
              >
                {memuatPemilik
                  ? "Menyimpan..."
                  : pembuatanRuangAktif
                    ? "Nonaktifkan Pembuatan Ruang"
                    : "Aktifkan Pembuatan Ruang"}
              </button>
            </div>


            <div className="status-link-pemilik">
              <h3>Riwayat Pertandingan</h3>

              <button
                type="button"
                className="tombol-gabung"
                onClick={() => void muatRiwayatPertandingan()}
                disabled={memuatRiwayat}
              >
                {memuatRiwayat ? "Memuat..." : "Muat Ulang Riwayat"}
              </button>

              {riwayatPertandingan.length === 0 ? (
                <p>Belum ada hasil pertandingan tersimpan.</p>
              ) : (
                <div className="daftar-riwayat-pertandingan">
                  {riwayatPertandingan.map((hasil) => (
                    <div
                      key={hasil.id}
                      className="item-riwayat-pertandingan"
                    >
                      <p><strong>Ruang {hasil.kode}</strong></p>
                      <p>Putih: {hasil.putih}</p>
                      <p>Hitam: {hasil.hitam}</p>
                      <p>
                        Hasil:{" "}
                        <strong>
                          {hasil.pemenang === null
                            ? "Seri"
                            : `${hasil.namaPemenang} menang`}
                        </strong>
                      </p>
                      <p>
                        Alasan:{" "}
                        {hasil.alasanSelesai === "skakmat"
                          ? "Skakmat"
                          : hasil.alasanSelesai === "waktu"
                            ? "Waktu habis"
                            : "Seri"}
                      </p>
                      <p>
                        {new Date(hasil.selesaiPada).toLocaleString("id-ID")}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <label htmlFor="kode-kelola">Kode ruang yang dikelola</label>
            <div className="gabung">
              <input
                id="kode-kelola"
                type="text"
                placeholder="Masukkan kode ruang"
                value={kodeKelola}
                maxLength={12}
                disabled={memuatPemilik}
                onChange={(e) => {
                  setKodeKelola(e.target.value.toUpperCase())
                  setLinkKelola(null)
                  setPesanPemilik('')
                }}
              />
              <button
                type="button"
                className="tombol-gabung"
                onClick={() => void periksaLinkRuang()}
                disabled={memuatPemilik}
              >
                Periksa
              </button>
            </div>

            {linkKelola !== null && (
              <div className="status-link-pemilik">
                <p>
                  Status link:{' '}
                  <strong>{linkKelola ? 'AKTIF' : 'NONAKTIF'}</strong>
                </p>
                <button
                  type="button"
                  className="tombol-buat"
                  onClick={() => void ubahStatusLink()}
                  disabled={memuatPemilik}
                >
                  {memuatPemilik
                    ? 'Menyimpan...'
                    : linkKelola
                      ? 'Nonaktifkan Link'
                      : 'Aktifkan Link'}
                </button>
              </div>
            )}

            <button
              type="button"
              className="tombol-gabung"
              onClick={logoutPemilik}
              disabled={memuatPemilik}
            >
              Logout Pemilik
            </button>
          </>
        )}

        {pesanPemilik && (
          <p className="pesan-pemilik" role="status">{pesanPemilik}</p>
        )}
      </section>
      )}

      {window.location.pathname !== '/pemilik' && (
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
      )}

      {window.location.pathname !== '/pemilik' && (
      <footer>
        <span>CATUR KLASIK ONLINE</span>
        <span>Strategi dimulai dari langkah pertama.</span>
      </footer>
      )}

      {window.location.pathname === '/pemilik' && (
        <footer><span>CATUR KLASIK ONLINE · HALAMAN PEMILIK</span></footer>
      )}
    </main>
  )
}

export default App
