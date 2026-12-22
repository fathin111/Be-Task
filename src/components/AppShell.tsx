import {
  BookOpen,
  Calendar,
  ClipboardList,
  FileText,
  FileUp,
  FolderCog,
  LayoutDashboard,
  LogOut,
  Palette,
  Settings,
  SlidersHorizontal,
  Users,
} from 'lucide-react';
import type { ReactNode } from 'react';
import type { SessionUser } from '../types';

export interface NavDestination {
  id: string;
  label: string;
}

interface AppShellProps {
  user: SessionUser;
  appName?: string;
  navItems: NavDestination[];
  activeNav: string;
  onSelectNav: (id: string) => void;
  onLogout: () => void;
  children: ReactNode;
}

function getMobileNavIcon(id: string) {
  switch (id) {
    case 'dashboard':
      return LayoutDashboard;
    case 'upload':
      return FileUp;
    case 'rps':
      return FileText;
    case 'groups':
      return Users;
    case 'pj':
      return SlidersHorizontal;
    case 'recap':
      return ClipboardList;
    case 'data':
      return Settings;
    case 'files':
      return FolderCog;
    case 'info':
      return Calendar;
    case 'theme':
      return Palette;
    default:
      return ClipboardList;
  }
}

export function AppShell({
  user,
  appName = 'Be-Task',
  navItems,
  activeNav,
  onSelectNav,
  onLogout,
  children,
}: AppShellProps) {
  const roleLabel =
    user.role === 'mahasiswa'
      ? user.isPjMatkul
        ? 'Mahasiswa · PJ Matkul'
        : 'Mahasiswa'
      : user.role === 'dosen'
        ? 'Dosen'
        : 'Admin';

  return (
    <div className="min-h-screen flex flex-col" style={{ backgroundColor: 'var(--bt-bg)' }}>
      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--bt-border)] bg-white/95 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-4 md:px-8 h-14 md:h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <div className="flex items-center gap-2.5 shrink-0">
            <span
              className="w-8 h-8 rounded-xl flex items-center justify-center text-white shrink-0"
              style={{ backgroundColor: 'var(--bt-accent)' }}
            >
              <BookOpen className="w-4 h-4" aria-hidden="true" />
            </span>
            <span className="text-lg font-bold tracking-tight text-[var(--bt-text)] whitespace-nowrap shrink-0">
              {appName}
            </span>
          </div>

          {/* Zone 2: Concise Single-line Nav Links (Desktop) */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-semibold">
            {navItems.map((item) => {
              const active = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectNav(item.id)}
                  className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                    active
                      ? 'text-[var(--bt-accent-text)] border-[var(--bt-accent)]'
                      : 'text-[var(--bt-text-muted)] border-transparent hover:text-[var(--bt-text)]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: User + Primary Keluar Action */}
          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline text-xs font-medium text-[var(--bt-text-muted)] max-w-[210px] truncate">
              {user.name} · {roleLabel}
            </span>
            <button
              type="button"
              onClick={onLogout}
              className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] bg-white hover:bg-[var(--bt-surface-muted)] text-xs font-semibold text-[var(--bt-text)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Keluar</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Canvas */}
      <main
        className={`flex-1 w-full max-w-6xl mx-auto px-4 md:px-8 py-6 md:py-8 ${
          navItems.length > 1 ? 'pb-24 md:pb-10' : 'pb-10'
        }`}
      >
        {children}
      </main>

      {/* Mobile Bottom Nav Bar (compact 64px height, 44px+ hitboxes) */}
      {navItems.length > 1 && (
        <nav
          aria-label="Navigasi Utama"
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 backdrop-blur-md border-t border-[var(--bt-border)] grid"
          style={{ gridTemplateColumns: `repeat(${navItems.length}, minmax(0, 1fr))` }}
        >
          {navItems.map((item) => {
            const active = activeNav === item.id;
            const Icon = getMobileNavIcon(item.id);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectNav(item.id)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-1 text-[10px] font-semibold truncate ${
                  active ? 'text-[var(--bt-accent-text)]' : 'text-[var(--bt-text-muted)]'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span className="truncate max-w-full">{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
}
