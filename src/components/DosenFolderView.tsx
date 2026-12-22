import { ArrowLeft, Download, Eye, FileText, Folder, FolderOpen, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  apiRequest,
  fetchPdfBlobUrl,
  formatFileSize,
  formatIndonesianDateTime,
  formatIndonesianTimeOnly,
} from '../lib/api';
import type {
  DosenCourseStructure,
  DosenFolderSlot,
  SessionUser,
  SlotDetailAndRecap,
  SubmissionStatus,
} from '../types';
import { PdfPreviewModal, type PreviewableSubmission } from './PdfPreviewModal';
import { StatusLabel } from './StatusLabel';

interface DosenFolderViewProps {
  user: SessionUser;
}

interface DosenCourseInfo {
  id: number;
  code: string;
  name: string;
  hasRps?: boolean;
  rpsOriginalName?: string | null;
}

interface DosenCoursesResponse {
  courses: DosenCourseInfo[];
  defaultCourseId: number | null;
}

export function DosenFolderView({ user }: DosenFolderViewProps) {
  const [courses, setCourses] = useState<DosenCourseInfo[]>([]);
  const [selectedCourseId, setSelectedCourseId] = useState<number | null>(user.selectedCourseId ?? null);
  const [structure, setStructure] = useState<DosenCourseStructure | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rpsPreview, setRpsPreview] = useState<PreviewableSubmission | null>(null);

  // Navigation within folders: root -> ('Tugas' meetings | direct UTS/UAS slot) -> slotDetail
  const [activeCategory, setActiveCategory] = useState<'Tugas' | 'UTS' | 'UAS' | null>(null);
  const [slotDetail, setSlotDetail] = useState<SlotDetailAndRecap | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Inside folder tabs: 'files' vs 'recap'
  const [folderTab, setFolderTab] = useState<'files' | 'recap'>('files');
  const [recapFilter, setRecapFilter] = useState<'all' | SubmissionStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // PDF Preview state
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);

  useEffect(() => {
    apiRequest<DosenCoursesResponse>('/api/dosen/courses')
      .then((res) => {
        setCourses(res.courses);
        const initialId =
          res.courses.find((c) => c.id === user.selectedCourseId)?.id ??
          res.defaultCourseId ??
          res.courses[0]?.id ??
          null;
        setSelectedCourseId(initialId);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Gagal memuat mata kuliah yang diampu.');
        setLoading(false);
      });
  }, [user.selectedCourseId]);

  useEffect(() => {
    if (!selectedCourseId) return;
    setLoading(true);
    setError(null);
    setActiveCategory(null);
    setSlotDetail(null);

    apiRequest<DosenCourseStructure>(`/api/dosen/courses/${selectedCourseId}/structure`)
      .then((res) => {
        setStructure(res);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Gagal memuat folder mata kuliah.');
      })
      .finally(() => setLoading(false));
  }, [selectedCourseId]);

  async function openSlot(slotId: number, category: 'Tugas' | 'UTS' | 'UAS') {
    setActiveCategory(category);
    setDetailLoading(true);
    setFolderTab('files');
    setRecapFilter('all');
    setSearchQuery('');
    try {
      const detail = await apiRequest<SlotDetailAndRecap>(`/api/dosen/slots/${slotId}/submissions`);
      setSlotDetail(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuka folder tugas.');
    } finally {
      setDetailLoading(false);
    }
  }

  function handleBackToRoot() {
    setSlotDetail(null);
    setActiveCategory(null);
  }

  function handleBackToMeetings() {
    setSlotDetail(null);
  }

  const previewItems: PreviewableSubmission[] = useMemo(() => {
    if (!slotDetail) return [];
    const folderText =
      slotDetail.slot.category === 'Tugas'
        ? `Pertemuan ${slotDetail.slot.meetingNumber}`
        : slotDetail.slot.category;

    return slotDetail.submittedFiles.map((item) => ({
      submissionId: item.submissionId,
      title:
        item.submissionType === 'kelompok' && item.groupName
          ? `${item.groupName} (${item.studentName})`
          : item.studentName,
      subtitle: `${item.studentNim} · ${slotDetail.slot.courseCode} · ${folderText}`,
      originalFilename: item.originalFilename,
      fileSize: item.fileSize,
      uploadedAt: item.uploadedAt,
      status: item.status,
    }));
  }, [slotDetail]);

  const filteredRecapRows = useMemo(() => {
    if (!slotDetail) return [];
    const q = searchQuery.trim().toLowerCase();
    return slotDetail.recapRows.filter((row) => {
      if (recapFilter !== 'all' && row.status !== recapFilter) return false;
      if (q && !row.name.toLowerCase().includes(q) && !row.nim.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [slotDetail, recapFilter, searchQuery]);

  async function handleQuickDownload(submissionId: number, filename: string) {
    try {
      const url = await fetchPdfBlobUrl(submissionId, true);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      // ignore error
    }
  }

  function renderFolderCard(
    title: string,
    subtitle: string,
    countsText: string,
    onClick: () => void,
    isOpenIcon = false
  ) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="w-full p-5 rounded-2xl bg-white border border-[var(--bt-border)] hover:border-[var(--bt-accent)] text-left transition-all flex items-start gap-4 min-h-[88px]"
      >
        <div
          className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0"
          style={{ backgroundColor: 'var(--bt-accent-soft)', color: 'var(--bt-accent-text)' }}
        >
          {isOpenIcon ? <FolderOpen className="w-6 h-6" /> : <Folder className="w-6 h-6" />}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-base md:text-lg font-bold text-[var(--bt-text)] truncate">{title}</h3>
          <p className="text-sm text-[var(--bt-text-muted)] mt-0.5 truncate">{subtitle}</p>
          <p className="text-xs font-mono tabular-nums text-[var(--bt-accent-text)] mt-2 font-semibold">{countsText}</p>
        </div>
      </button>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header + Course Selector (Strictly courses taught by this Dosen) */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--bt-text-muted)]">
            Portal Dosen · Hanya Mata Kuliah yang Diampu (Mode Lihat)
          </p>
          <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-[var(--bt-text)] mt-1">
            Folder Pengumpulan Tugas MPI 3B
          </h2>
        </div>

        <div className="w-full md:w-auto">
          <label htmlFor="dosen-course-switch" className="block text-xs font-medium text-[var(--bt-text-muted)] mb-1">
            Mata Kuliah Diampu
          </label>
          <select
            id="dosen-course-switch"
            value={selectedCourseId ?? ''}
            onChange={(e) => setSelectedCourseId(Number(e.target.value))}
            className="w-full md:min-w-[320px] min-h-[48px] px-4 py-2.5 rounded-xl border border-[var(--bt-border)] bg-white text-sm font-semibold text-[var(--bt-text)] focus:outline-none focus:ring-2 focus:ring-[var(--bt-accent)]"
          >
            {courses.map((c) => (
              <option key={c.id} value={c.id}>
                {c.code} — {c.name}
              </option>
            ))}
          </select>
          {(() => {
            const activeCourse = courses.find((c) => c.id === selectedCourseId);
            if (!activeCourse?.hasRps) return null;
            return (
              <button
                type="button"
                onClick={() =>
                  setRpsPreview({
                    submissionId: activeCourse.id,
                    customUrl: `/api/courses/${activeCourse.id}/rps/file`,
                    customDownloadUrl: `/api/courses/${activeCourse.id}/rps/file?download=1`,
                    title: `RPS — ${activeCourse.code} ${activeCourse.name}`,
                    subtitle: user.name,
                    originalFilename: activeCourse.rpsOriginalName || `RPS_${activeCourse.code}.pdf`,
                  })
                }
                className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold hover:underline"
                style={{ color: 'var(--bt-accent-text)' }}
              >
                <Eye className="w-3.5 h-3.5" />
                <span>Lihat / Unduh RPS Mata Kuliah</span>
              </button>
            );
          })()}
        </div>
      </div>

      {error && (
        <div role="alert" className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-sm font-medium text-rose-800">
          {error}
        </div>
      )}

      {loading && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-32 rounded-2xl bg-white border border-[var(--bt-border)] animate-pulse" />
          ))}
        </div>
      )}

      {/* Level 1: Category Folders (Tugas / UTS / UAS) */}
      {!loading && structure && activeCategory === null && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {renderFolderCard(
            'Tugas',
            `Folder Pertemuan 1 – ${structure.tugasMeetings.length} (Makalah & Tugas)`,
            `${structure.tugasMeetings.length} folder pertemuan`,
            () => setActiveCategory('Tugas')
          )}

          {structure.utsSlot &&
            renderFolderCard(
              'UTS (Pertemuan 8)',
              'Ujian Tengah Semester (Langsung daftar pengumpul)',
              `${structure.utsSlot.counts.sudah + structure.utsSlot.counts.terlambat}/${structure.utsSlot.counts.total} terkumpul`,
              () => openSlot(structure.utsSlot!.id, 'UTS')
            )}

          {structure.uasSlot &&
            renderFolderCard(
              'UAS (Pertemuan 16)',
              'Ujian Akhir Semester (Langsung daftar pengumpul)',
              `${structure.uasSlot.counts.sudah + structure.uasSlot.counts.terlambat}/${structure.uasSlot.counts.total} terkumpul`,
              () => openSlot(structure.uasSlot!.id, 'UAS')
            )}
        </div>
      )}

      {/* Level 2: Pertemuan Folders (ONLY for Tugas) */}
      {!loading && structure && activeCategory === 'Tugas' && !slotDetail && !detailLoading && (
        <div className="space-y-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleBackToRoot}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-white border border-[var(--bt-border)] text-sm font-semibold text-[var(--bt-text)] hover:bg-[var(--bt-surface-muted)] inline-flex items-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Kembali ke Folder Utama</span>
            </button>
            <p className="text-sm font-medium text-[var(--bt-text-muted)] truncate">
              {structure.course.code} / Tugas
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {structure.tugasMeetings.map((m: DosenFolderSlot) =>
              renderFolderCard(
                `Pertemuan ${m.meetingNumber}`,
                m.title,
                `${m.counts.sudah + m.counts.terlambat}/${m.counts.total} terkumpul · Batas ${formatIndonesianTimeOnly(m.deadline)}`,
                () => openSlot(m.id, 'Tugas'),
                true
              )
            )}
          </div>
        </div>
      )}

      {detailLoading && (
        <div className="h-64 rounded-2xl bg-white border border-[var(--bt-border)] animate-pulse" />
      )}

      {/* Level 3: Inside Pertemuan / UTS / UAS -> Files + Recap */}
      {!detailLoading && slotDetail && (
        <div className="space-y-5">
          {/* Breadcrumb & Back */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={slotDetail.slot.category === 'Tugas' ? handleBackToMeetings : handleBackToRoot}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-white border border-[var(--bt-border)] text-sm font-semibold text-[var(--bt-text)] hover:bg-[var(--bt-surface-muted)] inline-flex items-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{slotDetail.slot.category === 'Tugas' ? 'Kembali ke Daftar Pertemuan' : 'Kembali ke Folder Utama'}</span>
            </button>

            <p className="text-xs md:text-sm font-medium text-[var(--bt-text-muted)]">
              {slotDetail.slot.courseCode} / {slotDetail.slot.category}
              {slotDetail.slot.meetingNumber ? ` / Pertemuan ${slotDetail.slot.meetingNumber}` : ''}
            </p>
          </div>

          {/* Slot Info Banner */}
          <div className="p-5 md:p-6 rounded-2xl bg-white border border-[var(--bt-border)]">
            <h3 className="text-xl font-bold text-[var(--bt-text)]">{slotDetail.slot.title}</h3>
            <p className="text-sm text-[var(--bt-text-muted)] mt-1">
              Batas waktu: <span className="font-mono tabular-nums font-medium text-[var(--bt-text)]">{formatIndonesianDateTime(slotDetail.slot.deadline)}</span>
            </p>

            {/* 4-Column Recap Metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-5 pt-5 border-t border-[var(--bt-border)]">
              <div>
                <p className="text-xs text-[var(--bt-text-muted)]">Total Mahasiswa</p>
                <p className="text-2xl font-bold font-mono tabular-nums text-[var(--bt-text)] mt-0.5">{slotDetail.counts.total}</p>
              </div>
              <div>
                <p className="text-xs text-[var(--bt-text-muted)]">Sudah Tepat Waktu</p>
                <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-0.5">{slotDetail.counts.sudah}</p>
              </div>
              <div>
                <p className="text-xs text-[var(--bt-text-muted)]">Terlambat</p>
                <p className="text-2xl font-bold font-mono tabular-nums text-amber-700 mt-0.5">{slotDetail.counts.terlambat}</p>
              </div>
              <div>
                <p className="text-xs text-[var(--bt-text-muted)]">Belum Mengumpulkan</p>
                <p className="text-2xl font-bold font-mono tabular-nums text-rose-700 mt-0.5">{slotDetail.counts.belum}</p>
              </div>
            </div>
          </div>

          {/* Segmented View Tabs: Submitted Files vs Full Recap */}
          <div className="grid grid-cols-2 gap-2 p-1.5 rounded-2xl bg-[var(--bt-surface-muted)] max-w-md">
            <button
              type="button"
              onClick={() => setFolderTab('files')}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold transition-all whitespace-nowrap ${
                folderTab === 'files' ? 'bg-white text-[var(--bt-text)] shadow-sm' : 'text-[var(--bt-text-muted)]'
              }`}
            >
              Tugas Terkumpul ({slotDetail.submittedFiles.length})
            </button>
            <button
              type="button"
              onClick={() => setFolderTab('recap')}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold transition-all whitespace-nowrap ${
                folderTab === 'recap' ? 'bg-white text-[var(--bt-text)] shadow-sm' : 'text-[var(--bt-text-muted)]'
              }`}
            >
              Rekap Kelas ({slotDetail.counts.total})
            </button>
          </div>

          {/* Tab 1: Submitted Files List + In-app PDF Preview */}
          {folderTab === 'files' && (
            <>
              {slotDetail.submittedFiles.length === 0 ? (
                <div className="p-10 rounded-2xl bg-white border border-[var(--bt-border)] text-center">
                  <FileText className="w-10 h-10 mx-auto text-[var(--bt-text-muted)] mb-2" />
                  <p className="text-base font-semibold text-[var(--bt-text)]">Belum ada tugas yang dikumpulkan.</p>
                  <p className="text-sm text-[var(--bt-text-muted)] mt-1">File PDF yang diunggah mahasiswa akan muncul di folder ini.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {slotDetail.submittedFiles.map((item, idx) => (
                    <div
                      key={item.submissionId}
                      className="p-4 md:p-5 rounded-2xl bg-white border border-[var(--bt-border)] flex flex-col md:flex-row md:items-center justify-between gap-4"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          <h4 className="text-base font-bold text-[var(--bt-text)]">
                            {item.submissionType === 'kelompok' && item.groupName
                              ? `${item.groupName} · ${item.studentName}`
                              : item.studentName}
                          </h4>
                          <StatusLabel status={item.status} compact />
                        </div>

                        <p className="text-xs text-[var(--bt-text-muted)]">
                          <span className="font-mono tabular-nums">{item.studentNim}</span> ·{' '}
                          {item.submissionType === 'kelompok' ? 'Tugas Kelompok' : 'Tugas Individu'} ·{' '}
                          <span className="font-mono tabular-nums">{formatIndonesianDateTime(item.uploadedAt)}</span>
                        </p>

                        {item.groupMembers.length > 0 && (
                          <p className="text-xs text-[var(--bt-text-muted)]">
                            Anggota: {item.groupMembers.join(', ')}
                          </p>
                        )}

                        <p className="text-xs font-mono text-[var(--bt-text)] truncate pt-0.5">
                          {item.originalFilename} ({formatFileSize(item.fileSize)})
                        </p>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleQuickDownload(item.submissionId, item.originalFilename)}
                          className="min-h-[46px] px-4 py-2.5 rounded-xl border border-[var(--bt-border)] bg-white hover:bg-[var(--bt-surface-muted)] text-sm font-semibold text-[var(--bt-text)] inline-flex items-center gap-2 whitespace-nowrap"
                        >
                          <Download className="w-4 h-4" />
                          <span>Unduh</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewIndex(idx)}
                          className="min-h-[46px] px-5 py-2.5 rounded-xl text-sm font-semibold text-white inline-flex items-center gap-2 whitespace-nowrap"
                          style={{ backgroundColor: 'var(--bt-accent)' }}
                        >
                          <Eye className="w-4 h-4" />
                          <span>Pratinjau PDF</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          {/* Tab 2: Complete Recap Table (Sudah / Belum / Terlambat) */}
          {folderTab === 'recap' && (
            <div className="space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-4 rounded-2xl bg-white border border-[var(--bt-border)]">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--bt-text-muted)]" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nama atau NIM mahasiswa..."
                    className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl border border-[var(--bt-border)] bg-[var(--bt-surface-muted)] text-sm text-[var(--bt-text)] focus:outline-none focus:ring-2 focus:ring-[var(--bt-accent)]"
                  />
                </div>

                <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bt-surface-muted)] overflow-x-auto">
                  {(
                    [
                      { key: 'all', label: `Semua (${slotDetail.counts.total})` },
                      { key: 'sudah', label: `Sudah (${slotDetail.counts.sudah})` },
                      { key: 'terlambat', label: `Terlambat (${slotDetail.counts.terlambat})` },
                      { key: 'belum', label: `Belum (${slotDetail.counts.belum})` },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setRecapFilter(f.key)}
                      className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                        recapFilter === f.key
                          ? 'bg-white text-[var(--bt-text)] shadow-sm'
                          : 'text-[var(--bt-text-muted)] hover:text-[var(--bt-text)]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Desktop Table */}
              <div className="hidden md:block rounded-2xl bg-white border border-[var(--bt-border)] overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[var(--bt-border)] bg-[var(--bt-surface-muted)] text-xs font-semibold text-[var(--bt-text-muted)]">
                      <th className="py-3.5 px-4">NIM</th>
                      <th className="py-3.5 px-4">Nama Mahasiswa</th>
                      <th className="py-3.5 px-4">Kelompok</th>
                      <th className="py-3.5 px-4">Status</th>
                      <th className="py-3.5 px-4">Jam Upload</th>
                      <th className="py-3.5 px-4 text-right">Berkas</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--bt-border)] text-sm">
                    {filteredRecapRows.map((row) => (
                      <tr key={row.studentId} className="hover:bg-[var(--bt-surface-muted)]/50">
                        <td className="py-3.5 px-4 font-mono tabular-nums text-[var(--bt-text-muted)]">{row.nim}</td>
                        <td className="py-3.5 px-4 font-semibold text-[var(--bt-text)]">{row.name}</td>
                        <td className="py-3.5 px-4 text-[var(--bt-text-muted)]">{row.groupName || '—'}</td>
                        <td className="py-3.5 px-4">
                          <StatusLabel status={row.status} compact />
                        </td>
                        <td className="py-3.5 px-4 font-mono tabular-nums text-xs text-[var(--bt-text-muted)]">
                          {formatIndonesianDateTime(row.uploadedAt)}
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          {row.submissionId ? (
                            <button
                              type="button"
                              onClick={() => {
                                const idx = slotDetail.submittedFiles.findIndex(
                                  (f) => f.submissionId === row.submissionId
                                );
                                if (idx >= 0) setPreviewIndex(idx);
                              }}
                              className="min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold text-white inline-flex items-center gap-1.5"
                              style={{ backgroundColor: 'var(--bt-accent)' }}
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Lihat</span>
                            </button>
                          ) : (
                            <span className="text-xs text-[var(--bt-text-muted)]">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card List */}
              <div className="md:hidden space-y-2.5">
                {filteredRecapRows.map((row) => (
                  <div
                    key={row.studentId}
                    className="p-4 rounded-2xl bg-white border border-[var(--bt-border)] flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[var(--bt-text)] truncate">{row.name}</p>
                      <p className="text-xs font-mono tabular-nums text-[var(--bt-text-muted)] mt-0.5">
                        {row.nim} · {row.groupName || 'Tanpa kelompok'}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                        <StatusLabel status={row.status} compact />
                        {row.uploadedAt && (
                          <span className="text-xs font-mono tabular-nums text-[var(--bt-text-muted)]">
                            {formatIndonesianTimeOnly(row.uploadedAt)}
                          </span>
                        )}
                      </div>
                    </div>

                    {row.submissionId && (
                      <button
                        type="button"
                        onClick={() => {
                          const idx = slotDetail.submittedFiles.findIndex((f) => f.submissionId === row.submissionId);
                          if (idx >= 0) setPreviewIndex(idx);
                        }}
                        className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold text-white shrink-0 inline-flex items-center gap-1.5"
                        style={{ backgroundColor: 'var(--bt-accent)' }}
                      >
                        <Eye className="w-4 h-4" />
                        <span>PDF</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {previewIndex !== null && previewItems.length > 0 && (
        <PdfPreviewModal
          items={previewItems}
          currentIndex={previewIndex}
          onChangeIndex={setPreviewIndex}
          onClose={() => setPreviewIndex(null)}
        />
      )}

      {rpsPreview && (
        <PdfPreviewModal
          items={[rpsPreview]}
          currentIndex={0}
          onChangeIndex={() => {}}
          onClose={() => setRpsPreview(null)}
        />
      )}
    </div>
  );
}
