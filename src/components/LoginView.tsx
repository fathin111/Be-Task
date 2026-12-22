import { BookOpen, ChevronDown, ChevronUp, Eye, EyeOff, GraduationCap, ShieldCheck, UserCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest, setAuthToken } from '../lib/api';
import type { DemoInfo, DosenOptions, PublicConfig, SessionUser, UserRole } from '../types';

interface LoginViewProps {
  publicConfig: PublicConfig;
  onLoginSuccess: (user: SessionUser) => void;
}

export function LoginView({ publicConfig, onLoginSuccess }: LoginViewProps) {
  const [role, setRole] = useState<UserRole>('mahasiswa');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPin, setShowPin] = useState(false);

  // Mahasiswa state
  const [mhsName, setMhsName] = useState('');
  const [mhsNim, setMhsNim] = useState('');
  const [mhsPin, setMhsPin] = useState('');

  // Dosen state
  const [dosenOptions, setDosenOptions] = useState<DosenOptions>({ lecturers: [], courses: [] });
  const [selectedLecturerId, setSelectedLecturerId] = useState<string>('');
  const [selectedCourseId, setSelectedCourseId] = useState<string>('');
  const [dosenPin, setDosenPin] = useState('');

  // Admin state
  const [adminPin, setAdminPin] = useState('');
  const [adminConfirmPin, setAdminConfirmPin] = useState('');

  // Demo helper state
  const [demoInfo, setDemoInfo] = useState<DemoInfo | null>(null);
  const [demoOpen, setDemoOpen] = useState(false);

  useEffect(() => {
    apiRequest<DosenOptions>('/api/auth/dosen-options')
      .then((data) => {
        setDosenOptions(data);
        if (data.lecturers.length > 0) {
          const firstLecId = String(data.lecturers[0].id);
          setSelectedLecturerId(firstLecId);
          const firstCourse = data.courses.find((c) => c.lecturerId === data.lecturers[0].id);
          if (firstCourse) {
            setSelectedCourseId(String(firstCourse.id));
          }
        }
      })
      .catch(() => {
        // handled cleanly when user switches tab
      });

    if (publicConfig.hasDemoData) {
      apiRequest<DemoInfo>('/api/public/demo-info')
        .then((info) => setDemoInfo(info))
        .catch(() => {});
    }
  }, [publicConfig.hasDemoData]);

  const filteredDosenCourses = dosenOptions.courses.filter(
    (c) => String(c.lecturerId) === selectedLecturerId
  );

  function handleLecturerChange(nextLecId: string) {
    setSelectedLecturerId(nextLecId);
    const firstMatch = dosenOptions.courses.find((c) => String(c.lecturerId) === nextLecId);
    setSelectedCourseId(firstMatch ? String(firstMatch.id) : '');
    setError(null);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (role === 'mahasiswa') {
        const res = await apiRequest<{ token: string; user: SessionUser }>('/api/auth/login/mahasiswa', {
          method: 'POST',
          body: JSON.stringify({ name: mhsName, nim: mhsNim, pin: mhsPin }),
        });
        setAuthToken(res.token);
        onLoginSuccess(res.user);
      } else if (role === 'dosen') {
        const res = await apiRequest<{ token: string; user: SessionUser }>('/api/auth/login/dosen', {
          method: 'POST',
          body: JSON.stringify({
            lecturerId: Number(selectedLecturerId),
            courseId: Number(selectedCourseId),
            pin: dosenPin,
          }),
        });
        setAuthToken(res.token);
        onLoginSuccess(res.user);
      } else if (!publicConfig.adminConfigured) {
        if (adminPin.trim().length < 6) {
          setError('PIN Admin minimal 6 karakter.');
          setLoading(false);
          return;
        }
        if (adminPin.trim() !== adminConfirmPin.trim()) {
          setError('Konfirmasi PIN Admin tidak cocok.');
          setLoading(false);
          return;
        }
        const res = await apiRequest<{ token: string; user: SessionUser }>('/api/auth/admin-setup', {
          method: 'POST',
          body: JSON.stringify({ pin: adminPin }),
        });
        setAuthToken(res.token);
        onLoginSuccess(res.user);
      } else {
        const res = await apiRequest<{ token: string; user: SessionUser }>('/api/auth/login/admin', {
          method: 'POST',
          body: JSON.stringify({ pin: adminPin }),
        });
        setAuthToken(res.token);
        onLoginSuccess(res.user);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal masuk ke sistem.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col justify-center px-4 py-8 md:px-8" style={{ backgroundColor: 'var(--bt-bg)' }}>
      <div className="w-full max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        {/* Left: Clean Academic Identity Panel */}
        <div
          className="relative overflow-hidden lg:col-span-5 flex flex-col justify-between p-6 md:p-8 rounded-3xl border border-[var(--bt-border)]"
          style={{ background: 'linear-gradient(160deg, var(--bt-accent-soft) 0%, #ffffff 62%)' }}
        >
          <div
            className="pointer-events-none absolute -right-14 -top-14 w-44 h-44 rounded-full opacity-25"
            style={{ backgroundColor: 'var(--bt-accent)' }}
            aria-hidden="true"
          />
          <div className="relative">
            <div className="flex items-center gap-3 mb-8">
              <div
                className="w-11 h-11 rounded-2xl flex items-center justify-center text-white shrink-0"
                style={{ backgroundColor: 'var(--bt-accent)' }}
              >
                <BookOpen className="w-5 h-5" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight text-[var(--bt-text)]">
                  {publicConfig.appName || 'Be-Task'}
                </h1>
                <p className="text-xs text-[var(--bt-text-muted)]">
                  {publicConfig.appSubtitle || 'Manajemen Pendidikan Islam · Kelas 3B'}
                </p>
              </div>
            </div>

            <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-[var(--bt-text)] leading-snug mb-4 [text-wrap:balance]">
              Portal Pengumpulan & Rekap Tugas MPI 3B
            </h2>
            <p className="text-sm md:text-base text-[var(--bt-text-muted)] leading-relaxed mb-8">
              Satu ruang rapi untuk mahasiswa mengumpulkan tugas PDF, dosen memeriksa folder pertemuan, dan memantau status pengumpulan kelas secara langsung.
            </p>
          </div>

          <div className="space-y-4 pt-6 border-t border-[var(--bt-border)]">
            <div className="flex items-start gap-3">
              <GraduationCap className="w-5 h-5 mt-0.5 shrink-0" style={{ color: 'var(--bt-accent)' }} aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-[var(--bt-text)]">Mahasiswa MPI 3B</p>
                <p className="text-xs text-[var(--bt-text-muted)]">
                  Unggah tugas PDF hingga 10 MB, pantau status, dan ganti file sebelum batas waktu.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <UserCheck className="w-5 h-5 mt-0.5 shrink-0" style={{ color: 'var(--bt-accent)' }} aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-[var(--bt-text)]">Dosen Pengampu</p>
                <p className="text-xs text-[var(--bt-text-muted)]">
                  Akses folder Tugas, UTS, dan UAS khusus mata kuliah yang diampu dengan pratinjau PDF di aplikasi.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 mt-0.5 shrink-0" style={{ color: 'var(--bt-accent)' }} aria-hidden="true" />
              <div>
                <p className="text-sm font-semibold text-[var(--bt-text)]">Verifikasi Server & PIN Pribadi</p>
                <p className="text-xs text-[var(--bt-text-muted)]">
                  Hak akses setiap peran diperiksa di server dan PIN awal wajib diganti saat pertama kali masuk.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Role-based Login Form */}
        <div className="lg:col-span-7 flex flex-col justify-center p-6 md:p-8 rounded-3xl border border-[var(--bt-border)] bg-[var(--bt-surface)]">
          <div className="mb-6">
            <p className="text-xs font-medium text-[var(--bt-text-muted)] mb-2">Pilih Peran Masuk</p>
            <div className="grid grid-cols-3 gap-2 p-1.5 rounded-2xl bg-[var(--bt-surface-muted)]">
              {(
                [
                  { key: 'mahasiswa', label: 'Mahasiswa' },
                  { key: 'dosen', label: 'Dosen' },
                  { key: 'admin', label: 'Admin' },
                ] as const
              ).map((tab) => {
                const active = role === tab.key;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => {
                      setRole(tab.key);
                      setError(null);
                    }}
                    className={`min-h-[48px] px-3 py-2.5 rounded-xl text-sm font-semibold transition-all whitespace-nowrap ${
                      active
                        ? 'bg-white text-[var(--bt-text)] shadow-sm'
                        : 'text-[var(--bt-text-muted)] hover:text-[var(--bt-text)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="mb-5 p-4 rounded-2xl border border-rose-200 bg-rose-50 text-sm font-medium text-rose-800"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {role === 'mahasiswa' && (
              <>
                <div>
                  <label htmlFor="mhs-name" className="block text-sm font-semibold text-[var(--bt-text)] mb-1.5">
                    Nama Lengkap
                  </label>
                  <input
                    id="mhs-name"
                    type="text"
                    required
                    value={mhsName}
                    onChange={(e) => setMhsName(e.target.value)}
                    placeholder="Masukkan nama sesuai daftar kelas"
                    className="w-full min-h-[48px] px-4 py-3 rounded-xl border border-[var(--bt-border)] bg-white text-base text-[var(--bt-text)] focus:outline-none focus:ring-2 focus:ring-[var(--bt-accent)]"
                  />
                </div>
                <div>
                  <label htmlFor="mhs-nim" className="block text-sm font-semibold text-[var(--bt-text)] mb-1.5">
                    NIM
                  </label>
                  <input
                    id="mhs-nim"
                    type="text"
                    inputMode="numeric"
                    required
                    value={mhsNim}
                    onChange={(e) => setMhsNim(e.target.value)}
                    placeholder="Contoh: 240101001"
                    className="w-full min-h-[48px] px-4 py-3 rounded-xl border border-[var(--bt-border)] bg-white text-base font-mono tabular-nums text-[var(--bt-text)] focus:outline-none focus:ring-2 focus:ring-[var(--bt-accent)]"
                  />
                </div>
                <div>
                  <label htmlFor="mhs-pin" className="block text-sm font-semibold text-[var(--bt-text)] mb-1.5">
                    PIN
                  </label>
                  <div className="relative">
                    <input
                      id="mhs-pin"
                      type={showPin ? 'text' : 'password'}
                      required
                      value={mhsPin}
                      onChange={(e) => setMhsPin(e.target.value)}
                      placeholder="Masukkan PIN Anda"
                      className="w-full min-h-[48px] pl-4 pr-12 py-3 rounded-xl border border-[var(--bt-border)] bg-white text-base font-mono text-[var(--bt-text)] focus:outline-none focus:ring-2 focus:ring-[var(--bt-accent)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPin((v) => !v)}
                      aria-label={showPin ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-[var(--bt-text-muted)] hover:text-[var(--bt-text)]"
                    >
                      {showPin ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </button>
                  </div>
                </div>
              </>
            )}

            {role === 'dosen' && (
              <>
                <div>
                  <label htmlFor="dosen-name" className="block text-sm font-semibold text-[var(--bt-text)] mb-1.5">
                    Pilih Nama Dosen
                  </label>
                  <select
                    id="dosen-name"
                    required
                    value={selectedLecturerId}
                    onChange={(e) => handleLecturerChange(e.target.value)}
                    className="w-full min-h-[48px] px-4 py-3 rounded-xl border border-[var(--bt-border)] bg-white text-base text-[var(--bt-text)] focus:outline-none focus:ring-2 focus:ring-[var(--bt-accent)]"
                  >
                    {dosenOptions.lecturers.length === 0 && (
                      <option value="">Belum ada data dosen</option>
                    )}
                    {dosenOptions.lecturers.map((lec) => (
                      <option key={lec.id} value={lec.id}>
                        {lec.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="dosen-course" className="block text-sm font-semibold text-[var(--bt-text)] mb-1.5">
                    Pilih Mata Kuliah
                  </label>
                  <select
                    id="dosen-course"
                    required
                    value={selectedCourseId}
                    onChange={(e) => setSelectedCourseId(e.target.value)}
                    className="w-full min-h-[48px] px-4 py-3 rounded-xl border border-[var(--bt-border)] bg-white text-base text-[var(--bt-text)] focus:outline-none focus:ring-2 focus:ring-[var(--bt-accent)]"
                  >
                    {filteredDosenCourses.length === 0 && (
                      <option value="">Tidak ada mata kuliah terdaftar</option>
                    )}
                    {filteredDosenCourses.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} — {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="dosen-pin" className="block text-sm font-semibold text-[var(--bt-text)] mb-1.5">
                    PIN Dosen
                  </label>
                  <div className="relative">
                    <input
                      id="dosen-pin"
                      type={showPin ? 'text' : 'password'}
                      required
                      value={dosenPin}
                      onChange={(e) => setDosenPin(e.target.value)}
                      placeholder="Masukkan PIN Dosen"
                      className="w-full min-h-[48px] pl-4 pr-12 py-3 rounded-xl border border-[var(--bt-border)] bg-white text-base font-mono text-[var(--bt-text)] focus:outline-none focus:ring-2 focus:ring-[var(--bt-accent)]"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPin((v) => !v)}
                      aria-label={showPin ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-[var(--bt-text-muted)] hover:text-[var(--bt-text)]"
                    >
                      {showPin ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </button>
                  </div>
                </div>
              </>
            )}

            {role === 'admin' && (
              <>
                {!publicConfig.adminConfigured ? (
                  <div className="space-y-4">
                    <div className="p-4 rounded-2xl bg-[var(--bt-accent-soft)] text-sm text-[var(--bt-accent-text)]">
                      PIN Admin belum diatur. Buat PIN Admin pertama kali untuk mengelola kelas MPI 3B.
                    </div>
                    <div>
                      <label htmlFor="admin-new-pin" className="block text-sm font-semibold text-[var(--bt-text)] mb-1.5">
                        Buat PIN Admin Baru (minimal 6 karakter)
                      </label>
                      <input
                        id="admin-new-pin"
                        type={showPin ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={adminPin}
                        onChange={(e) => setAdminPin(e.target.value)}
                        placeholder="Masukkan PIN Admin baru"
                        className="w-full min-h-[48px] px-4 py-3 rounded-xl border border-[var(--bt-border)] bg-white text-base font-mono text-[var(--bt-text)] focus:outline-none focus:ring-2 focus:ring-[var(--bt-accent)]"
                      />
                    </div>
                    <div>
                      <label htmlFor="admin-confirm-pin" className="block text-sm font-semibold text-[var(--bt-text)] mb-1.5">
                        Ulangi PIN Admin
                      </label>
                      <input
                        id="admin-confirm-pin"
                        type={showPin ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={adminConfirmPin}
                        onChange={(e) => setAdminConfirmPin(e.target.value)}
                        placeholder="Ketik ulang PIN Admin"
                        className="w-full min-h-[48px] px-4 py-3 rounded-xl border border-[var(--bt-border)] bg-white text-base font-mono text-[var(--bt-text)] focus:outline-none focus:ring-2 focus:ring-[var(--bt-accent)]"
                      />
                    </div>
                  </div>
                ) : (
                  <div>
                    <label htmlFor="admin-pin" className="block text-sm font-semibold text-[var(--bt-text)] mb-1.5">
                      PIN Khusus Admin
                    </label>
                    <div className="relative">
                      <input
                        id="admin-pin"
                        type={showPin ? 'text' : 'password'}
                        required
                        value={adminPin}
                        onChange={(e) => setAdminPin(e.target.value)}
                        placeholder="Masukkan PIN Admin"
                        className="w-full min-h-[48px] pl-4 pr-12 py-3 rounded-xl border border-[var(--bt-border)] bg-white text-base font-mono text-[var(--bt-text)] focus:outline-none focus:ring-2 focus:ring-[var(--bt-accent)]"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPin((v) => !v)}
                        aria-label={showPin ? 'Sembunyikan PIN' : 'Tampilkan PIN'}
                        className="absolute right-2 top-1/2 -translate-y-1/2 min-w-[44px] min-h-[44px] flex items-center justify-center text-[var(--bt-text-muted)] hover:text-[var(--bt-text)]"
                      >
                        {showPin ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[52px] px-6 py-3.5 rounded-xl text-base font-semibold text-white transition-all active:scale-[0.99] disabled:opacity-60"
              style={{ backgroundColor: 'var(--bt-accent)' }}
            >
              {loading
                ? 'Memverifikasi...'
                : role === 'mahasiswa'
                  ? 'Masuk sebagai Mahasiswa'
                  : role === 'dosen'
                    ? 'Masuk sebagai Dosen'
                    : !publicConfig.adminConfigured
                      ? 'Simpan PIN & Masuk Admin'
                      : 'Masuk sebagai Admin'}
            </button>
          </form>

          {/* Collapsible Demo Helper */}
          {demoInfo?.hasDemoData && (
            <div className="mt-6 pt-5 border-t border-[var(--bt-border)]">
              <button
                type="button"
                onClick={() => setDemoOpen((o) => !o)}
                className="w-full min-h-[44px] flex items-center justify-between text-left text-sm font-medium text-[var(--bt-text-muted)] hover:text-[var(--bt-text)]"
              >
                <span>Data Contoh untuk Uji Coba (Tahap 1)</span>
                {demoOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>

              {demoOpen && (
                <div className="mt-3 space-y-3 text-xs text-[var(--bt-text-muted)]">
                  <p>
                    PIN awal akun contoh adalah <span className="font-mono font-semibold text-[var(--bt-text)]">{demoInfo.initialPinHint}</span> (wajib diganti saat login pertama). Klik nama untuk mengisi otomatis:
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {demoInfo.students.map((st) => (
                      <button
                        key={st.nim}
                        type="button"
                        onClick={() => {
                          setRole('mahasiswa');
                          setMhsName(st.name);
                          setMhsNim(st.nim);
                          setMhsPin(demoInfo.initialPinHint);
                          setError(null);
                        }}
                        className="min-h-[44px] p-2.5 rounded-xl border border-[var(--bt-border)] bg-[var(--bt-surface-muted)] hover:bg-white text-left transition-colors"
                      >
                        <div className="font-semibold text-[var(--bt-text)] truncate">{st.name}</div>
                        <div className="font-mono tabular-nums text-[var(--bt-text-muted)]">
                          {st.nim} · {st.group_name}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
