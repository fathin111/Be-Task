import {
  AlertCircle,
  ArrowLeft,
  CalendarClock,
  Edit3,
  Eye,
  FileUp,
  Folder,
  FolderOpen,
  Lock,
  Plus,
  RefreshCw,
  UploadCloud,
  User,
  Users,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { apiRequest, formatFileSize, formatIndonesianDateTime, toLocalDateTimeInputValue } from '../lib/api';
import { getCoursePastel } from '../lib/pastel';
import type {
  MahasiswaCourse,
  MahasiswaSlot,
  PjCourseDetail,
  PjCoursesResponse,
  SessionUser,
} from '../types';
import { PdfPreviewModal, type PreviewableSubmission } from './PdfPreviewModal';
import { StatusLabel } from './StatusLabel';

interface MahasiswaUploadViewProps {
  user: SessionUser;
}

interface SlotsResponse {
  student: { id: number; nim: string; name: string; groupName: string | null };
  courses: MahasiswaCourse[];
  slots: MahasiswaSlot[];
}

function formatSlotLabel(slot: MahasiswaSlot): string {
  if (slot.category === 'UTS') return `Pertemuan ${slot.meetingNumber ?? 8} · UTS`;
  if (slot.category === 'UAS') return `Pertemuan ${slot.meetingNumber ?? 16} · UAS`;
  return `Pertemuan ${slot.meetingNumber}`;
}

export function MahasiswaUploadView({ user }: MahasiswaUploadViewProps) {
  const [data, setData] = useState<SlotsResponse | null>(null);
  const [pjCourses, setPjCourses] = useState<PjCourseDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Folder navigation:
  // 1. selectedCourseId === null -> Course Folders
  // 2. selectedCategory === null -> Inside Course: Tugas / UTS (P8) / UAS (P16) + PJ Unsubmitted tab
  // 3. selectedCategory === 'Tugas' && selectedTugasType === null -> Inside Tugas: Individu / Kelompok folders
  // 4. selectedTugasType === 'individu' | 'kelompok' OR selectedCategory === 'UTS' | 'UAS' -> Slots list
  const [selectedCourseId, setSelectedCourseId] = useState<number | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<'Tugas' | 'UTS' | 'UAS' | null>(null);
  const [selectedTugasType, setSelectedTugasType] = useState<'individu' | 'kelompok' | null>(null);
  const [pjMissingOpen, setPjMissingOpen] = useState(false);

  // Upload drawer state
  const [activeSlot, setActiveSlot] = useState<MahasiswaSlot | null>(null);
  const [submissionType, setSubmissionType] = useState<'individu' | 'kelompok'>('individu');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);

  // Preview own submission
  const [previewItems, setPreviewItems] = useState<PreviewableSubmission[] | null>(null);
  const [previewIndex, setPreviewIndex] = useState(0);

  // PJ inline edit / create Tugas modal state
  const [pjSlotModal, setPjSlotModal] = useState<{
    mode: 'create' | 'edit';
    slotId?: number;
    courseId: number;
    category: 'Tugas' | 'UTS' | 'UAS';
    meetingNumber: string;
    title: string;
    deadline: string;
    allowGroup: boolean;
  } | null>(null);
  const [pjSlotSaving, setPjSlotSaving] = useState(false);
  const [pjSlotError, setPjSlotError] = useState<string | null>(null);

  async function loadSlots() {
    setLoading(true);
    setError(null);
    try {
      const slotsPromise = apiRequest<SlotsResponse>('/api/mahasiswa/slots');
      const pjPromise = user.isPjMatkul
        ? apiRequest<PjCoursesResponse>('/api/pj/courses').catch(() => ({ courses: [], allStudents: [] }))
        : Promise.resolve({ courses: [], allStudents: [] });

      const [res, pjRes] = await Promise.all([slotsPromise, pjPromise]);
      setData(res);
      setPjCourses(pjRes.courses);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat daftar tugas.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadSlots();
  }, [user.isPjMatkul]);

  const courseMap = useMemo(() => {
    const map = new Map<number, MahasiswaCourse>();
    if (data) {
      for (const c of data.courses) map.set(c.id, c);
    }
    return map;
  }, [data]);

  const pjCourseMap = useMemo(() => {
    const map = new Map<number, PjCourseDetail>();
    for (const c of pjCourses) map.set(c.id, c);
    return map;
  }, [pjCourses]);

  const stats = useMemo(() => {
    if (!data) return { belum: 0, sudah: 0, terlambat: 0, nearest: null as MahasiswaSlot | null };
    const belum = data.slots.filter((s) => s.status === 'belum').length;
    const sudah = data.slots.filter((s) => s.status === 'sudah').length;
    const terlambat = data.slots.filter((s) => s.status === 'terlambat').length;
    const upcoming = data.slots
      .filter((s) => s.status === 'belum' && !s.isPastDeadline)
      .sort((a, b) => new Date(a.deadline).getTime() - new Date(b.deadline).getTime());
    return { belum, sudah, terlambat, nearest: upcoming[0] ?? null };
  }, [data]);

  const selectedCourse = selectedCourseId ? courseMap.get(selectedCourseId) ?? null : null;
  const activePjCourse = selectedCourseId ? pjCourseMap.get(selectedCourseId) ?? null : null;

  const courseSlots = useMemo(() => {
    if (!data || !selectedCourseId) return [];
    return data.slots.filter((s) => s.courseId === selectedCourseId);
  }, [data, selectedCourseId]);

  const tugasIndividuSlots = useMemo(
    () => courseSlots.filter((s) => s.category === 'Tugas' && !s.allowGroup),
    [courseSlots]
  );
  const tugasKelompokSlots = useMemo(
    () => courseSlots.filter((s) => s.category === 'Tugas' && s.allowGroup),
    [courseSlots]
  );
  const utsSlots = useMemo(() => courseSlots.filter((s) => s.category === 'UTS'), [courseSlots]);
  const uasSlots = useMemo(() => courseSlots.filter((s) => s.category === 'UAS'), [courseSlots]);

  const visibleSlots: MahasiswaSlot[] = useMemo(() => {
    if (selectedCategory === 'Tugas') {
      if (selectedTugasType === 'individu') return tugasIndividuSlots;
      if (selectedTugasType === 'kelompok') return tugasKelompokSlots;
      return [];
    }
    if (selectedCategory === 'UTS') return utsSlots;
    if (selectedCategory === 'UAS') return uasSlots;
    return [];
  }, [selectedCategory, selectedTugasType, tugasIndividuSlots, tugasKelompokSlots, utsSlots, uasSlots]);

  function openCourse(courseId: number) {
    setSelectedCourseId(courseId);
    setSelectedCategory(null);
    setSelectedTugasType(null);
    setPjMissingOpen(false);
  }

  function openUploadModal(slot: MahasiswaSlot) {
    setActiveSlot(slot);
    setSelectedFile(null);
    setUploadError(null);
    if (slot.submission) {
      setSubmissionType(slot.submission.submissionType);
    } else if (slot.allowGroup && slot.myGroupForSlot && selectedTugasType === 'kelompok') {
      setSubmissionType('kelompok');
    } else {
      setSubmissionType('individu');
    }
  }

  function handleFileChange(file: File | null) {
    setUploadError(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setUploadError('Hanya file PDF (.pdf) yang diperbolehkan.');
      setSelectedFile(null);
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setUploadError('Ukuran file maksimal adalah 10 MB.');
      setSelectedFile(null);
      return;
    }
    setSelectedFile(file);
  }

  async function handleUploadSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeSlot || !selectedFile) {
      setUploadError('Pilih file PDF terlebih dahulu.');
      return;
    }

    setUploading(true);
    setUploadError(null);
    try {
      const formData = new FormData();
      formData.append('slotId', String(activeSlot.id));
      formData.append('submissionType', submissionType);
      formData.append('file', selectedFile);

      const res = await apiRequest<{ message: string }>('/api/mahasiswa/submissions', {
        method: 'POST',
        body: formData,
      });

      setFeedbackMsg(res.message);
      setActiveSlot(null);
      setSelectedFile(null);
      await loadSlots();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Gagal mengunggah tugas.');
    } finally {
      setUploading(false);
    }
  }

  function openOwnPreview(slot: MahasiswaSlot) {
    if (!slot.submission) return;
    const course = courseMap.get(slot.courseId);
    setPreviewItems([
      {
        submissionId: slot.submission.id,
        title: `${course?.code ?? ''} · ${slot.title}`,
        subtitle: `${formatSlotLabel(slot)} · ${
          slot.submission.submissionType === 'kelompok' ? slot.submission.groupName : user.name
        }`,
        originalFilename: slot.submission.originalFilename,
        fileSize: slot.submission.fileSize,
        uploadedAt: slot.submission.uploadedAt,
        status: slot.status === 'terlambat' ? 'terlambat' : 'sudah',
      },
    ]);
    setPreviewIndex(0);
  }

  function openPjCreateTugasModal(courseId: number, defaultAllowGroup: boolean) {
    setPjSlotError(null);
    setPjSlotModal({
      mode: 'create',
      courseId,
      category: 'Tugas',
      meetingNumber: '1',
      title: '',
      deadline: toLocalDateTimeInputValue(new Date(Date.now() + 7 * 86400000).toISOString()),
      allowGroup: defaultAllowGroup,
    });
  }

  function openPjEditSlotModal(slot: MahasiswaSlot) {
    setPjSlotError(null);
    setPjSlotModal({
      mode: 'edit',
      slotId: slot.id,
      courseId: slot.courseId,
      category: slot.category,
      meetingNumber: String(slot.meetingNumber ?? 1),
      title: slot.title,
      deadline: toLocalDateTimeInputValue(slot.deadline),
      allowGroup: slot.allowGroup,
    });
  }

  async function handlePjSlotModalSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!pjSlotModal) return;
    const cleanTitle = pjSlotModal.title.trim();
    if (cleanTitle.length < 2) {
      setPjSlotError('Nama tugas minimal 2 karakter.');
      return;
    }
    if (!pjSlotModal.deadline) {
      setPjSlotError('Deadline wajib diisi.');
      return;
    }

    setPjSlotSaving(true);
    setPjSlotError(null);
    try {
      if (pjSlotModal.mode === 'create') {
        const res = await apiRequest<{ message: string }>(`/api/pj/courses/${pjSlotModal.courseId}/slots`, {
          method: 'POST',
          body: JSON.stringify({
            meetingNumber: Number(pjSlotModal.meetingNumber),
            title: cleanTitle,
            allowGroup: pjSlotModal.allowGroup,
            deadline: new Date(pjSlotModal.deadline).toISOString(),
          }),
        });
        setFeedbackMsg(res.message);
      } else if (pjSlotModal.slotId) {
        const res = await apiRequest<{ message: string }>(`/api/pj/slots/${pjSlotModal.slotId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            title: cleanTitle,
            allowGroup: pjSlotModal.allowGroup,
            deadline: new Date(pjSlotModal.deadline).toISOString(),
            ...(pjSlotModal.category === 'Tugas'
              ? { meetingNumber: Number(pjSlotModal.meetingNumber) }
              : {}),
          }),
        });
        setFeedbackMsg(res.message);
      }
      setPjSlotModal(null);
      await loadSlots();
    } catch (err) {
      setPjSlotError(err instanceof Error ? err.message : 'Gagal menyimpan folder tugas.');
    } finally {
      setPjSlotSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-24 rounded-2xl bg-white border border-[var(--bt-border)] animate-pulse" />
          ))}
        </div>
        <div className="h-64 rounded-2xl bg-white border border-[var(--bt-border)] animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 space-y-3">
        <p className="font-semibold">{error}</p>
        <button
          type="button"
          onClick={loadSlots}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-white border border-rose-200 text-sm font-semibold text-rose-800"
        >
          Coba Lagi
        </button>
      </div>
    );
  }

  const nearestCourse = stats.nearest ? courseMap.get(stats.nearest.courseId) : null;

  return (
    <div className="space-y-6">
      {/* Header Welcome */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[var(--bt-text-muted)]">
            NIM <span className="font-mono tabular-nums">{data?.student.nim}</span> · Folder Tugas per Mata Kuliah
          </p>
          <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-[var(--bt-text)] mt-1">
            Pengumpulan Tugas Kelas MPI 3B
          </h2>
        </div>

        {stats.nearest && (
          <button
            type="button"
            onClick={() => openUploadModal(stats.nearest!)}
            className="min-h-[48px] px-5 py-3 rounded-xl text-sm font-semibold text-white inline-flex items-center justify-center gap-2 shrink-0"
            style={{ backgroundColor: 'var(--bt-accent)' }}
          >
            <FileUp className="w-4 h-4" />
            <span>Kumpulkan Deadline Terdekat</span>
          </button>
        )}
      </div>

      {feedbackMsg && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-3 text-sm font-medium text-emerald-900">
          <span>{feedbackMsg}</span>
          <button
            type="button"
            onClick={() => setFeedbackMsg(null)}
            className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-emerald-100"
            aria-label="Tutup pesan"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 4-column Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
        <div className="p-4 md:p-5 rounded-2xl bg-white border border-[var(--bt-border)]">
          <p className="text-xs font-medium text-[var(--bt-text-muted)]">Belum Terkumpul</p>
          <p className="text-2xl md:text-3xl font-bold font-mono tabular-nums text-rose-700 mt-1">{stats.belum}</p>
        </div>
        <div className="p-4 md:p-5 rounded-2xl bg-white border border-[var(--bt-border)]">
          <p className="text-xs font-medium text-[var(--bt-text-muted)]">Sudah Tepat Waktu</p>
          <p className="text-2xl md:text-3xl font-bold font-mono tabular-nums text-emerald-700 mt-1">{stats.sudah}</p>
        </div>
        <div className="p-4 md:p-5 rounded-2xl bg-white border border-[var(--bt-border)]">
          <p className="text-xs font-medium text-[var(--bt-text-muted)]">Terlambat</p>
          <p className="text-2xl md:text-3xl font-bold font-mono tabular-nums text-amber-700 mt-1">{stats.terlambat}</p>
        </div>
        <div className="p-4 md:p-5 rounded-2xl bg-white border border-[var(--bt-border)]">
          <p className="text-xs font-medium text-[var(--bt-text-muted)]">Deadline Terdekat</p>
          {stats.nearest ? (
            <div className="mt-1">
              <p className="text-sm font-bold text-[var(--bt-text)] truncate">
                {nearestCourse?.code} · {formatSlotLabel(stats.nearest)}
              </p>
              <p className="text-xs font-mono tabular-nums text-[var(--bt-text-muted)] mt-0.5">
                {formatIndonesianDateTime(stats.nearest.deadline)}
              </p>
            </div>
          ) : (
            <p className="text-sm font-semibold text-emerald-700 mt-2">Semua tuntas</p>
          )}
        </div>
      </div>

      {/* ============================================================
          LEVEL 1: COURSE FOLDERS
      ============================================================ */}
      {selectedCourseId === null && data && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {data.courses.map((course, idx) => {
            const cSlots = data.slots.filter((s) => s.courseId === course.id);
            const belumCount = cSlots.filter((s) => s.status === 'belum').length;
            const doneCount = cSlots.length - belumCount;
            const pct = cSlots.length > 0 ? Math.round((doneCount / cSlots.length) * 100) : 0;
            const isPjHere = pjCourseMap.has(course.id);
            const pastel = getCoursePastel(idx);

            return (
              <button
                key={course.id}
                type="button"
                onClick={() => openCourse(course.id)}
                className="p-5 rounded-2xl bg-white border border-[var(--bt-border)] hover:border-[var(--bt-accent)] text-left transition-all duration-200 hover:-translate-y-0.5 flex items-start gap-4"
              >
                <div
                  className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0"
                  style={{ backgroundColor: pastel.tileBg, color: pastel.tileText }}
                >
                  <Folder className="w-6 h-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold" style={{ color: pastel.tileText }}>
                    {course.code}
                    {isPjHere ? ' · Anda PJ Mata Kuliah Ini' : ''}
                  </p>
                  <h3 className="text-base md:text-lg font-bold text-[var(--bt-text)] mt-0.5">{course.name}</h3>
                  <p className="text-xs text-[var(--bt-text-muted)] mt-0.5">{course.lecturerName}</p>
                  <div className="mt-3">
                    <div className="flex items-center justify-between text-xs font-mono tabular-nums mb-1">
                      <span className="text-[var(--bt-text-muted)]">
                        {doneCount}/{cSlots.length} folder selesai
                      </span>
                      <span className={belumCount > 0 ? 'text-rose-700 font-semibold' : 'text-emerald-700 font-semibold'}>
                        {belumCount > 0 ? `${belumCount} belum` : 'Tuntas'}
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[var(--bt-surface-muted)] overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{ width: `${pct}%`, backgroundColor: pastel.tileText }}
                      />
                    </div>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* ============================================================
          LEVEL 2: INSIDE A COURSE -> Tugas / UTS (P8) / UAS (P16) + PJ Unsubmitted View
      ============================================================ */}
      {selectedCourse && selectedCategory === null && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setSelectedCourseId(null)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-white border border-[var(--bt-border)] text-sm font-semibold text-[var(--bt-text)] hover:bg-[var(--bt-surface-muted)] inline-flex items-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Kembali ke Daftar Mata Kuliah</span>
            </button>

            <p className="text-xs md:text-sm font-medium text-[var(--bt-text-muted)]">
              {selectedCourse.code} — {selectedCourse.name}
            </p>
          </div>

          {activePjCourse && (
            <div className="flex items-center gap-2 p-1.5 rounded-2xl bg-[var(--bt-surface-muted)] max-w-lg">
              <button
                type="button"
                onClick={() => setPjMissingOpen(false)}
                className={`flex-1 min-h-[42px] px-4 py-2 rounded-xl text-xs md:text-sm font-semibold transition-all ${
                  !pjMissingOpen ? 'bg-white text-[var(--bt-text)] shadow-sm' : 'text-[var(--bt-text-muted)]'
                }`}
              >
                Folder Tugas Saya
              </button>
              <button
                type="button"
                onClick={() => setPjMissingOpen(true)}
                className={`flex-1 min-h-[42px] px-4 py-2 rounded-xl text-xs md:text-sm font-semibold transition-all ${
                  pjMissingOpen ? 'bg-white text-[var(--bt-text)] shadow-sm' : 'text-[var(--bt-text-muted)]'
                }`}
              >
                Belum Mengumpulkan (Khusus PJ)
              </button>
            </div>
          )}

          {!pjMissingOpen ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {/* Folder Tugas (leads to Individu & Kelompok) */}
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory('Tugas');
                  setSelectedTugasType(null);
                }}
                className="p-5 rounded-2xl bg-white border border-[var(--bt-border)] hover:border-[var(--bt-accent)] text-left transition-all flex items-start gap-4"
              >
                <div
                  className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0"
                  style={{ backgroundColor: 'var(--bt-accent-soft)', color: 'var(--bt-accent-text)' }}
                >
                  <Folder className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-lg font-bold text-[var(--bt-text)]">Tugas</h3>
                  <p className="text-xs text-[var(--bt-text-muted)] mt-1">
                    2 Folder: Individu ({tugasIndividuSlots.length}) & Kelompok ({tugasKelompokSlots.length})
                  </p>
                  <p className="text-xs font-mono tabular-nums font-semibold mt-2 text-[var(--bt-accent-text)]">
                    {tugasIndividuSlots.length + tugasKelompokSlots.length} pertemuan tugas
                  </p>
                </div>
              </button>

              {/* Folder UTS (Pertemuan 8) */}
              <button
                type="button"
                onClick={() => setSelectedCategory('UTS')}
                className="p-5 rounded-2xl bg-white border border-[var(--bt-border)] hover:border-[var(--bt-accent)] text-left transition-all flex items-start gap-4"
              >
                <div
                  className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0"
                  style={{ backgroundColor: 'var(--bt-accent-soft)', color: 'var(--bt-accent-text)' }}
                >
                  <FolderOpen className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-lg font-bold text-[var(--bt-text)]">UTS (Pertemuan 8)</h3>
                  <p className="text-xs text-[var(--bt-text-muted)] mt-1">Ujian Tengah Semester</p>
                  <p className="text-xs font-mono tabular-nums font-semibold mt-2 text-[var(--bt-accent-text)]">
                    {utsSlots.length} folder pengumpulan
                  </p>
                </div>
              </button>

              {/* Folder UAS (Pertemuan 16) */}
              <button
                type="button"
                onClick={() => setSelectedCategory('UAS')}
                className="p-5 rounded-2xl bg-white border border-[var(--bt-border)] hover:border-[var(--bt-accent)] text-left transition-all flex items-start gap-4"
              >
                <div
                  className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0"
                  style={{ backgroundColor: 'var(--bt-accent-soft)', color: 'var(--bt-accent-text)' }}
                >
                  <FolderOpen className="w-6 h-6" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-lg font-bold text-[var(--bt-text)]">UAS (Pertemuan 16)</h3>
                  <p className="text-xs text-[var(--bt-text-muted)] mt-1">Ujian Akhir Semester</p>
                  <p className="text-xs font-mono tabular-nums font-semibold mt-2 text-[var(--bt-accent-text)]">
                    {uasSlots.length} folder pengumpulan
                  </p>
                </div>
              </button>
            </div>
          ) : (
            activePjCourse && (
              <div className="space-y-4">
                <div className="p-4 rounded-2xl bg-[var(--bt-accent-soft)] border border-[var(--bt-border)] text-sm text-[var(--bt-accent-text)] font-medium">
                  Daftar mahasiswa yang belum mengumpulkan Tugas, UTS (Pertemuan 8), dan UAS (Pertemuan 16) pada mata kuliah {activePjCourse.code}.
                </div>

                {activePjCourse.unsubmittedBySlot.map((item) => {
                  const slotLabel =
                    item.category === 'UTS'
                      ? `Pertemuan ${item.meetingNumber ?? 8} · UTS`
                      : item.category === 'UAS'
                        ? `Pertemuan ${item.meetingNumber ?? 16} · UAS`
                        : `Pertemuan ${item.meetingNumber}`;
                  return (
                    <div key={item.slotId} className="p-5 rounded-2xl bg-white border border-[var(--bt-border)] space-y-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <p className="text-xs font-semibold text-[var(--bt-text-muted)]">{slotLabel}</p>
                          <h4 className="text-base font-bold text-[var(--bt-text)]">{item.title}</h4>
                        </div>
                        <span className="text-xs font-mono tabular-nums font-semibold text-rose-700">
                          Belum mengumpulkan: {item.unsubmittedStudents.length} dari {item.counts.total} mahasiswa
                        </span>
                      </div>

                      {item.unsubmittedStudents.length === 0 ? (
                        <p className="text-sm font-medium text-emerald-700">
                          Seluruh mahasiswa sudah mengumpulkan pada folder ini.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 pt-2 border-t border-[var(--bt-border)]">
                          {item.unsubmittedStudents.map((st) => (
                            <div
                              key={st.studentId}
                              className="p-3 rounded-xl bg-rose-50/70 border border-rose-200 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-[var(--bt-text)] truncate">{st.name}</p>
                                <p className="text-xs font-mono tabular-nums text-[var(--bt-text-muted)]">
                                  {st.nim} {st.groupName ? `· ${st.groupName}` : ''}
                                </p>
                              </div>
                              <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )
          )}
        </div>
      )}

      {/* ============================================================
          LEVEL 3: INSIDE FOLDER TUGAS -> Individu & Kelompok
      ============================================================ */}
      {selectedCourse && selectedCategory === 'Tugas' && selectedTugasType === null && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setSelectedCategory(null)}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-white border border-[var(--bt-border)] text-sm font-semibold text-[var(--bt-text)] hover:bg-[var(--bt-surface-muted)] inline-flex items-center gap-2"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Kembali ke {selectedCourse.code}</span>
            </button>
            <div className="flex flex-wrap items-center gap-2.5">
              <p className="text-xs md:text-sm font-medium text-[var(--bt-text-muted)]">
                {selectedCourse.code} / Tugas
              </p>
              {activePjCourse && (
                <button
                  type="button"
                  onClick={() => openPjCreateTugasModal(selectedCourse.id, false)}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap"
                  style={{ backgroundColor: 'var(--bt-accent)' }}
                >
                  <Plus className="w-4 h-4" />
                  <span>Tambah Folder Tugas</span>
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <button
              type="button"
              onClick={() => setSelectedTugasType('individu')}
              className="p-6 rounded-2xl bg-white border border-[var(--bt-border)] hover:border-[var(--bt-accent)] text-left transition-all flex items-start gap-4"
            >
              <div
                className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0"
                style={{ backgroundColor: 'var(--bt-accent-soft)', color: 'var(--bt-accent-text)' }}
              >
                <User className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-[var(--bt-text)]">Tugas Individu</h3>
                <p className="text-xs text-[var(--bt-text-muted)] mt-1">
                  Pengumpulan mandiri masing-masing mahasiswa.
                </p>
                <p className="text-xs font-mono tabular-nums font-semibold mt-2 text-[var(--bt-accent-text)]">
                  {tugasIndividuSlots.length} folder · {tugasIndividuSlots.filter((s) => s.status === 'belum').length} belum terkumpul
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSelectedTugasType('kelompok')}
              className="p-6 rounded-2xl bg-white border border-[var(--bt-border)] hover:border-[var(--bt-accent)] text-left transition-all flex items-start gap-4"
            >
              <div
                className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0"
                style={{ backgroundColor: 'var(--bt-accent-soft)', color: 'var(--bt-accent-text)' }}
              >
                <Users className="w-6 h-6" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-[var(--bt-text)]">Tugas Kelompok</h3>
                <p className="text-xs text-[var(--bt-text-muted)] mt-1">
                  Pengumpulan per kelompok sesuai Sesi 1 (P1–8) atau Sesi 2 (P9–16).
                </p>
                <p className="text-xs font-mono tabular-nums font-semibold mt-2 text-[var(--bt-accent-text)]">
                  {tugasKelompokSlots.length} folder · {tugasKelompokSlots.filter((s) => s.status === 'belum').length} belum terkumpul
                </p>
              </div>
            </button>
          </div>
        </div>
      )}

      {/* ============================================================
          LEVEL 4: SLOTS LIST (Inside Individu, Kelompok, UTS, or UAS)
      ============================================================ */}
      {selectedCourse &&
        selectedCategory !== null &&
        (selectedCategory !== 'Tugas' || selectedTugasType !== null) && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  if (selectedCategory === 'Tugas') {
                    setSelectedTugasType(null);
                  } else {
                    setSelectedCategory(null);
                  }
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-white border border-[var(--bt-border)] text-sm font-semibold text-[var(--bt-text)] hover:bg-[var(--bt-surface-muted)] inline-flex items-center gap-2"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>
                  {selectedCategory === 'Tugas' ? 'Kembali ke Folder Tugas' : `Kembali ke ${selectedCourse.code}`}
                </span>
              </button>

              <div className="flex flex-wrap items-center gap-2.5">
                <p className="text-xs md:text-sm font-medium text-[var(--bt-text-muted)]">
                  {selectedCourse.code} /{' '}
                  {selectedCategory === 'Tugas'
                    ? `Tugas / ${selectedTugasType === 'kelompok' ? 'Kelompok' : 'Individu'}`
                    : selectedCategory === 'UTS'
                      ? 'UTS (Pertemuan 8)'
                      : 'UAS (Pertemuan 16)'}
                </p>
                {activePjCourse && selectedCategory === 'Tugas' && (
                  <button
                    type="button"
                    onClick={() => openPjCreateTugasModal(selectedCourse.id, selectedTugasType === 'kelompok')}
                    className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold text-white inline-flex items-center gap-1.5 whitespace-nowrap"
                    style={{ backgroundColor: 'var(--bt-accent)' }}
                  >
                    <Plus className="w-4 h-4" />
                    <span>Tambah Tugas</span>
                  </button>
                )}
              </div>
            </div>

            {visibleSlots.length === 0 ? (
              <div className="p-10 rounded-2xl bg-white border border-[var(--bt-border)] text-center space-y-3">
                <p className="text-base font-semibold text-[var(--bt-text)]">Belum ada folder tugas di kategori ini.</p>
                {activePjCourse && selectedCategory === 'Tugas' && (
                  <button
                    type="button"
                    onClick={() => openPjCreateTugasModal(selectedCourse.id, selectedTugasType === 'kelompok')}
                    className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold text-white inline-flex items-center gap-1.5"
                    style={{ backgroundColor: 'var(--bt-accent)' }}
                  >
                    <Plus className="w-4 h-4" />
                    <span>Tambah Folder Tugas {selectedTugasType === 'kelompok' ? 'Kelompok' : 'Individu'}</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {visibleSlots.map((slot) => (
                  <div
                    key={slot.id}
                    className="p-5 rounded-2xl bg-white border border-[var(--bt-border)] flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-xs font-medium text-[var(--bt-text-muted)]">
                          {selectedCourse.code} · {formatSlotLabel(slot)}
                        </p>
                        <div className="flex items-center gap-2 shrink-0">
                          {activePjCourse && (
                            <button
                              type="button"
                              onClick={() => openPjEditSlotModal(slot)}
                              aria-label={`Edit nama tugas ${slot.title}`}
                              className="min-h-[32px] px-2.5 py-1 rounded-lg border border-[var(--bt-border)] bg-[var(--bt-surface-muted)] hover:bg-white text-xs font-semibold text-[var(--bt-text)] inline-flex items-center gap-1 whitespace-nowrap"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Edit</span>
                            </button>
                          )}
                          <StatusLabel status={slot.status} compact />
                        </div>
                      </div>

                      <h3 className="text-base md:text-lg font-bold text-[var(--bt-text)] mt-2">{slot.title}</h3>
                      {slot.description && (
                        <p className="text-sm text-[var(--bt-text-muted)] mt-1 leading-relaxed">{slot.description}</p>
                      )}

                      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--bt-text-muted)]">
                        <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                          <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
                          Batas: {formatIndonesianDateTime(slot.deadline)}
                        </span>
                        {slot.allowGroup && (
                          <span className="inline-flex items-center gap-1">
                            <Users className="w-3.5 h-3.5" aria-hidden="true" />
                            Sesi {slot.sessionNumber}: {slot.myGroupForSlot || 'Belum ada kelompok'}
                          </span>
                        )}
                      </div>

                      {slot.submission && (
                        <div className="mt-3 pt-3 border-t border-[var(--bt-border)] text-xs text-[var(--bt-text-muted)] space-y-1">
                          <p className="font-semibold text-[var(--bt-text)] truncate">{slot.submission.originalFilename}</p>
                          <p className="font-mono tabular-nums">
                            Diunggah: {formatIndonesianDateTime(slot.submission.uploadedAt)} ·{' '}
                            {formatFileSize(slot.submission.fileSize)} ·{' '}
                            {slot.submission.submissionType === 'kelompok'
                              ? `${slot.submission.groupName} (oleh ${slot.submission.uploaderName})`
                              : 'Individu'}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 pt-2">
                      {slot.submission && (
                        <button
                          type="button"
                          onClick={() => openOwnPreview(slot)}
                          className="min-h-[46px] px-4 py-2.5 rounded-xl border border-[var(--bt-border)] bg-[var(--bt-surface-muted)] hover:bg-white text-sm font-semibold text-[var(--bt-text)] inline-flex items-center gap-2 whitespace-nowrap"
                        >
                          <Eye className="w-4 h-4" />
                          <span>Pratinjau PDF</span>
                        </button>
                      )}

                      {!slot.submission && (
                        <button
                          type="button"
                          onClick={() => openUploadModal(slot)}
                          className="flex-1 min-h-[48px] px-5 py-2.5 rounded-xl text-sm font-semibold text-white inline-flex items-center justify-center gap-2 whitespace-nowrap"
                          style={{ backgroundColor: 'var(--bt-accent)' }}
                        >
                          <UploadCloud className="w-4 h-4" />
                          <span>{slot.isPastDeadline ? 'Kumpulkan (Terlambat)' : 'Kumpulkan Tugas PDF'}</span>
                        </button>
                      )}

                      {slot.submission && slot.canReplace && (
                        <button
                          type="button"
                          onClick={() => openUploadModal(slot)}
                          className="flex-1 min-h-[48px] px-5 py-2.5 rounded-xl text-sm font-semibold text-white inline-flex items-center justify-center gap-2 whitespace-nowrap"
                          style={{ backgroundColor: 'var(--bt-accent)' }}
                        >
                          <RefreshCw className="w-4 h-4" />
                          <span>Ganti File (Sebelum Deadline)</span>
                        </button>
                      )}

                      {slot.submission && !slot.canReplace && (
                        <div className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-[var(--bt-surface-muted)] text-xs font-medium text-[var(--bt-text-muted)] inline-flex items-center justify-center gap-1.5">
                          <Lock className="w-3.5 h-3.5 shrink-0" />
                          <span>Batas waktu selesai · File terkunci</span>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

      {/* Upload / Replace Modal */}
      {activeSlot && (
        <div
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-slate-950/50 backdrop-blur-sm md:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Unggah Tugas PDF"
        >
          <div className="w-full max-w-lg bg-white rounded-t-3xl md:rounded-3xl p-6 md:p-7 border border-[var(--bt-border)] max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <p className="text-xs font-medium text-[var(--bt-text-muted)]">
                  {courseMap.get(activeSlot.courseId)?.code} · {formatSlotLabel(activeSlot)}
                </p>
                <h3 className="text-lg font-bold text-[var(--bt-text)] mt-0.5">{activeSlot.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveSlot(null)}
                aria-label="Tutup form unggah"
                className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[var(--bt-text-muted)] hover:bg-[var(--bt-surface-muted)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {activeSlot.isPastDeadline && !activeSlot.submission && (
              <div className="mb-4 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs font-medium text-amber-900">
                Batas waktu ({formatIndonesianDateTime(activeSlot.deadline)}) telah lewat. Pengumpulan tetap diterima namun akan tercatat berstatus Terlambat.
              </div>
            )}

            {uploadError && (
              <div role="alert" className="mb-4 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-sm text-rose-800">
                {uploadError}
              </div>
            )}

            <form onSubmit={handleUploadSubmit} className="space-y-5">
              <div>
                <p className="text-sm font-semibold text-[var(--bt-text)] mb-2">Jenis Pengumpulan</p>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setSubmissionType('individu')}
                    className={`min-h-[48px] px-4 py-2.5 rounded-xl border text-sm font-semibold transition-all ${
                      submissionType === 'individu'
                        ? 'border-[var(--bt-accent)] bg-[var(--bt-accent-soft)] text-[var(--bt-accent-text)]'
                        : 'border-[var(--bt-border)] bg-white text-[var(--bt-text-muted)]'
                    }`}
                  >
                    Individu
                  </button>
                  <button
                    type="button"
                    disabled={!activeSlot.allowGroup || !activeSlot.myGroupForSlot}
                    onClick={() => setSubmissionType('kelompok')}
                    className={`min-h-[48px] px-4 py-2.5 rounded-xl border text-sm font-semibold transition-all disabled:opacity-45 ${
                      submissionType === 'kelompok'
                        ? 'border-[var(--bt-accent)] bg-[var(--bt-accent-soft)] text-[var(--bt-accent-text)]'
                        : 'border-[var(--bt-border)] bg-white text-[var(--bt-text-muted)]'
                    }`}
                  >
                    {activeSlot.myGroupForSlot
                      ? `Kelompok (${activeSlot.myGroupForSlot} · Sesi ${activeSlot.sessionNumber})`
                      : 'Kelompok'}
                  </button>
                </div>
              </div>

              <div>
                <label htmlFor="pdf-file-input" className="block text-sm font-semibold text-[var(--bt-text)] mb-2">
                  Pilih Berkas PDF (Maks. 10 MB)
                </label>
                <label
                  htmlFor="pdf-file-input"
                  className="flex flex-col items-center justify-center gap-2 p-6 rounded-2xl border-2 border-dashed border-[var(--bt-border)] bg-[var(--bt-surface-muted)] hover:bg-white cursor-pointer text-center transition-colors"
                >
                  <UploadCloud className="w-8 h-8" style={{ color: 'var(--bt-accent)' }} />
                  {selectedFile ? (
                    <div>
                      <p className="text-sm font-bold text-[var(--bt-text)] break-all">{selectedFile.name}</p>
                      <p className="text-xs font-mono tabular-nums text-[var(--bt-text-muted)] mt-0.5">
                        {formatFileSize(selectedFile.size)} · Ketuk untuk mengganti pilihan
                      </p>
                    </div>
                  ) : (
                    <div>
                      <p className="text-sm font-semibold text-[var(--bt-text)]">Ketuk untuk memilih file PDF</p>
                      <p className="text-xs text-[var(--bt-text-muted)] mt-0.5">Format wajib .pdf, ukuran maksimal 10 MB</p>
                    </div>
                  )}
                  <input
                    id="pdf-file-input"
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
                    className="sr-only"
                  />
                </label>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveSlot(null)}
                  className="min-h-[48px] px-5 py-3 rounded-xl border border-[var(--bt-border)] text-sm font-semibold text-[var(--bt-text)] hover:bg-[var(--bt-surface-muted)]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={uploading || !selectedFile}
                  className="flex-1 min-h-[48px] px-5 py-3 rounded-xl text-sm font-semibold text-white disabled:opacity-50"
                  style={{ backgroundColor: 'var(--bt-accent)' }}
                >
                  {uploading
                    ? 'Mengunggah PDF...'
                    : activeSlot.submission
                      ? 'Simpan Pengganti PDF'
                      : 'Kumpulkan Sekarang'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {pjSlotModal && (
        <div
          className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-slate-950/50 backdrop-blur-sm md:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={pjSlotModal.mode === 'create' ? 'Tambah Folder Tugas' : 'Edit Nama Tugas & Deadline'}
        >
          <div className="w-full max-w-md bg-white rounded-t-3xl md:rounded-3xl p-6 border border-[var(--bt-border)] space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-lg font-bold text-[var(--bt-text)]">
                {pjSlotModal.mode === 'create' ? 'Tambah Folder Tugas Baru' : 'Edit Nama Tugas & Deadline'}
              </h3>
              <button
                type="button"
                onClick={() => setPjSlotModal(null)}
                aria-label="Tutup modal edit tugas"
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[var(--bt-text-muted)] hover:bg-[var(--bt-surface-muted)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {pjSlotError && (
              <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
                {pjSlotError}
              </div>
            )}

            <form onSubmit={handlePjSlotModalSubmit} className="space-y-3.5">
              {pjSlotModal.category === 'Tugas' && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[var(--bt-text-muted)] mb-1">
                      Pertemuan ke-
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={16}
                      required
                      value={pjSlotModal.meetingNumber}
                      onChange={(e) =>
                        setPjSlotModal((prev) => (prev ? { ...prev, meetingNumber: e.target.value } : null))
                      }
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[var(--bt-border)] bg-[var(--bt-surface-muted)] font-mono text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[var(--bt-text-muted)] mb-1">
                      Folder Tugas
                    </label>
                    <select
                      value={pjSlotModal.allowGroup ? 'kelompok' : 'individu'}
                      onChange={(e) =>
                        setPjSlotModal((prev) =>
                          prev ? { ...prev, allowGroup: e.target.value === 'kelompok' } : null
                        )
                      }
                      className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[var(--bt-border)] bg-[var(--bt-surface-muted)] text-sm font-semibold"
                    >
                      <option value="individu">Individu</option>
                      <option value="kelompok">Kelompok</option>
                    </select>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[var(--bt-text-muted)] mb-1">
                  Nama Tugas
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={200}
                  value={pjSlotModal.title}
                  onChange={(e) =>
                    setPjSlotModal((prev) => (prev ? { ...prev, title: e.target.value } : null))
                  }
                  placeholder="Contoh: Makalah Analisis Materi Pertemuan 1"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] bg-[var(--bt-surface-muted)] text-sm font-medium"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[var(--bt-text-muted)] mb-1">
                  Deadline
                </label>
                <input
                  type="datetime-local"
                  required
                  value={pjSlotModal.deadline}
                  onChange={(e) =>
                    setPjSlotModal((prev) => (prev ? { ...prev, deadline: e.target.value } : null))
                  }
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] bg-[var(--bt-surface-muted)] font-mono text-sm"
                />
              </div>

              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setPjSlotModal(null)}
                  className="min-h-[46px] px-4 py-2 rounded-xl border border-[var(--bt-border)] text-sm font-semibold text-[var(--bt-text)]"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={pjSlotSaving}
                  className="flex-1 min-h-[46px] px-4 py-2 rounded-xl text-sm font-semibold text-white disabled:opacity-60"
                  style={{ backgroundColor: 'var(--bt-accent)' }}
                >
                  {pjSlotSaving ? 'Menyimpan...' : 'Simpan'}
                </button>
              </div>
            </form>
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
