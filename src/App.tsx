/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { AdminFullView } from './components/AdminFullView';
import { AppShell, type NavDestination } from './components/AppShell';
import { ChangePinModal } from './components/ChangePinModal';
import { DosenFolderView } from './components/DosenFolderView';
import { LoginView } from './components/LoginView';
import { MahasiswaWorkspace } from './components/MahasiswaWorkspace';
import { apiRequest, applyThemeToDocument, setAuthToken } from './lib/api';
import type { PublicConfig, SessionUser, ThemeConfig } from './types';

const DEFAULT_THEME: ThemeConfig = {
  preset: 'periwinkle',
  accent: '#5563c7',
  accentSoft: '#ebeefc',
  accentText: '#354199',
  bg: '#f7f6f9',
  surfaceMuted: '#f1eff6',
  cardStyle: 'soft',
};

export default function App() {
  const [publicConfig, setPublicConfig] = useState<PublicConfig>({
    adminConfigured: true,
    hasDemoData: false,
    appName: 'Be-Task',
    appSubtitle: 'Manajemen Pendidikan Islam · Kelas 3B',
    theme: DEFAULT_THEME,
  });
  const [configLoaded, setConfigLoaded] = useState(false);
  const [user, setUser] = useState<SessionUser | null>(null);
  const [mhsTab, setMhsTab] = useState<string>('dashboard');
  const [adminTab, setAdminTab] = useState<string>('recap');

  function loadPublicConfig() {
    apiRequest<PublicConfig>('/api/public/config')
      .then((cfg) => {
        setPublicConfig(cfg);
        applyThemeToDocument(cfg.theme);
        document.title = `${cfg.appName} — ${cfg.appSubtitle}`;
      })
      .catch(() => {})
      .finally(() => setConfigLoaded(true));
  }

  useEffect(() => {
    loadPublicConfig();
  }, []);

  function handleLoginSuccess(loggedInUser: SessionUser) {
    setUser(loggedInUser);
    setMhsTab('dashboard');
    setAdminTab('recap');
  }

  function handleLogout() {
    setAuthToken(null);
    setUser(null);
    loadPublicConfig();
  }

  if (!configLoaded) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ backgroundColor: 'var(--bt-bg)' }}>
        <p className="text-sm font-medium text-[var(--bt-text-muted)]">Memuat Be-Task MPI 3B...</p>
      </div>
    );
  }

  if (!user) {
    return <LoginView publicConfig={publicConfig} onLoginSuccess={handleLoginSuccess} />;
  }

  if (user.mustChangePin) {
    return (
      <ChangePinModal
        user={user}
        onSuccess={(updated) => setUser(updated)}
        onLogout={handleLogout}
      />
    );
  }

  const navItems: NavDestination[] =
    user.role === 'mahasiswa'
      ? [
          { id: 'dashboard', label: 'Dashboard' },
          { id: 'upload', label: 'Tugas' },
          { id: 'rps', label: 'RPS' },
          { id: 'groups', label: 'Kelompok' },
          ...(user.isPjMatkul ? [{ id: 'pj', label: 'PJ Matkul' }] : []),
        ]
      : user.role === 'dosen'
        ? [{ id: 'folders', label: 'Folder & Rekap' }]
        : [
            { id: 'recap', label: 'Rekap' },
            { id: 'data', label: 'Kelas' },
            { id: 'groups', label: 'Kelompok' },
            { id: 'files', label: 'File' },
            { id: 'info', label: 'Jadwal' },
            { id: 'theme', label: 'Warna' },
          ];

  const activeNav =
    user.role === 'mahasiswa' ? mhsTab : user.role === 'admin' ? adminTab : navItems[0].id;

  return (
    <AppShell
      user={user}
      appName={publicConfig.appName}
      navItems={navItems}
      activeNav={activeNav}
      onSelectNav={(id) => {
        if (user.role === 'mahasiswa') setMhsTab(id);
        if (user.role === 'admin') setAdminTab(id);
      }}
      onLogout={handleLogout}
    >
      {user.role === 'mahasiswa' && (
        <MahasiswaWorkspace user={user} activeTab={mhsTab} onSelectTab={setMhsTab} />
      )}
      {user.role === 'dosen' && <DosenFolderView user={user} />}
      {user.role === 'admin' && (
        <AdminFullView
          activeTab={adminTab}
          appName={publicConfig.appName}
          appSubtitle={publicConfig.appSubtitle}
          currentTheme={publicConfig.theme}
          onAppInfoUpdated={(appName, appSubtitle) => {
            setPublicConfig((prev) => ({ ...prev, appName, appSubtitle }));
            document.title = `${appName} — ${appSubtitle}`;
          }}
          onThemeUpdated={(nextTheme) => {
            setPublicConfig((prev) => ({ ...prev, theme: nextTheme }));
            applyThemeToDocument(nextTheme);
          }}
          onDemoDataCleared={() => loadPublicConfig()}
        />
      )}
    </AppShell>
  );
}
