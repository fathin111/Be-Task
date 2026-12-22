import { KeyRound, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { apiRequest, setAuthToken } from '../lib/api';
import type { SessionUser } from '../types';

interface ChangePinModalProps {
  user: SessionUser;
  onSuccess: (updatedUser: SessionUser) => void;
  onLogout: () => void;
}

export function ChangePinModal({ user, onSuccess, onLogout }: ChangePinModalProps) {
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (newPin.trim().length < 6) {
      setError('PIN baru minimal 6 karakter.');
      return;
    }
    if (newPin.trim() !== confirmPin.trim()) {
      setError('Konfirmasi PIN baru tidak cocok.');
      return;
    }
    if (newPin.trim() === currentPin.trim()) {
      setError('PIN baru harus berbeda dari PIN awal.');
      return;
    }

    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: SessionUser }>('/api/auth/change-pin', {
        method: 'POST',
        body: JSON.stringify({ currentPin, newPin }),
      });
      setAuthToken(res.token);
      onSuccess(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui PIN.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-8" style={{ backgroundColor: 'var(--bt-bg)' }}>
      <div className="w-full max-w-md p-6 md:p-8 rounded-3xl border border-[var(--bt-border)] bg-[var(--bt-surface)]">
        <div className="flex items-center gap-3 mb-5">
          <div
            className="w-11 h-11 rounded-2xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--bt-accent-soft)', color: 'var(--bt-accent-text)' }}
          >
            <KeyRound className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-[var(--bt-text)]">Wajib Ganti PIN Awal</h2>
            <p className="text-xs text-[var(--bt-text-muted)]">
              {user.name} {user.nim ? `· ${user.nim}` : ''}
            </p>
          </div>
        </div>

        <div className="mb-5 p-4 rounded-2xl bg-amber-50 border border-amber-200 flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-sm text-amber-900 leading-relaxed">
            Ini adalah login pertama Anda dengan PIN awal dari admin. Buat PIN pribadi baru sebelum melanjutkan ke Be-Task.
          </p>
        </div>

        {error && (
          <div role="alert" className="mb-4 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="pin-old" className="block text-sm font-semibold text-[var(--bt-text)] mb-1.5">
              PIN Awal / Lama
            </label>
            <input
              id="pin-old"
              type="password"
              required
              value={currentPin}
              onChange={(e) => setCurrentPin(e.target.value)}
              placeholder="Masukkan PIN yang baru saja digunakan"
              className="w-full min-h-[48px] px-4 py-3 rounded-xl border border-[var(--bt-border)] bg-white text-base font-mono text-[var(--bt-text)] focus:outline-none focus:ring-2 focus:ring-[var(--bt-accent)]"
            />
          </div>

          <div>
            <label htmlFor="pin-new" className="block text-sm font-semibold text-[var(--bt-text)] mb-1.5">
              PIN Baru (min. 6 karakter)
            </label>
            <input
              id="pin-new"
              type="password"
              required
              minLength={6}
              value={newPin}
              onChange={(e) => setNewPin(e.target.value)}
              placeholder="Buat PIN pribadi Anda"
              className="w-full min-h-[48px] px-4 py-3 rounded-xl border border-[var(--bt-border)] bg-white text-base font-mono text-[var(--bt-text)] focus:outline-none focus:ring-2 focus:ring-[var(--bt-accent)]"
            />
          </div>

          <div>
            <label htmlFor="pin-confirm" className="block text-sm font-semibold text-[var(--bt-text)] mb-1.5">
              Ulangi PIN Baru
            </label>
            <input
              id="pin-confirm"
              type="password"
              required
              minLength={6}
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value)}
              placeholder="Ketik ulang PIN baru"
              className="w-full min-h-[48px] px-4 py-3 rounded-xl border border-[var(--bt-border)] bg-white text-base font-mono text-[var(--bt-text)] focus:outline-none focus:ring-2 focus:ring-[var(--bt-accent)]"
            />
          </div>

          <div className="pt-2 flex flex-col gap-2.5">
            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[50px] px-5 py-3 rounded-xl text-base font-semibold text-white transition-all disabled:opacity-60"
              style={{ backgroundColor: 'var(--bt-accent)' }}
            >
              {loading ? 'Menyimpan PIN...' : 'Simpan PIN Baru & Lanjutkan'}
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-medium text-[var(--bt-text-muted)] hover:bg-[var(--bt-surface-muted)]"
            >
              Keluar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
