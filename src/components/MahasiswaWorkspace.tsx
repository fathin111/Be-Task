import { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import type { MahasiswaCourse, MahasiswaDashboardData, MahasiswaSlot, SessionUser } from '../types';
import { MahasiswaDashboardView } from './MahasiswaDashboardView';
import { MahasiswaRpsView } from './MahasiswaRpsView';
import { MahasiswaUploadView } from './MahasiswaUploadView';
import { PjMatkulView } from './PjMatkulView';
import { SpinWheelView } from './SpinWheelView';

interface MahasiswaWorkspaceProps {
  user: SessionUser;
  activeTab: string;
  onSelectTab: (tab: string) => void;
}

interface SlotsResponse {
  student: { id: number; nim: string; name: string; groupName: string | null };
  courses: MahasiswaCourse[];
  slots: MahasiswaSlot[];
}

export function MahasiswaWorkspace({ user, activeTab, onSelectTab }: MahasiswaWorkspaceProps) {
  const [dashboard, setDashboard] = useState<MahasiswaDashboardData | null>(null);
  const [slotsData, setSlotsData] = useState<SlotsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const [dashRes, slotsRes] = await Promise.all([
        apiRequest<MahasiswaDashboardData>('/api/mahasiswa/dashboard'),
        apiRequest<SlotsResponse>('/api/mahasiswa/slots'),
      ]);
      setDashboard(dashRes);
      setSlotsData(slotsRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data mahasiswa.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  if (loading && !dashboard) {
    return (
      <div className="space-y-4">
        <div className="h-28 rounded-2xl bg-white border border-[var(--bt-border)] animate-pulse" />
        <div className="h-64 rounded-2xl bg-white border border-[var(--bt-border)] animate-pulse" />
      </div>
    );
  }

  if (error && !dashboard) {
    return (
      <div className="p-6 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 space-y-3">
        <p className="font-semibold">{error}</p>
        <button
          type="button"
          onClick={loadAll}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-white border border-rose-200 text-sm font-semibold text-rose-800"
        >
          Coba Lagi
        </button>
      </div>
    );
  }

  if (activeTab === 'dashboard' && dashboard) {
    return (
      <MahasiswaDashboardView
        dashboard={dashboard}
        slots={slotsData?.slots ?? []}
        onGoToUpload={() => onSelectTab('upload')}
        onGoToGroups={() => onSelectTab('groups')}
      />
    );
  }

  if (activeTab === 'upload') {
    return <MahasiswaUploadView user={user} />;
  }

  if (activeTab === 'rps' && dashboard) {
    return <MahasiswaRpsView courses={dashboard.courses} />;
  }

  if (activeTab === 'groups') {
    return <SpinWheelView onGroupsUpdated={() => loadAll()} />;
  }

  if (activeTab === 'pj' && user.isPjMatkul) {
    return <PjMatkulView onCourseDataUpdated={() => loadAll()} />;
  }

  return <MahasiswaUploadView user={user} />;
}
