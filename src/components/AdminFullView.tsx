import {
  ArrowLeft,
  Calendar,
  Download,
  Edit3,
  Eye,
  FileSpreadsheet,
  FileUp,
  FolderInput,
  KeyRound,
  Megaphone,
  Palette,
  Plus,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  apiRequest,
  formatFileSize,
  formatIndonesianDateTime,
  toLocalDateTimeInputValue,
  triggerAuthenticatedDownload,
} from '../lib/api';
import type { FolderCounts, SlotDetailAndRecap, SubmissionStatus, ThemeConfig } from '../types';
import { PdfPreviewModal, type PreviewableSubmission } from './PdfPreviewModal';
import { SpinWheelView } from './SpinWheelView';
import { StatusLabel } from './StatusLabel';

interface AdminManagementData {
  courses: {
    id: number;
    code: string;
    name: string;
    lecturerId: number;
    pjStudentId: number | null;
    hasRps: boolean;
    rpsOriginalName: string | null;
    lecturerName: string;
    pjStudentName: string | null;
  }[];
  students: { id: number; nim: string; name: string; groupName: string | null; mustChangePin: number; isDemo: number }[];
  lecturers: { id: number; name: string; mustChangePin: number; isDemo: number }[];
  slots: {
    id: number;
    courseId: number;
    courseCode: string;
    courseName: string;
    category: 'Tugas' | 'UTS' | 'UAS';
    meetingNumber: number | null;
    title: string;
    description: string;
    deadline: string;
    allowGroup: number;
  }[];
  announcements: { id: number; title: string; content: string; authorLabel: string; isPinned: number; createdAt: string }[];
  schedules: {
    id: number;
    dayOfWeek: string;
    startTime: string;
    endTime: string;
    courseId: number;
    courseCode: string;
    courseName: string;
    room: string;
    note: string;
  }[];
  files: {
    id: number;
    slotId: number;
    studentId: number;
    submissionType: 'individu' | 'kelompok';
    groupName: string | null;
    originalFilename: string;
    fileSize: number;
    uploadedAt: string;
    studentName: string;
    studentNim: string;
    category: string;
    meetingNumber: number | null;
    slotTitle: string;
    courseCode: string;
    courseName: string;
  }[];
}

interface AdminOverviewResponse {
  slotSummaries: {
    id: number;
    courseId: number;
    courseCode: string;
    courseName: string;
    category: 'Tugas' | 'UTS' | 'UAS';
    meetingNumber: number | null;
    title: string;
    deadline: string;
    counts: FolderCounts;
  }[];
}

const PASTEL_PRESETS: { name: string; theme: ThemeConfig }[] = [
  {
    name: 'Periwinkle Lembut',
    theme: {
      preset: 'periwinkle',
      accent: '#5563c7',
      accentSoft: '#ebeefc',
      accentText: '#354199',
      bg: '#f7f6f9',
      surfaceMuted: '#f1eff6',
      cardStyle: 'soft',
    },
  },
  {
    name: 'Sage Mint',
    theme: {
      preset: 'sage',
      accent: '#3b8266',
      accentSoft: '#e4f5ee',
      accentText: '#215742',
      bg: '#f5f8f6',
      surfaceMuted: '#ebf2ee',
      cardStyle: 'soft',
    },
  },
  {
    name: 'Peach Blossom',
    theme: {
      preset: 'peach',
      accent: '#c25d45',
      accentSoft: '#fcece8',
      accentText: '#8e3c28',
      bg: '#fbf7f5',
      surfaceMuted: '#f6ede9',
      cardStyle: 'soft',
    },
  },
  {
    name: 'Lavender Mist',
    theme: {
      preset: 'lavender',
      accent: '#7c52b8',
      accentSoft: '#f2ebfc',
      accentText: '#543287',
      bg: '#f9f7fb',
      surfaceMuted: '#f2edf7',
      cardStyle: 'soft',
    },
  },
  {
    name: 'Sky Breeze',
    theme: {
      preset: 'sky',
      accent: '#2f76a8',
      accentSoft: '#e6f3fc',
      accentText: '#1c527a',
      bg: '#f5f8fb',
      surfaceMuted: '#ebf2f7',
      cardStyle: 'soft',
    },
  },
];

interface AdminFullViewProps {
  activeTab: string;
  appName: string;
  appSubtitle: string;
  currentTheme: ThemeConfig;
  onAppInfoUpdated: (appName: string, appSubtitle: string) => void;
  onThemeUpdated: (theme: ThemeConfig) => void;
  onDemoDataCleared: () => void;
}

export function AdminFullView({
  activeTab,
  appName,
  appSubtitle,
  currentTheme,
  onAppInfoUpdated,
  onThemeUpdated,
  onDemoDataCleared,
}: AdminFullViewProps) {
  const [mgmt, setMgmt] = useState<AdminManagementData | null>(null);
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Recap state
  const [courseFilter, setCourseFilter] = useState('all');
  const [selectedRecap, setSelectedRecap] = useState<SlotDetailAndRecap | null>(null);
  const [recapStatusFilter, setRecapStatusFilter] = useState<'all' | SubmissionStatus>('all');
  const [previewItems, setPreviewItems] = useState<PreviewableSubmission[] | null>(null);
  const [previewIndex, setPreviewIndex] = useState(0);

  // Kelas & Data sub-tab
  const [dataSubTab, setDataSubTab] = useState<'students' | 'lecturers' | 'courses' | 'slots'>('students');

  // Forms: Add / Edit Student
  const [studentForm, setStudentForm] = useState<{ id?: number; nim: string; name: string; pin: string; groupName: string } | null>(null);
  // Forms: Lecturer
  const [lecturerForm, setLecturerForm] = useState<{ id?: number; name: string; pin: string } | null>(null);
  // Forms: Course
  const [courseForm, setCourseForm] = useState<{ id?: number; code: string; name: string; lecturerId: string; pjStudentId: string } | null>(null);
  // Forms: Slot / Pertemuan
  const [slotForm, setSlotForm] = useState<{
    id?: number;
    courseId: string;
    category: 'Tugas' | 'UTS' | 'UAS';
    meetingNumber: string;
    title: string;
    description: string;
    deadline: string;
    allowGroup: boolean;
  } | null>(null);

  // Reset PIN modal
  const [resetTarget, setResetTarget] = useState<{ role: 'mahasiswa' | 'dosen'; id: number; name: string } | null>(null);
  const [resetPinVal, setResetPinVal] = useState('');

  // File Manager rename/move modal
  const [editFile, setEditFile] = useState<{ id: number; filename: string; slotId: string } | null>(null);

  // Announcements & Schedule forms
  const [annTitle, setAnnTitle] = useState('');
  const [annContent, setAnnContent] = useState('');
  const [annPinned, setAnnPinned] = useState(false);

  const [schedDay, setSchedDay] = useState('Senin');
  const [schedStart, setSchedStart] = useState('08:00');
  const [schedEnd, setSchedEnd] = useState('09:40');
  const [schedCourseId, setSchedCourseId] = useState('');
  const [schedRoom, setSchedRoom] = useState('');
  const [schedNote, setSchedNote] = useState('');

  // Theme & App Info Editor state
  const [draftAppName, setDraftAppName] = useState(appName);
  const [draftAppSubtitle, setDraftAppSubtitle] = useState(appSubtitle);
  const [draftTheme, setDraftTheme] = useState<ThemeConfig>(currentTheme);
  const [confirmClearDemo, setConfirmClearDemo] = useState(false);

  async function loadAll() {
    setLoading(true);
    setError(null);
    try {
      const [m, o] = await Promise.all([
        apiRequest<AdminManagementData>('/api/admin/management'),
        apiRequest<AdminOverviewResponse>('/api/admin/overview'),
      ]);
      setMgmt(m);
      setOverview(o);
      if (!schedCourseId && m.courses.length > 0) {
        setSchedCourseId(String(m.courses[0].id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat panel admin.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    setDraftTheme(currentTheme);
  }, [currentTheme]);

  useEffect(() => {
    setDraftAppName(appName);
    setDraftAppSubtitle(appSubtitle);
  }, [appName, appSubtitle]);

  async function handleAction(fn: () => Promise<{ message: string }>) {
    setError(null);
    setFeedback(null);
    try {
      const res = await fn();
      setFeedback(res.message);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operasi gagal.');
    }
  }

  async function openSlotRecap(slotId: number) {
    try {
      const detail = await apiRequest<SlotDetailAndRecap>(`/api/admin/slots/${slotId}/recap`);
      setSelectedRecap(detail);
      setRecapStatusFilter('all');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuka rekap.');
    }
  }

  async function handleUploadCourseRps(courseId: number, file: File | null) {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf') || file.size > 10 * 1024 * 1024) {
      setError('RPS harus berupa file PDF maksimal 10 MB.');
      return;
    }
    const fd = new FormData();
    fd.append('file', file);
    await handleAction(() =>
      apiRequest<{ message: string }>(`/api/admin/courses/${courseId}/rps`, { method: 'POST', body: fd })
    );
  }

  if (loading && !mgmt) {
    return <div className="h-64 rounded-2xl bg-white border border-[var(--bt-border)] animate-pulse" />;
  }

  const hasDemoData = Boolean(
    mgmt?.students.some((s) => s.isDemo === 1) || mgmt?.lecturers.some((l) => l.isDemo === 1)
  );

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--bt-text-muted)]">Panel Admin Lengkap · Kelas MPI 3B</p>
          <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-[var(--bt-text)] mt-1">
            {activeTab === 'recap' && 'Rekap & Ekspor Excel'}
            {activeTab === 'data' && 'Kelola Kelas, Mata Kuliah & Pertemuan'}
            {activeTab === 'groups' && 'Spin Wheel & Kelompok (Sesi 1 & 2)'}
            {activeTab === 'files' && 'Kelola File Tugas Mahasiswa'}
            {activeTab === 'info' && 'Pengumuman & Jadwal Kuliah'}
            {activeTab === 'theme' && 'Nama Aplikasi, Warna Pastel & Data Contoh'}
          </h2>
        </div>

        {activeTab === 'recap' && (
          <button
            type="button"
            onClick={() => {
              const q = courseFilter !== 'all' ? `?courseId=${courseFilter}` : '';
              triggerAuthenticatedDownload(`/api/admin/export-excel${q}`, 'Rekap_Tugas_MPI_3B.xlsx');
            }}
            className="min-h-[48px] px-5 py-3 rounded-xl text-sm font-semibold text-white inline-flex items-center justify-center gap-2 shrink-0"
            style={{ backgroundColor: 'var(--bt-accent)' }}
          >
            <FileSpreadsheet className="w-4 h-4" />
            <span>Unduh Rekap Excel (.xlsx)</span>
          </button>
        )}
      </div>

      {feedback && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-sm font-medium text-emerald-900">
          {feedback}
        </div>
      )}

      {error && (
        <div role="alert" className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-sm font-medium text-rose-800">
          {error}
        </div>
      )}

      {/* ============================================================
          TAB 1: REKAP & EXCEL
      ============================================================ */}
      {activeTab === 'recap' && !selectedRecap && mgmt && overview && (
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-white border border-[var(--bt-border)] flex flex-wrap items-center justify-between gap-3">
            <select
              aria-label="Filter Mata Kuliah"
              value={courseFilter}
              onChange={(e) => setCourseFilter(e.target.value)}
              className="w-full md:w-auto md:min-w-[300px] min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] bg-[var(--bt-surface-muted)] text-sm font-semibold text-[var(--bt-text)]"
            >
              <option value="all">Semua Mata Kuliah ({mgmt.courses.length})</option>
              {mgmt.courses.map((c) => (
                <option key={c.id} value={String(c.id)}>
                  {c.code} — {c.name}
                </option>
              ))}
            </select>
            <span className="text-xs font-mono tabular-nums text-[var(--bt-text-muted)]">
              Total Mahasiswa: {mgmt.students.length} · Total Folder: {overview.slotSummaries.length}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {overview.slotSummaries
              .filter((s) => courseFilter === 'all' || String(s.courseId) === courseFilter)
              .map((slot) => (
                <div
                  key={slot.id}
                  className="p-5 rounded-2xl bg-white border border-[var(--bt-border)] flex flex-col justify-between gap-4"
                >
                  <div>
                    <p className="text-xs font-medium text-[var(--bt-text-muted)]">
                      {slot.courseCode} · {slot.category}
                      {slot.meetingNumber ? ` · Pertemuan ${slot.meetingNumber}` : ''}
                    </p>
                    <h3 className="text-base font-bold text-[var(--bt-text)] mt-1">{slot.title}</h3>
                    <p className="text-xs font-mono tabular-nums text-[var(--bt-text-muted)] mt-1">
                      Batas: {formatIndonesianDateTime(slot.deadline)}
                    </p>
                    <div className="mt-3 flex items-center gap-4 text-xs font-mono tabular-nums font-semibold">
                      <span className="text-emerald-700">Sudah: {slot.counts.sudah}</span>
                      <span className="text-amber-700">Terlambat: {slot.counts.terlambat}</span>
                      <span className="text-rose-700">Belum: {slot.counts.belum}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-2 border-t border-[var(--bt-border)]">
                    <button
                      type="button"
                      onClick={() => openSlotRecap(slot.id)}
                      className="flex-1 min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold text-white"
                      style={{ backgroundColor: 'var(--bt-accent)' }}
                    >
                      Lihat Rekap Detail
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        triggerAuthenticatedDownload(
                          `/api/admin/export-excel?slotId=${slot.id}`,
                          `Rekap_${slot.courseCode}_${slot.category}${slot.meetingNumber || ''}.xlsx`
                        )
                      }
                      className="min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] text-xs font-semibold text-[var(--bt-text)] hover:bg-[var(--bt-surface-muted)] inline-flex items-center gap-1.5"
                    >
                      <Download className="w-4 h-4" />
                      <span>Excel</span>
                    </button>
                  </div>
                </div>
              ))}
          </div>
        </div>
      )}

      {activeTab === 'recap' && selectedRecap && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setSelectedRecap(null)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-white border border-[var(--bt-border)] text-sm font-semibold text-[var(--bt-text)] inline-flex items-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Kembali ke Daftar Rekap</span>
            </button>

            <button
              type="button"
              onClick={() =>
                triggerAuthenticatedDownload(
                  `/api/admin/export-excel?slotId=${selectedRecap.slot.id}`,
                  `Rekap_${selectedRecap.slot.courseCode}.xlsx`
                )
              }
              className="min-h-[44px] px-4 py-2 rounded-xl border border-[var(--bt-border)] bg-white text-sm font-semibold text-[var(--bt-text)] inline-flex items-center gap-2"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Unduh Excel Folder Ini</span>
            </button>
          </div>

          <div className="p-5 rounded-2xl bg-white border border-[var(--bt-border)] space-y-4">
            <div>
              <p className="text-xs text-[var(--bt-text-muted)]">
                {selectedRecap.slot.courseCode} · {selectedRecap.slot.courseName}
              </p>
              <h3 className="text-lg font-bold text-[var(--bt-text)]">{selectedRecap.slot.title}</h3>
            </div>

            <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bt-surface-muted)] max-w-md overflow-x-auto">
              {(
                [
                  { key: 'all', label: `Semua (${selectedRecap.counts.total})` },
                  { key: 'sudah', label: `Sudah (${selectedRecap.counts.sudah})` },
                  { key: 'terlambat', label: `Terlambat (${selectedRecap.counts.terlambat})` },
                  { key: 'belum', label: `Belum (${selectedRecap.counts.belum})` },
                ] as const
              ).map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => setRecapStatusFilter(f.key)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                    recapStatusFilter === f.key ? 'bg-white text-[var(--bt-text)] shadow-sm' : 'text-[var(--bt-text-muted)]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="divide-y divide-[var(--bt-border)]">
              {selectedRecap.recapRows
                .filter((r) => recapStatusFilter === 'all' || r.status === recapStatusFilter)
                .map((row) => (
                  <div key={row.studentId} className="py-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[var(--bt-text)] truncate">{row.name}</p>
                      <p className="text-xs font-mono tabular-nums text-[var(--bt-text-muted)]">
                        {row.nim} · {formatIndonesianDateTime(row.uploadedAt)}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <StatusLabel status={row.status} compact />
                      {row.submissionId && (
                        <button
                          type="button"
                          onClick={() => {
                            const items: PreviewableSubmission[] = selectedRecap.submittedFiles.map((item) => ({
                              submissionId: item.submissionId,
                              title: item.studentName,
                              subtitle: `${item.studentNim} · ${selectedRecap.slot.courseCode}`,
                              originalFilename: item.originalFilename,
                              fileSize: item.fileSize,
                              uploadedAt: item.uploadedAt,
                              status: item.status,
                            }));
                            const idx = items.findIndex((f) => f.submissionId === row.submissionId);
                            setPreviewItems(items);
                            setPreviewIndex(idx >= 0 ? idx : 0);
                          }}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5"
                          style={{ backgroundColor: 'var(--bt-accent)' }}
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>PDF</span>
                        </button>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* ============================================================
          TAB 2: KELOLA DATA (Mahasiswa, Dosen, Matkul/RPS, Pertemuan)
      ============================================================ */}
      {activeTab === 'data' && mgmt && (
        <div className="space-y-5">
          <div className="flex items-center gap-1.5 p-1.5 rounded-2xl bg-[var(--bt-surface-muted)] overflow-x-auto">
            {(
              [
                { key: 'students', label: `Mahasiswa (${mgmt.students.length})` },
                { key: 'lecturers', label: `Dosen (${mgmt.lecturers.length})` },
                { key: 'courses', label: `Mata Kuliah & RPS (${mgmt.courses.length})` },
                { key: 'slots', label: `Pertemuan & Deadline (${mgmt.slots.length})` },
              ] as const
            ).map((sub) => (
              <button
                key={sub.key}
                type="button"
                onClick={() => setDataSubTab(sub.key)}
                className={`min-h-[44px] px-4 py-2 rounded-xl text-xs md:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  dataSubTab === sub.key ? 'bg-white text-[var(--bt-text)] shadow-sm' : 'text-[var(--bt-text-muted)]'
                }`}
              >
                {sub.label}
              </button>
            ))}
          </div>

          {/* Sub-tab: Mahasiswa */}
          {dataSubTab === 'students' && (
            <div className="p-5 rounded-2xl bg-white border border-[var(--bt-border)] space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-base font-bold text-[var(--bt-text)]">Daftar Mahasiswa MPI 3B</h3>
                <button
                  type="button"
                  onClick={() => setStudentForm({ nim: '', name: '', pin: '123456', groupName: '' })}
                  className="min-h-[44px] px-4 py-2 rounded-xl text-xs md:text-sm font-semibold text-white inline-flex items-center gap-1.5"
                  style={{ backgroundColor: 'var(--bt-accent)' }}
                >
                  <Plus className="w-4 h-4" />
                  <span>Tambah Mahasiswa</span>
                </button>
              </div>

              <div className="divide-y divide-[var(--bt-border)]">
                {mgmt.students.map((st) => (
                  <div key={st.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-bold text-[var(--bt-text)]">{st.name}</p>
                      <p className="text-xs font-mono tabular-nums text-[var(--bt-text-muted)]">
                        {st.nim} · {st.groupName || 'Tanpa kelompok'} · {st.mustChangePin ? 'PIN awal' : 'PIN aktif'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setStudentForm({ id: st.id, nim: st.nim, name: st.name, pin: '', groupName: st.groupName || '' })
                        }
                        className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[var(--bt-border)] text-xs font-semibold text-[var(--bt-text)] inline-flex items-center gap-1"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Ubah</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setResetTarget({ role: 'mahasiswa', id: st.id, name: st.name });
                          setResetPinVal('');
                        }}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[var(--bt-border)] text-xs font-semibold text-[var(--bt-text)] inline-flex items-center gap-1"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>Reset PIN</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleAction(() => apiRequest(`/api/admin/students/${st.id}`, { method: 'DELETE' }))
                        }
                        className="min-h-[40px] px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700 inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Sub-tab: Dosen */}
          {dataSubTab === 'lecturers' && (
            <div className="p-5 rounded-2xl bg-white border border-[var(--bt-border)] space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-base font-bold text-[var(--bt-text)]">Daftar Dosen Pengampu</h3>
                <button
                  type="button"
                  onClick={() => setLecturerForm({ name: '', pin: '123456' })}
                  className="min-h-[44px] px-4 py-2 rounded-xl text-xs md:text-sm font-semibold text-white inline-flex items-center gap-1.5"
                  style={{ backgroundColor: 'var(--bt-accent)' }}
                >
                  <Plus className="w-4 h-4" />
                  <span>Tambah Dosen</span>
                </button>
              </div>

              <div className="divide-y divide-[var(--bt-border)]">
                {mgmt.lecturers.map((lec) => (
                  <div key={lec.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-bold text-[var(--bt-text)]">{lec.name}</p>
                      <p className="text-xs text-[var(--bt-text-muted)]">
                        {lec.mustChangePin ? 'PIN awal (belum diganti)' : 'PIN aktif'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setLecturerForm({ id: lec.id, name: lec.name, pin: '' })}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[var(--bt-border)] text-xs font-semibold text-[var(--bt-text)] inline-flex items-center gap-1"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Ubah</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setResetTarget({ role: 'dosen', id: lec.id, name: lec.name });
                          setResetPinVal('');
                        }}
                        className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[var(--bt-border)] text-xs font-semibold text-[var(--bt-text)] inline-flex items-center gap-1"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>Reset PIN</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleAction(() => apiRequest(`/api/admin/lecturers/${lec.id}`, { method: 'DELETE' }))
                        }
                        className="min-h-[40px] px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700 inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Sub-tab: Mata Kuliah & RPS */}
          {dataSubTab === 'courses' && (
            <div className="p-5 rounded-2xl bg-white border border-[var(--bt-border)] space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-base font-bold text-[var(--bt-text)]">Mata Kuliah, PJ Matkul & RPS</h3>
                <button
                  type="button"
                  onClick={() =>
                    setCourseForm({
                      code: '',
                      name: '',
                      lecturerId: String(mgmt.lecturers[0]?.id ?? ''),
                      pjStudentId: '',
                    })
                  }
                  className="min-h-[44px] px-4 py-2 rounded-xl text-xs md:text-sm font-semibold text-white inline-flex items-center gap-1.5"
                  style={{ backgroundColor: 'var(--bt-accent)' }}
                >
                  <Plus className="w-4 h-4" />
                  <span>Tambah Mata Kuliah</span>
                </button>
              </div>

              <div className="divide-y divide-[var(--bt-border)]">
                {mgmt.courses.map((c) => (
                  <div key={c.id} className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-bold text-[var(--bt-text)]">
                        {c.code} — {c.name}
                      </p>
                      <p className="text-xs text-[var(--bt-text-muted)] mt-0.5">
                        Dosen: {c.lecturerName} · PJ: {c.pjStudentName || 'Belum ditentukan'} · RPS:{' '}
                        {c.hasRps ? c.rpsOriginalName : 'Belum ada'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {c.hasRps && (
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewItems([
                              {
                                submissionId: c.id,
                                customUrl: `/api/courses/${c.id}/rps/file`,
                                customDownloadUrl: `/api/courses/${c.id}/rps/file?download=1`,
                                title: `RPS — ${c.code}`,
                                subtitle: c.name,
                                originalFilename: c.rpsOriginalName || 'RPS.pdf',
                              },
                            ]);
                            setPreviewIndex(0);
                          }}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[var(--bt-border)] text-xs font-semibold text-[var(--bt-text)] inline-flex items-center gap-1"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>Lihat RPS</span>
                        </button>
                      )}
                      <label className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[var(--bt-border)] bg-[var(--bt-surface-muted)] text-xs font-semibold text-[var(--bt-text)] inline-flex items-center gap-1 cursor-pointer">
                        <FileUp className="w-3.5 h-3.5" />
                        <span>{c.hasRps ? 'Ganti RPS' : 'Upload RPS'}</span>
                        <input
                          type="file"
                          accept="application/pdf,.pdf"
                          onChange={(e) => {
                            handleUploadCourseRps(c.id, e.target.files?.[0] ?? null);
                            e.target.value = '';
                          }}
                          className="sr-only"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setCourseForm({
                            id: c.id,
                            code: c.code,
                            name: c.name,
                            lecturerId: String(c.lecturerId),
                            pjStudentId: c.pjStudentId ? String(c.pjStudentId) : '',
                          })
                        }
                        className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[var(--bt-border)] text-xs font-semibold text-[var(--bt-text)] inline-flex items-center gap-1"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Ubah</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleAction(() => apiRequest(`/api/admin/courses/${c.id}`, { method: 'DELETE' }))
                        }
                        className="min-h-[40px] px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700 inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Sub-tab: Pertemuan & Deadline */}
          {dataSubTab === 'slots' && (
            <div className="p-5 rounded-2xl bg-white border border-[var(--bt-border)] space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-base font-bold text-[var(--bt-text)]">Pertemuan Tugas, UTS, UAS & Deadline</h3>
                <button
                  type="button"
                  onClick={() =>
                    setSlotForm({
                      courseId: String(mgmt.courses[0]?.id ?? ''),
                      category: 'Tugas',
                      meetingNumber: '5',
                      title: '',
                      description: '',
                      deadline: toLocalDateTimeInputValue(new Date(Date.now() + 7 * 86400000).toISOString()),
                      allowGroup: true,
                    })
                  }
                  className="min-h-[44px] px-4 py-2 rounded-xl text-xs md:text-sm font-semibold text-white inline-flex items-center gap-1.5"
                  style={{ backgroundColor: 'var(--bt-accent)' }}
                >
                  <Plus className="w-4 h-4" />
                  <span>Tambah Pertemuan / Folder</span>
                </button>
              </div>

              <div className="divide-y divide-[var(--bt-border)]">
                {mgmt.slots.map((sl) => (
                  <div key={sl.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium text-[var(--bt-text-muted)]">
                        {sl.courseCode} · {sl.category}
                        {sl.meetingNumber ? ` · Pertemuan ${sl.meetingNumber}` : ''}
                      </p>
                      <p className="text-sm font-bold text-[var(--bt-text)]">{sl.title}</p>
                      <p className="text-xs font-mono tabular-nums text-[var(--bt-text-muted)] mt-0.5">
                        Deadline: {formatIndonesianDateTime(sl.deadline)} · {sl.allowGroup ? 'Bisa Kelompok' : 'Individu saja'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setSlotForm({
                            id: sl.id,
                            courseId: String(sl.courseId),
                            category: sl.category,
                            meetingNumber: sl.meetingNumber ? String(sl.meetingNumber) : '',
                            title: sl.title,
                            description: sl.description,
                            deadline: toLocalDateTimeInputValue(sl.deadline),
                            allowGroup: Boolean(sl.allowGroup),
                          })
                        }
                        className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[var(--bt-border)] text-xs font-semibold text-[var(--bt-text)] inline-flex items-center gap-1"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Ubah</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleAction(() => apiRequest(`/api/admin/slots/${sl.id}`, { method: 'DELETE' }))
                        }
                        className="min-h-[40px] px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700 inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ============================================================
          TAB: KELOMPOK & SPIN WHEEL ADMIN (Sesi 1 & 2)
      ============================================================ */}
      {activeTab === 'groups' && <SpinWheelView onGroupsUpdated={() => loadAll()} />}

      {/* ============================================================
          TAB 3: KELOLA FILE TUGAS (Rename, Move, Delete, Preview)
      ============================================================ */}
      {activeTab === 'files' && mgmt && (
        <div className="p-5 rounded-2xl bg-white border border-[var(--bt-border)] space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-[var(--bt-text)]">Semua Berkas PDF Terkumpul ({mgmt.files.length})</h3>
          </div>

          {mgmt.files.length === 0 ? (
            <p className="text-sm text-[var(--bt-text-muted)] py-8 text-center">Belum ada file tugas yang diunggah.</p>
          ) : (
            <div className="divide-y divide-[var(--bt-border)]">
              {mgmt.files.map((f) => (
                <div key={f.id} className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[var(--bt-text)] truncate">{f.originalFilename}</p>
                    <p className="text-xs text-[var(--bt-text-muted)] mt-0.5">
                      {f.studentName} (<span className="font-mono">{f.studentNim}</span>) · {f.courseCode} · {f.category}
                      {f.meetingNumber ? ` P${f.meetingNumber}` : ''} ·{' '}
                      <span className="font-mono tabular-nums">{formatFileSize(f.fileSize)}</span> ·{' '}
                      <span className="font-mono tabular-nums">{formatIndonesianDateTime(f.uploadedAt)}</span>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setPreviewItems([
                          {
                            submissionId: f.id,
                            title: f.originalFilename,
                            subtitle: `${f.studentName} · ${f.courseCode}`,
                            originalFilename: f.originalFilename,
                            fileSize: f.fileSize,
                            uploadedAt: f.uploadedAt,
                          },
                        ]);
                        setPreviewIndex(0);
                      }}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[var(--bt-border)] text-xs font-semibold text-[var(--bt-text)] inline-flex items-center gap-1"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Lihat</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setEditFile({ id: f.id, filename: f.originalFilename, slotId: String(f.slotId) })
                      }
                      className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[var(--bt-border)] text-xs font-semibold text-[var(--bt-text)] inline-flex items-center gap-1"
                    >
                      <FolderInput className="w-3.5 h-3.5" />
                      <span>Ubah Nama / Pindah</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleAction(() => apiRequest(`/api/admin/files/${f.id}`, { method: 'DELETE' }))
                      }
                      className="min-h-[40px] px-3 py-1.5 rounded-xl border border-rose-200 bg-rose-50 text-xs font-semibold text-rose-700 inline-flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ============================================================
          TAB 4: PENGUMUMAN & JADWAL KULIAH
      ============================================================ */}
      {activeTab === 'info' && mgmt && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Pengumuman */}
          <section className="p-5 rounded-2xl bg-white border border-[var(--bt-border)] space-y-4">
            <h3 className="text-base font-bold text-[var(--bt-text)] flex items-center gap-2">
              <Megaphone className="w-4 h-4" style={{ color: 'var(--bt-accent)' }} />
              <span>Kelola Pengumuman</span>
            </h3>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAction(async () => {
                  const res = await apiRequest<{ message: string }>('/api/admin/announcements', {
                    method: 'POST',
                    body: JSON.stringify({ title: annTitle, content: annContent, isPinned: annPinned }),
                  });
                  setAnnTitle('');
                  setAnnContent('');
                  setAnnPinned(false);
                  return res;
                });
              }}
              className="space-y-3 pb-4 border-b border-[var(--bt-border)]"
            >
              <input
                type="text"
                required
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                placeholder="Judul pengumuman"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] text-sm"
              />
              <textarea
                required
                rows={3}
                value={annContent}
                onChange={(e) => setAnnContent(e.target.value)}
                placeholder="Isi pengumuman untuk mahasiswa MPI 3B..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--bt-border)] text-sm"
              />
              <div className="flex items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--bt-text)] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={annPinned}
                    onChange={(e) => setAnnPinned(e.target.checked)}
                    className="w-4 h-4 rounded"
                  />
                  <span>Sematkan di atas</span>
                </label>
                <button
                  type="submit"
                  className="min-h-[44px] px-5 py-2 rounded-xl text-sm font-semibold text-white"
                  style={{ backgroundColor: 'var(--bt-accent)' }}
                >
                  Terbitkan
                </button>
              </div>
            </form>

            <div className="divide-y divide-[var(--bt-border)]">
              {mgmt.announcements.map((a) => (
                <div key={a.id} className="py-3 flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-[var(--bt-text)]">{a.title}</p>
                    <p className="text-xs text-[var(--bt-text-muted)] mt-0.5">{a.content}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleAction(() => apiRequest(`/api/admin/announcements/${a.id}`, { method: 'DELETE' }))
                    }
                    className="min-w-[38px] min-h-[38px] rounded-xl text-rose-700 hover:bg-rose-50 flex items-center justify-center shrink-0"
                    aria-label="Hapus pengumuman"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* Jadwal Kuliah */}
          <section className="p-5 rounded-2xl bg-white border border-[var(--bt-border)] space-y-4">
            <h3 className="text-base font-bold text-[var(--bt-text)] flex items-center gap-2">
              <Calendar className="w-4 h-4" style={{ color: 'var(--bt-accent)' }} />
              <span>Kelola Jadwal Kuliah</span>
            </h3>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAction(async () => {
                  const res = await apiRequest<{ message: string }>('/api/admin/schedules', {
                    method: 'POST',
                    body: JSON.stringify({
                      dayOfWeek: schedDay,
                      startTime: schedStart,
                      endTime: schedEnd,
                      courseId: Number(schedCourseId),
                      room: schedRoom,
                      note: schedNote,
                    }),
                  });
                  setSchedRoom('');
                  setSchedNote('');
                  return res;
                });
              }}
              className="space-y-3 pb-4 border-b border-[var(--bt-border)]"
            >
              <div className="grid grid-cols-3 gap-2">
                <select
                  value={schedDay}
                  onChange={(e) => setSchedDay(e.target.value)}
                  className="min-h-[44px] px-3 py-2 rounded-xl border border-[var(--bt-border)] text-sm"
                >
                  {['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'].map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
                <input
                  type="time"
                  required
                  value={schedStart}
                  onChange={(e) => setSchedStart(e.target.value)}
                  className="min-h-[44px] px-3 py-2 rounded-xl border border-[var(--bt-border)] text-sm font-mono"
                />
                <input
                  type="time"
                  required
                  value={schedEnd}
                  onChange={(e) => setSchedEnd(e.target.value)}
                  className="min-h-[44px] px-3 py-2 rounded-xl border border-[var(--bt-border)] text-sm font-mono"
                />
              </div>

              <select
                required
                value={schedCourseId}
                onChange={(e) => setSchedCourseId(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[var(--bt-border)] text-sm"
              >
                {mgmt.courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </select>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  value={schedRoom}
                  onChange={(e) => setSchedRoom(e.target.value)}
                  placeholder="Ruang kuliah"
                  className="min-h-[44px] px-3 py-2 rounded-xl border border-[var(--bt-border)] text-sm"
                />
                <input
                  type="text"
                  value={schedNote}
                  onChange={(e) => setSchedNote(e.target.value)}
                  placeholder="Catatan singkat"
                  className="min-h-[44px] px-3 py-2 rounded-xl border border-[var(--bt-border)] text-sm"
                />
              </div>

              <button
                type="submit"
                className="w-full min-h-[44px] px-5 py-2 rounded-xl text-sm font-semibold text-white"
                style={{ backgroundColor: 'var(--bt-accent)' }}
              >
                Tambah ke Jadwal
              </button>
            </form>

            <div className="divide-y divide-[var(--bt-border)]">
              {mgmt.schedules.map((sc) => (
                <div key={sc.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-[var(--bt-text)]">
                      {sc.dayOfWeek} · <span className="font-mono">{sc.startTime}–{sc.endTime}</span>
                    </p>
                    <p className="text-xs text-[var(--bt-text-muted)]">
                      {sc.courseCode} — {sc.courseName} · {sc.room || '—'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleAction(() => apiRequest(`/api/admin/schedules/${sc.id}`, { method: 'DELETE' }))
                    }
                    className="min-w-[38px] min-h-[38px] rounded-xl text-rose-700 hover:bg-rose-50 flex items-center justify-center shrink-0"
                    aria-label="Hapus jadwal"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* ============================================================
          TAB 5: TAMPILAN & WARNA PASTEL + HAPUS DATA CONTOH
      ============================================================ */}
      {activeTab === 'theme' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-6">
            {/* Edit Nama Web Aplikasi Khusus Admin */}
            <section className="p-6 rounded-2xl bg-white border border-[var(--bt-border)] space-y-4">
              <div className="flex items-center gap-2.5">
                <Edit3 className="w-5 h-5" style={{ color: 'var(--bt-accent)' }} />
                <h3 className="text-lg font-bold text-[var(--bt-text)]">Edit Nama Web Aplikasi</h3>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleAction(async () => {
                    const res = await apiRequest<{ message: string; appName: string; appSubtitle: string }>(
                      '/api/admin/app-info',
                      {
                        method: 'PUT',
                        body: JSON.stringify({
                          appName: draftAppName,
                          appSubtitle: draftAppSubtitle,
                        }),
                      }
                    );
                    onAppInfoUpdated(res.appName, res.appSubtitle);
                    return res;
                  });
                }}
                className="space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="admin-app-name" className="block text-xs font-semibold text-[var(--bt-text-muted)] mb-1">
                      Nama Web Aplikasi
                    </label>
                    <input
                      id="admin-app-name"
                      type="text"
                      required
                      minLength={2}
                      maxLength={40}
                      value={draftAppName}
                      onChange={(e) => setDraftAppName(e.target.value)}
                      placeholder="Contoh: Be-Task"
                      className="w-full min-h-[46px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] text-sm font-semibold"
                    />
                  </div>
                  <div>
                    <label htmlFor="admin-app-subtitle" className="block text-xs font-semibold text-[var(--bt-text-muted)] mb-1">
                      Subjudul / Identitas Kelas
                    </label>
                    <input
                      id="admin-app-subtitle"
                      type="text"
                      maxLength={80}
                      value={draftAppSubtitle}
                      onChange={(e) => setDraftAppSubtitle(e.target.value)}
                      placeholder="Contoh: Manajemen Pendidikan Islam · Kelas 3B"
                      className="w-full min-h-[46px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] text-sm"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  className="min-h-[46px] px-5 py-2.5 rounded-xl text-sm font-semibold text-white"
                  style={{ backgroundColor: 'var(--bt-accent)' }}
                >
                  Simpan Nama Web Aplikasi
                </button>
                <p className="text-xs text-[var(--bt-text-muted)] leading-relaxed">
                  Pengaturan ini mengubah nama dan subjudul aplikasi di header, halaman masuk, dan judul tab browser. Untuk mengganti alamat tautan (domain seperti <span className="font-mono">https://be-task...</span>), lakukan publikasi aplikasi lalu hubungkan custom domain pada layanan hosting Cloud Run.
                </p>
              </form>
            </section>

            <section className="p-6 rounded-2xl bg-white border border-[var(--bt-border)] space-y-5">
              <div className="flex items-center gap-2.5">
                <Palette className="w-5 h-5" style={{ color: 'var(--bt-accent)' }} />
                <h3 className="text-lg font-bold text-[var(--bt-text)]">Pilih Palet Warna Pastel & Tampilan</h3>
              </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {PASTEL_PRESETS.map((p) => {
                const selected = draftTheme.preset === p.theme.preset;
                return (
                  <button
                    key={p.theme.preset}
                    type="button"
                    onClick={() => setDraftTheme(p.theme)}
                    className={`p-4 rounded-2xl border text-left transition-all flex items-center gap-3 ${
                      selected
                        ? 'border-[var(--bt-accent)] bg-[var(--bt-accent-soft)]'
                        : 'border-[var(--bt-border)] bg-white hover:bg-[var(--bt-surface-muted)]'
                    }`}
                  >
                    <span
                      className="w-9 h-9 rounded-xl shrink-0 border border-white/60"
                      style={{ backgroundColor: p.theme.accent }}
                    />
                    <div>
                      <p className="text-sm font-bold text-[var(--bt-text)]">{p.name}</p>
                      <p className="text-xs font-mono text-[var(--bt-text-muted)]">{p.theme.accent}</p>
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-[var(--bt-border)]">
              <div>
                <label className="block text-xs font-semibold text-[var(--bt-text-muted)] mb-1">Warna Aksen Utama</label>
                <input
                  type="color"
                  value={draftTheme.accent}
                  onChange={(e) => setDraftTheme((t) => ({ ...t, preset: 'custom', accent: e.target.value }))}
                  className="w-full h-11 rounded-xl border border-[var(--bt-border)] p-1 cursor-pointer"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--bt-text-muted)] mb-1">Warna Latar Pastel</label>
                <input
                  type="color"
                  value={draftTheme.bg}
                  onChange={(e) => setDraftTheme((t) => ({ ...t, preset: 'custom', bg: e.target.value }))}
                  className="w-full h-11 rounded-xl border border-[var(--bt-border)] p-1 cursor-pointer"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[var(--bt-text-muted)] mb-1">Gaya Sudut Kartu</label>
                <select
                  value={draftTheme.cardStyle}
                  onChange={(e) => setDraftTheme((t) => ({ ...t, cardStyle: e.target.value }))}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[var(--bt-border)] text-sm font-semibold"
                >
                  <option value="soft">Lembut (Pastel Bulat)</option>
                  <option value="crisp">Tegas (Minimalis)</option>
                </select>
              </div>
            </div>

            <button
              type="button"
              onClick={() =>
                handleAction(async () => {
                  const res = await apiRequest<{ message: string; theme: ThemeConfig }>('/api/admin/theme', {
                    method: 'PUT',
                    body: JSON.stringify(draftTheme),
                  });
                  onThemeUpdated(res.theme);
                  return res;
                })
              }
              className="min-h-[48px] px-6 py-3 rounded-xl text-sm font-semibold text-white"
              style={{ backgroundColor: 'var(--bt-accent)' }}
            >
              Terapkan Tampilan ke Semua Pengguna
            </button>
          </section>
          </div>

          <section className="lg:col-span-4 p-6 rounded-2xl bg-white border border-[var(--bt-border)] space-y-4">
            <h3 className="text-lg font-bold text-[var(--bt-text)]">Data Contoh Uji Coba</h3>
            <p className="text-sm text-[var(--bt-text-muted)] leading-relaxed">
              {hasDemoData
                ? 'Saat ini terdapat data contoh mahasiswa, dosen, dan tugas uji coba. Hapus jika kelas MPI 3B sudah siap memakai data asli.'
                : 'Data contoh uji coba sudah dibersihkan.'}
            </p>
            {hasDemoData && (
              <button
                type="button"
                onClick={() => setConfirmClearDemo(true)}
                className="w-full min-h-[48px] px-4 py-3 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-sm font-semibold text-rose-800 inline-flex items-center justify-center gap-2"
              >
                <Trash2 className="w-4 h-4" />
                <span>Hapus Semua Data Contoh</span>
              </button>
            )}
          </section>
        </div>
      )}

      {/* ============================================================
          MODALS (Student, Lecturer, Course, Slot, Reset PIN, File Rename/Move, Demo Confirm)
      ============================================================ */}
      {studentForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAction(async () => {
                const res = studentForm.id
                  ? await apiRequest<{ message: string }>(`/api/admin/students/${studentForm.id}`, {
                      method: 'PUT',
                      body: JSON.stringify(studentForm),
                    })
                  : await apiRequest<{ message: string }>('/api/admin/students', {
                      method: 'POST',
                      body: JSON.stringify(studentForm),
                    });
                setStudentForm(null);
                return res;
              });
            }}
            className="w-full max-w-md p-6 rounded-3xl bg-white border border-[var(--bt-border)] space-y-4"
          >
            <h3 className="text-lg font-bold text-[var(--bt-text)]">
              {studentForm.id ? 'Ubah Data Mahasiswa' : 'Tambah Mahasiswa Baru'}
            </h3>
            <input
              type="text"
              required
              value={studentForm.nim}
              onChange={(e) => setStudentForm({ ...studentForm, nim: e.target.value })}
              placeholder="NIM"
              className="w-full min-h-[46px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] font-mono text-sm"
            />
            <input
              type="text"
              required
              value={studentForm.name}
              onChange={(e) => setStudentForm({ ...studentForm, name: e.target.value })}
              placeholder="Nama Lengkap"
              className="w-full min-h-[46px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] text-sm"
            />
            <input
              type="text"
              value={studentForm.groupName}
              onChange={(e) => setStudentForm({ ...studentForm, groupName: e.target.value })}
              placeholder="Kelompok (opsional, misal Kelompok 1)"
              className="w-full min-h-[46px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] text-sm"
            />
            {!studentForm.id && (
              <input
                type="text"
                required
                minLength={6}
                value={studentForm.pin}
                onChange={(e) => setStudentForm({ ...studentForm, pin: e.target.value })}
                placeholder="PIN Awal (min. 6 karakter)"
                className="w-full min-h-[46px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] font-mono text-sm"
              />
            )}
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setStudentForm(null)}
                className="min-h-[46px] px-4 py-2 rounded-xl border border-[var(--bt-border)] text-sm font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                className="flex-1 min-h-[46px] px-4 py-2 rounded-xl text-sm font-semibold text-white"
                style={{ backgroundColor: 'var(--bt-accent)' }}
              >
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}

      {lecturerForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAction(async () => {
                const res = lecturerForm.id
                  ? await apiRequest<{ message: string }>(`/api/admin/lecturers/${lecturerForm.id}`, {
                      method: 'PUT',
                      body: JSON.stringify(lecturerForm),
                    })
                  : await apiRequest<{ message: string }>('/api/admin/lecturers', {
                      method: 'POST',
                      body: JSON.stringify(lecturerForm),
                    });
                setLecturerForm(null);
                return res;
              });
            }}
            className="w-full max-w-md p-6 rounded-3xl bg-white border border-[var(--bt-border)] space-y-4"
          >
            <h3 className="text-lg font-bold text-[var(--bt-text)]">
              {lecturerForm.id ? 'Ubah Nama Dosen' : 'Tambah Dosen Baru'}
            </h3>
            <input
              type="text"
              required
              value={lecturerForm.name}
              onChange={(e) => setLecturerForm({ ...lecturerForm, name: e.target.value })}
              placeholder="Nama & Gelar Dosen"
              className="w-full min-h-[46px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] text-sm"
            />
            {!lecturerForm.id && (
              <input
                type="text"
                required
                minLength={6}
                value={lecturerForm.pin}
                onChange={(e) => setLecturerForm({ ...lecturerForm, pin: e.target.value })}
                placeholder="PIN Awal (min. 6 karakter)"
                className="w-full min-h-[46px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] font-mono text-sm"
              />
            )}
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setLecturerForm(null)}
                className="min-h-[46px] px-4 py-2 rounded-xl border border-[var(--bt-border)] text-sm font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                className="flex-1 min-h-[46px] px-4 py-2 rounded-xl text-sm font-semibold text-white"
                style={{ backgroundColor: 'var(--bt-accent)' }}
              >
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}

      {courseForm && mgmt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAction(async () => {
                const payload = {
                  code: courseForm.code,
                  name: courseForm.name,
                  lecturerId: Number(courseForm.lecturerId),
                  pjStudentId: courseForm.pjStudentId ? Number(courseForm.pjStudentId) : null,
                };
                const res = courseForm.id
                  ? await apiRequest<{ message: string }>(`/api/admin/courses/${courseForm.id}`, {
                      method: 'PUT',
                      body: JSON.stringify(payload),
                    })
                  : await apiRequest<{ message: string }>('/api/admin/courses', {
                      method: 'POST',
                      body: JSON.stringify(payload),
                    });
                setCourseForm(null);
                return res;
              });
            }}
            className="w-full max-w-md p-6 rounded-3xl bg-white border border-[var(--bt-border)] space-y-4"
          >
            <h3 className="text-lg font-bold text-[var(--bt-text)]">
              {courseForm.id ? 'Ubah Mata Kuliah' : 'Tambah Mata Kuliah Baru'}
            </h3>
            <input
              type="text"
              required
              value={courseForm.code}
              onChange={(e) => setCourseForm({ ...courseForm, code: e.target.value })}
              placeholder="Kode MK (misal MPI305)"
              className="w-full min-h-[46px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] font-mono text-sm"
            />
            <input
              type="text"
              required
              value={courseForm.name}
              onChange={(e) => setCourseForm({ ...courseForm, name: e.target.value })}
              placeholder="Nama Mata Kuliah"
              className="w-full min-h-[46px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] text-sm"
            />
            <select
              required
              value={courseForm.lecturerId}
              onChange={(e) => setCourseForm({ ...courseForm, lecturerId: e.target.value })}
              className="w-full min-h-[46px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] text-sm"
            >
              {mgmt.lecturers.map((l) => (
                <option key={l.id} value={l.id}>
                  Dosen: {l.name}
                </option>
              ))}
            </select>
            <select
              value={courseForm.pjStudentId}
              onChange={(e) => setCourseForm({ ...courseForm, pjStudentId: e.target.value })}
              className="w-full min-h-[46px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] text-sm"
            >
              <option value="">-- Pilih PJ Mata Kuliah (opsional) --</option>
              {mgmt.students.map((s) => (
                <option key={s.id} value={s.id}>
                  PJ: {s.name} ({s.nim})
                </option>
              ))}
            </select>
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setCourseForm(null)}
                className="min-h-[46px] px-4 py-2 rounded-xl border border-[var(--bt-border)] text-sm font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                className="flex-1 min-h-[46px] px-4 py-2 rounded-xl text-sm font-semibold text-white"
                style={{ backgroundColor: 'var(--bt-accent)' }}
              >
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}

      {slotForm && mgmt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAction(async () => {
                const payload = {
                  courseId: Number(slotForm.courseId),
                  category: slotForm.category,
                  meetingNumber: slotForm.category === 'Tugas' ? Number(slotForm.meetingNumber) : null,
                  title: slotForm.title,
                  description: slotForm.description,
                  deadline: new Date(slotForm.deadline).toISOString(),
                  allowGroup: slotForm.allowGroup,
                };
                const res = slotForm.id
                  ? await apiRequest<{ message: string }>(`/api/admin/slots/${slotForm.id}`, {
                      method: 'PUT',
                      body: JSON.stringify(payload),
                    })
                  : await apiRequest<{ message: string }>('/api/admin/slots', {
                      method: 'POST',
                      body: JSON.stringify(payload),
                    });
                setSlotForm(null);
                return res;
              });
            }}
            className="w-full max-w-md p-6 rounded-3xl bg-white border border-[var(--bt-border)] space-y-4"
          >
            <h3 className="text-lg font-bold text-[var(--bt-text)]">
              {slotForm.id ? 'Ubah Folder / Deadline' : 'Tambah Pertemuan / Folder'}
            </h3>
            {!slotForm.id && (
              <>
                <select
                  required
                  value={slotForm.courseId}
                  onChange={(e) => setSlotForm({ ...slotForm, courseId: e.target.value })}
                  className="w-full min-h-[46px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] text-sm"
                >
                  {mgmt.courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={slotForm.category}
                    onChange={(e) => setSlotForm({ ...slotForm, category: e.target.value as 'Tugas' | 'UTS' | 'UAS' })}
                    className="min-h-[46px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] text-sm"
                  >
                    <option value="Tugas">Tugas</option>
                    <option value="UTS">UTS</option>
                    <option value="UAS">UAS</option>
                  </select>
                  {slotForm.category === 'Tugas' && (
                    <input
                      type="number"
                      min={1}
                      max={20}
                      required
                      value={slotForm.meetingNumber}
                      onChange={(e) => setSlotForm({ ...slotForm, meetingNumber: e.target.value })}
                      placeholder="Pertemuan ke-"
                      className="min-h-[46px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] font-mono text-sm"
                    />
                  )}
                </div>
              </>
            )}
            <input
              type="text"
              required
              value={slotForm.title}
              onChange={(e) => setSlotForm({ ...slotForm, title: e.target.value })}
              placeholder="Judul Tugas / Folder"
              className="w-full min-h-[46px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] text-sm"
            />
            <input
              type="text"
              value={slotForm.description}
              onChange={(e) => setSlotForm({ ...slotForm, description: e.target.value })}
              placeholder="Deskripsi singkat (opsional)"
              className="w-full min-h-[46px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] text-sm"
            />
            <input
              type="datetime-local"
              required
              value={slotForm.deadline}
              onChange={(e) => setSlotForm({ ...slotForm, deadline: e.target.value })}
              className="w-full min-h-[46px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] font-mono text-sm"
            />
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--bt-text)]">
              <input
                type="checkbox"
                checked={slotForm.allowGroup}
                onChange={(e) => setSlotForm({ ...slotForm, allowGroup: e.target.checked })}
                className="w-4 h-4 rounded"
              />
              <span>Izinkan pengumpulan kelompok</span>
            </label>
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setSlotForm(null)}
                className="min-h-[46px] px-4 py-2 rounded-xl border border-[var(--bt-border)] text-sm font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                className="flex-1 min-h-[46px] px-4 py-2 rounded-xl text-sm font-semibold text-white"
                style={{ backgroundColor: 'var(--bt-accent)' }}
              >
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}

      {editFile && mgmt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAction(async () => {
                const res = await apiRequest<{ message: string }>(`/api/admin/files/${editFile.id}`, {
                  method: 'PATCH',
                  body: JSON.stringify({
                    originalFilename: editFile.filename,
                    targetSlotId: Number(editFile.slotId),
                  }),
                });
                setEditFile(null);
                return res;
              });
            }}
            className="w-full max-w-md p-6 rounded-3xl bg-white border border-[var(--bt-border)] space-y-4"
          >
            <h3 className="text-lg font-bold text-[var(--bt-text)]">Ubah Nama / Pindahkan File</h3>
            <div>
              <label className="block text-xs font-semibold text-[var(--bt-text-muted)] mb-1">Nama File PDF</label>
              <input
                type="text"
                required
                value={editFile.filename}
                onChange={(e) => setEditFile({ ...editFile, filename: e.target.value })}
                className="w-full min-h-[46px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] font-mono text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[var(--bt-text-muted)] mb-1">Folder Tujuan</label>
              <select
                value={editFile.slotId}
                onChange={(e) => setEditFile({ ...editFile, slotId: e.target.value })}
                className="w-full min-h-[46px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] text-sm"
              >
                {mgmt.slots.map((sl) => (
                  <option key={sl.id} value={sl.id}>
                    {sl.courseCode} · {sl.category}
                    {sl.meetingNumber ? ` P${sl.meetingNumber}` : ''} — {sl.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setEditFile(null)}
                className="min-h-[46px] px-4 py-2 rounded-xl border border-[var(--bt-border)] text-sm font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                className="flex-1 min-h-[46px] px-4 py-2 rounded-xl text-sm font-semibold text-white"
                style={{ backgroundColor: 'var(--bt-accent)' }}
              >
                Simpan Perubahan
              </button>
            </div>
          </form>
        </div>
      )}

      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4" role="dialog" aria-modal="true">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleAction(async () => {
                const res = await apiRequest<{ message: string }>('/api/admin/reset-pin', {
                  method: 'POST',
                  body: JSON.stringify({
                    targetRole: resetTarget.role,
                    targetId: resetTarget.id,
                    newPin: resetPinVal.trim(),
                  }),
                });
                setResetTarget(null);
                setResetPinVal('');
                return res;
              });
            }}
            className="w-full max-w-md p-6 rounded-3xl bg-white border border-[var(--bt-border)] space-y-4"
          >
            <h3 className="text-lg font-bold text-[var(--bt-text)]">Reset PIN — {resetTarget.name}</h3>
            <p className="text-sm text-[var(--bt-text-muted)]">Pengguna wajib mengganti PIN ini saat login berikutnya.</p>
            <input
              type="text"
              required
              minLength={6}
              value={resetPinVal}
              onChange={(e) => setResetPinVal(e.target.value)}
              placeholder="PIN sementara baru (min. 6 karakter)"
              className="w-full min-h-[46px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] font-mono text-sm"
            />
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="min-h-[46px] px-4 py-2 rounded-xl border border-[var(--bt-border)] text-sm font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                className="flex-1 min-h-[46px] px-4 py-2 rounded-xl text-sm font-semibold text-white"
                style={{ backgroundColor: 'var(--bt-accent)' }}
              >
                Simpan PIN Baru
              </button>
            </div>
          </form>
        </div>
      )}

      {confirmClearDemo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md p-6 rounded-3xl bg-white border border-[var(--bt-border)] space-y-4">
            <h3 className="text-lg font-bold text-[var(--bt-text)]">Hapus Semua Data Contoh?</h3>
            <p className="text-sm text-[var(--bt-text-muted)]">
              Seluruh data contoh mahasiswa, dosen, mata kuliah, tugas, pengumuman, jadwal, dan file PDF contoh akan dihapus permanen.
            </p>
            <div className="flex gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmClearDemo(false)}
                className="min-h-[46px] px-4 py-2 rounded-xl border border-[var(--bt-border)] text-sm font-semibold"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() =>
                  handleAction(async () => {
                    const res = await apiRequest<{ message: string }>('/api/admin/demo-data', { method: 'DELETE' });
                    setConfirmClearDemo(false);
                    setSelectedRecap(null);
                    onDemoDataCleared();
                    return res;
                  })
                }
                className="flex-1 min-h-[46px] px-4 py-2 rounded-xl bg-rose-600 text-sm font-semibold text-white"
              >
                Ya, Hapus Data Contoh
              </button>
            </div>
          </div>
        </div>
      )}

      {previewItems && (
        <PdfPreviewModal
          items={previewItems}
          currentIndex={previewIndex}
          onChangeIndex={setPreviewIndex}
          onClose={() => setPreviewItems(null)}
        />
      )}
    </div>
  );
}
