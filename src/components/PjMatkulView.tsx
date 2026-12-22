import {
  AlertCircle,
  CalendarClock,
  Check,
  DoorOpen,
  Eye,
  FileText,
  FileUp,
  Plus,
  Presentation,
  Trash2,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiRequest, formatIndonesianDateTime, toLocalDateTimeInputValue } from '../lib/api';
import type { PjCourseDetail, PjCoursesResponse } from '../types';
import { PdfPreviewModal, type PreviewableSubmission } from './PdfPreviewModal';

interface PjMatkulViewProps {
  onCourseDataUpdated?: () => void;
}

export function PjMatkulView({ onCourseDataUpdated }: PjMatkulViewProps) {
  const [courses, setCourses] = useState<PjCourseDetail[]>([]);
  const [allStudents, setAllStudents] = useState<{ id: number; nim: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [draftTitles, setDraftTitles] = useState<Record<number, string>>({});
  const [draftMeetings, setDraftMeetings] = useState<Record<number, string>>({});
  const [draftAllowGroup, setDraftAllowGroup] = useState<Record<number, boolean>>({});
  const [draftDeadlines, setDraftDeadlines] = useState<Record<number, string>>({});
  const [draftRooms, setDraftRooms] = useState<Record<string, string>>({});
  const [savingSlotId, setSavingSlotId] = useState<number | null>(null);
  const [deletingSlotId, setDeletingSlotId] = useState<number | null>(null);
  const [savingRoomKey, setSavingRoomKey] = useState<string | null>(null);
  const [uploadingCourseId, setUploadingCourseId] = useState<number | null>(null);
  const [previewItem, setPreviewItem] = useState<PreviewableSubmission | null>(null);

  // Add new Tugas folder form state per course
  const [newTugasMeeting, setNewTugasMeeting] = useState<string>('1');
  const [newTugasTitle, setNewTugasTitle] = useState<string>('');
  const [newTugasAllowGroup, setNewTugasAllowGroup] = useState<boolean>(false);
  const [newTugasDeadline, setNewTugasDeadline] = useState<string>(() =>
    toLocalDateTimeInputValue(new Date(Date.now() + 7 * 86400000).toISOString())
  );
  const [creatingTugasCourseId, setCreatingTugasCourseId] = useState<number | null>(null);

  // Catatan state per course
  const [noteType, setNoteType] = useState<'absensi' | 'catatan'>('absensi');
  const [noteMeeting, setNoteMeeting] = useState<string>('1');
  const [selectedAbsentIds, setSelectedAbsentIds] = useState<number[]>([]);
  const [noteContent, setNoteContent] = useState<string>('');
  const [savingNoteCourseId, setSavingNoteCourseId] = useState<number | null>(null);

  // Presentation schedule form state
  const [presMeeting, setPresMeeting] = useState<string>('3');
  const [presSession, setPresSession] = useState<1 | 2>(1);
  const [presGroup, setPresGroup] = useState<string>('Kelompok 1');
  const [presTopic, setPresTopic] = useState<string>('');
  const [presDate, setPresDate] = useState<string>(() =>
    toLocalDateTimeInputValue(new Date(Date.now() + 3 * 86400000).toISOString())
  );
  const [savingPresCourseId, setSavingPresCourseId] = useState<number | null>(null);

  async function loadPjCourses() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<PjCoursesResponse>('/api/pj/courses');
      setCourses(res.courses);
      setAllStudents(res.allStudents);

      const nextTitles: Record<number, string> = {};
      const nextMeetings: Record<number, string> = {};
      const nextAllowGroup: Record<number, boolean> = {};
      const nextDrafts: Record<number, string> = {};
      const nextRooms: Record<string, string> = {};
      for (const c of res.courses) {
        for (const s of c.slots) {
          nextTitles[s.id] = s.title;
          nextMeetings[s.id] = s.meetingNumber ? String(s.meetingNumber) : '1';
          nextAllowGroup[s.id] = Boolean(s.allowGroup);
          nextDrafts[s.id] = toLocalDateTimeInputValue(s.deadline);
        }
        if (c.schedules.length > 0) {
          for (const sc of c.schedules) {
            nextRooms[`sched_${sc.id}`] = sc.room;
          }
        } else {
          nextRooms[`course_${c.id}`] = '';
        }
      }
      setDraftTitles(nextTitles);
      setDraftMeetings(nextMeetings);
      setDraftAllowGroup(nextAllowGroup);
      setDraftDeadlines(nextDrafts);
      setDraftRooms(nextRooms);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat mata kuliah tanggung jawab Anda.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadPjCourses();
  }, []);

  async function handleRpsUpload(courseId: number, file: File | null) {
    if (!file) return;
    setError(null);
    setFeedback(null);
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      setError('File RPS harus berformat PDF.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError('Ukuran file RPS maksimal 10 MB.');
      return;
    }

    setUploadingCourseId(courseId);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiRequest<{ message: string }>(`/api/pj/courses/${courseId}/rps`, {
        method: 'POST',
        body: fd,
      });
      setFeedback(res.message);
      await loadPjCourses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengunggah RPS.');
    } finally {
      setUploadingCourseId(null);
    }
  }

  async function handleSaveSlot(slotId: number, category: 'Tugas' | 'UTS' | 'UAS') {
    const titleVal = (draftTitles[slotId] || '').trim();
    const deadlineVal = draftDeadlines[slotId];
    const meetingVal = Number(draftMeetings[slotId] || 1);
    const allowGroupVal = Boolean(draftAllowGroup[slotId]);

    if (titleVal.length < 2) {
      setError('Nama tugas minimal 2 karakter.');
      return;
    }
    if (!deadlineVal) {
      setError('Deadline wajib diisi.');
      return;
    }
    if (category === 'Tugas' && (!Number.isInteger(meetingVal) || meetingVal < 1 || meetingVal > 16)) {
      setError('Nomor pertemuan tugas harus 1 hingga 16.');
      return;
    }

    setSavingSlotId(slotId);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{ message: string }>(`/api/pj/slots/${slotId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          title: titleVal,
          deadline: new Date(deadlineVal).toISOString(),
          allowGroup: allowGroupVal,
          ...(category === 'Tugas' ? { meetingNumber: meetingVal } : {}),
        }),
      });
      setFeedback(res.message);
      await loadPjCourses();
      onCourseDataUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui folder tugas & deadline.');
    } finally {
      setSavingSlotId(null);
    }
  }

  async function handleCreateTugasSlot(e: React.FormEvent, courseId: number) {
    e.preventDefault();
    const titleVal = newTugasTitle.trim();
    const meetingVal = Number(newTugasMeeting);
    if (titleVal.length < 2) {
      setError('Nama tugas minimal 2 karakter.');
      return;
    }
    if (!Number.isInteger(meetingVal) || meetingVal < 1 || meetingVal > 16) {
      setError('Nomor pertemuan harus 1 hingga 16.');
      return;
    }
    if (!newTugasDeadline) {
      setError('Deadline tugas wajib diisi.');
      return;
    }

    setCreatingTugasCourseId(courseId);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{ message: string }>(`/api/pj/courses/${courseId}/slots`, {
        method: 'POST',
        body: JSON.stringify({
          meetingNumber: meetingVal,
          title: titleVal,
          allowGroup: newTugasAllowGroup,
          deadline: new Date(newTugasDeadline).toISOString(),
        }),
      });
      setFeedback(res.message);
      setNewTugasTitle('');
      setNewTugasMeeting(String(Math.min(16, meetingVal + 1)));
      await loadPjCourses();
      onCourseDataUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambahkan folder tugas.');
    } finally {
      setCreatingTugasCourseId(null);
    }
  }

  async function handleDeleteTugasSlot(slotId: number) {
    setDeletingSlotId(slotId);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{ message: string }>(`/api/pj/slots/${slotId}`, {
        method: 'DELETE',
      });
      setFeedback(res.message);
      await loadPjCourses();
      onCourseDataUpdated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus folder tugas.');
    } finally {
      setDeletingSlotId(null);
    }
  }

  async function handleSaveRoom(courseId: number, scheduleId?: number) {
    const key = scheduleId ? `sched_${scheduleId}` : `course_${courseId}`;
    const room = (draftRooms[key] || '').trim();
    if (!room) {
      setError('Nama ruang kelas tidak boleh kosong.');
      return;
    }
    setSavingRoomKey(key);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{ message: string }>(`/api/pj/courses/${courseId}/room`, {
        method: 'PATCH',
        body: JSON.stringify({ scheduleId, room }),
      });
      setFeedback(res.message);
      await loadPjCourses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui ruang kelas.');
    } finally {
      setSavingRoomKey(null);
    }
  }

  async function handleAddNote(e: React.FormEvent, courseId: number) {
    e.preventDefault();
    if (!noteContent.trim()) {
      setError('Isi catatan wajib diisi.');
      return;
    }
    setSavingNoteCourseId(courseId);
    setError(null);
    setFeedback(null);

    const absentNames =
      noteType === 'absensi'
        ? allStudents
            .filter((st) => selectedAbsentIds.includes(st.id))
            .map((st) => st.name)
            .join(', ')
        : '';

    try {
      const res = await apiRequest<{ message: string }>(`/api/pj/courses/${courseId}/notes`, {
        method: 'POST',
        body: JSON.stringify({
          noteType,
          meetingNumber: noteMeeting ? Number(noteMeeting) : null,
          absentStudentNames: absentNames,
          content: noteContent.trim(),
        }),
      });
      setFeedback(res.message);
      setNoteContent('');
      setSelectedAbsentIds([]);
      await loadPjCourses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan catatan.');
    } finally {
      setSavingNoteCourseId(null);
    }
  }

  async function handleDeleteNote(courseId: number, noteId: number) {
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{ message: string }>(`/api/pj/courses/${courseId}/notes/${noteId}`, {
        method: 'DELETE',
      });
      setFeedback(res.message);
      await loadPjCourses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus catatan.');
    }
  }

  async function handleAddPresentation(e: React.FormEvent, courseId: number) {
    e.preventDefault();
    setSavingPresCourseId(courseId);
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{ message: string }>(`/api/pj/courses/${courseId}/presentations`, {
        method: 'POST',
        body: JSON.stringify({
          meetingNumber: Number(presMeeting),
          sessionNumber: presSession,
          groupName: presGroup,
          topic: presTopic,
          presentationDate: new Date(presDate).toISOString(),
        }),
      });
      setFeedback(res.message);
      setPresTopic('');
      await loadPjCourses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambah jadwal presentasi.');
    } finally {
      setSavingPresCourseId(null);
    }
  }

  async function handleDeletePresentation(courseId: number, presId: number) {
    setError(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{ message: string }>(`/api/pj/courses/${courseId}/presentations/${presId}`, {
        method: 'DELETE',
      });
      setFeedback(res.message);
      await loadPjCourses();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus jadwal presentasi.');
    }
  }

  function toggleAbsentStudent(id: number) {
    setSelectedAbsentIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  if (loading) {
    return <div className="h-64 rounded-2xl bg-white border border-[var(--bt-border)] animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-[var(--bt-text-muted)]">Penanggung Jawab Mata Kuliah · MPI 3B</p>
        <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-[var(--bt-text)] mt-1">
          Kelola RPS, Ruang Kelas, Nama Tugas, Deadline & Catatan
        </h2>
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

      {courses.map((course) => (
        <section key={course.id} className="p-5 md:p-6 rounded-3xl bg-white border border-[var(--bt-border)] space-y-8">
          {/* 1. Course Header + RPS Upload */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-[var(--bt-border)]">
            <div>
              <p className="text-xs font-medium text-[var(--bt-text-muted)]">
                {course.code} · {course.lecturerName}
              </p>
              <h3 className="text-xl font-bold text-[var(--bt-text)] mt-0.5">{course.name}</h3>
              <p className="text-xs text-[var(--bt-text-muted)] mt-1">
                Status RPS: {course.hasRps ? course.rpsOriginalName : 'Belum diunggah'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {course.hasRps && (
                <button
                  type="button"
                  onClick={() =>
                    setPreviewItem({
                      submissionId: course.id,
                      customUrl: `/api/courses/${course.id}/rps/file`,
                      customDownloadUrl: `/api/courses/${course.id}/rps/file?download=1`,
                      title: `RPS — ${course.code} ${course.name}`,
                      subtitle: course.lecturerName,
                      originalFilename: course.rpsOriginalName || `RPS_${course.code}.pdf`,
                    })
                  }
                  className="min-h-[46px] px-4 py-2.5 rounded-xl border border-[var(--bt-border)] bg-white hover:bg-[var(--bt-surface-muted)] text-sm font-semibold text-[var(--bt-text)] inline-flex items-center gap-2"
                >
                  <Eye className="w-4 h-4" />
                  <span>Lihat RPS</span>
                </button>
              )}

              <label
                className="min-h-[46px] px-5 py-2.5 rounded-xl text-sm font-semibold text-white inline-flex items-center gap-2 cursor-pointer"
                style={{ backgroundColor: 'var(--bt-accent)' }}
              >
                <FileUp className="w-4 h-4" />
                <span>
                  {uploadingCourseId === course.id
                    ? 'Mengunggah...'
                    : course.hasRps
                      ? 'Ganti File RPS (PDF)'
                      : 'Unggah RPS (PDF)'}
                </span>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  disabled={uploadingCourseId === course.id}
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    handleRpsUpload(course.id, f);
                    e.target.value = '';
                  }}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          {/* 2. Edit Ruang Kelas */}
          <div className="space-y-3">
            <h4 className="text-sm font-bold text-[var(--bt-text)] flex items-center gap-2">
              <DoorOpen className="w-4 h-4" style={{ color: 'var(--bt-accent)' }} />
              <span>Edit Ruang Kelas ({course.code})</span>
            </h4>

            {course.schedules.length === 0 ? (
              <div className="p-4 rounded-2xl bg-[var(--bt-surface-muted)] border border-[var(--bt-border)] flex flex-col sm:flex-row sm:items-center gap-3">
                <input
                  type="text"
                  placeholder="Masukkan ruang kelas (contoh: Gedung MPI R.202)"
                  value={draftRooms[`course_${course.id}`] ?? ''}
                  onChange={(e) =>
                    setDraftRooms((prev) => ({ ...prev, [`course_${course.id}`]: e.target.value }))
                  }
                  className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] bg-white text-sm"
                />
                <button
                  type="button"
                  disabled={savingRoomKey === `course_${course.id}`}
                  onClick={() => handleSaveRoom(course.id)}
                  className="min-h-[44px] px-5 py-2 rounded-xl text-sm font-semibold text-white inline-flex items-center justify-center gap-1.5"
                  style={{ backgroundColor: 'var(--bt-accent)' }}
                >
                  <Check className="w-4 h-4" />
                  <span>Simpan Ruang</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2.5">
                {course.schedules.map((sc) => {
                  const key = `sched_${sc.id}`;
                  return (
                    <div
                      key={sc.id}
                      className="p-4 rounded-2xl bg-[var(--bt-surface-muted)] border border-[var(--bt-border)] flex flex-col md:flex-row md:items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-xs font-semibold" style={{ color: 'var(--bt-accent-text)' }}>
                          {sc.dayOfWeek} · <span className="font-mono tabular-nums">{sc.startTime}–{sc.endTime}</span>
                        </p>
                        <p className="text-xs text-[var(--bt-text-muted)] mt-0.5">
                          Ruang saat ini: {sc.room || 'Belum ditentukan'}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          aria-label={`Ruang kelas ${sc.dayOfWeek}`}
                          value={draftRooms[key] ?? ''}
                          onChange={(e) => setDraftRooms((prev) => ({ ...prev, [key]: e.target.value }))}
                          placeholder="Contoh: Gedung Tarbiyah R.201"
                          className="min-h-[44px] sm:w-64 px-3.5 py-2 rounded-xl border border-[var(--bt-border)] bg-white text-sm"
                        />
                        <button
                          type="button"
                          disabled={savingRoomKey === key}
                          onClick={() => handleSaveRoom(course.id, sc.id)}
                          className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold text-white inline-flex items-center gap-1.5 disabled:opacity-60"
                          style={{ backgroundColor: 'var(--bt-accent)' }}
                        >
                          <Check className="w-4 h-4" />
                          <span>{savingRoomKey === key ? 'Menyimpan...' : 'Simpan Ruang'}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* 3. Daftar Mahasiswa Belum Mengumpulkan (Tugas / UTS / UAS) */}
          <div className="space-y-3 pt-4 border-t border-[var(--bt-border)]">
            <h4 className="text-sm font-bold text-[var(--bt-text)] flex items-center gap-2">
              <AlertCircle className="w-4 h-4" style={{ color: 'var(--bt-accent)' }} />
              <span>Mahasiswa Belum Mengumpulkan (Tugas / UTS / UAS)</span>
            </h4>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {course.unsubmittedBySlot.map((slot) => {
                const slotLabel =
                  slot.category === 'UTS'
                    ? `Pertemuan ${slot.meetingNumber ?? 8} · UTS`
                    : slot.category === 'UAS'
                      ? `Pertemuan ${slot.meetingNumber ?? 16} · UAS`
                      : `Pertemuan ${slot.meetingNumber}`;
                return (
                  <div
                    key={slot.slotId}
                    className="p-4 rounded-2xl border border-[var(--bt-border)] bg-[var(--bt-surface-muted)] space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[var(--bt-text-muted)]">{slotLabel}</p>
                        <p className="text-sm font-bold text-[var(--bt-text)] truncate">{slot.title}</p>
                      </div>
                      <span
                        className={`text-xs font-mono tabular-nums font-bold shrink-0 ${
                          slot.unsubmittedStudents.length > 0 ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        {slot.unsubmittedStudents.length} belum
                      </span>
                    </div>

                    {slot.unsubmittedStudents.length === 0 ? (
                      <p className="text-xs font-medium text-emerald-700">Semua mahasiswa sudah mengumpulkan.</p>
                    ) : (
                      <ul className="space-y-1 text-xs pt-2 border-t border-[var(--bt-border)]">
                        {slot.unsubmittedStudents.map((st) => (
                          <li key={st.studentId} className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[var(--bt-text)] truncate">{st.name}</span>
                            <span className="font-mono tabular-nums text-[var(--bt-text-muted)] shrink-0">
                              {st.nim}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 4. Task Title & Deadline Editor + Create Tugas Folder */}
          <div className="space-y-4 pt-4 border-t border-[var(--bt-border)]">
            <h4 className="text-sm font-bold text-[var(--bt-text)] flex items-center gap-2">
              <CalendarClock className="w-4 h-4" style={{ color: 'var(--bt-accent)' }} />
              <span>Kelola Folder Tugas, UTS & UAS (Nama Tugas, Jenis & Deadline)</span>
            </h4>

            {/* Tambah Folder Tugas Baru */}
            <form
              onSubmit={(e) => handleCreateTugasSlot(e, course.id)}
              className="p-4 rounded-2xl bg-[var(--bt-surface-muted)] border border-[var(--bt-border)] space-y-3"
            >
              <p className="text-xs font-bold text-[var(--bt-text)]">Tambah Folder Tugas Baru (Pertemuan)</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-end">
                <div className="lg:col-span-2">
                  <label className="block text-xs font-semibold text-[var(--bt-text-muted)] mb-1">
                    Pertemuan
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={16}
                    required
                    value={newTugasMeeting}
                    onChange={(e) => setNewTugasMeeting(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[var(--bt-border)] bg-white font-mono text-sm"
                  />
                </div>
                <div className="lg:col-span-2">
                  <label className="block text-xs font-semibold text-[var(--bt-text-muted)] mb-1">
                    Folder Tugas
                  </label>
                  <select
                    value={newTugasAllowGroup ? 'kelompok' : 'individu'}
                    onChange={(e) => setNewTugasAllowGroup(e.target.value === 'kelompok')}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[var(--bt-border)] bg-white text-sm font-semibold"
                  >
                    <option value="individu">Individu</option>
                    <option value="kelompok">Kelompok</option>
                  </select>
                </div>
                <div className="sm:col-span-2 lg:col-span-4">
                  <label className="block text-xs font-semibold text-[var(--bt-text-muted)] mb-1">
                    Nama Tugas
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={200}
                    value={newTugasTitle}
                    onChange={(e) => setNewTugasTitle(e.target.value)}
                    placeholder="Contoh: Makalah Pertemuan 1"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] bg-white text-sm"
                  />
                </div>
                <div className="lg:col-span-2">
                  <label className="block text-xs font-semibold text-[var(--bt-text-muted)] mb-1">
                    Deadline
                  </label>
                  <input
                    type="datetime-local"
                    required
                    value={newTugasDeadline}
                    onChange={(e) => setNewTugasDeadline(e.target.value)}
                    className="w-full min-h-[44px] px-2.5 py-2 rounded-xl border border-[var(--bt-border)] bg-white font-mono text-xs"
                  />
                </div>
                <div className="lg:col-span-2">
                  <button
                    type="submit"
                    disabled={creatingTugasCourseId === course.id}
                    className="w-full min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold text-white inline-flex items-center justify-center gap-1.5 whitespace-nowrap disabled:opacity-60"
                    style={{ backgroundColor: 'var(--bt-accent)' }}
                  >
                    <Plus className="w-4 h-4" />
                    <span>{creatingTugasCourseId === course.id ? 'Menambah...' : 'Tambah Tugas'}</span>
                  </button>
                </div>
              </div>
            </form>

            {course.slots.filter((s) => s.category === 'Tugas').length === 0 && (
              <p className="text-xs font-medium text-[var(--bt-text-muted)]">
                Belum ada folder Tugas (Pertemuan) pada mata kuliah ini. Gunakan form di atas untuk menambahkan folder Tugas Individu atau Tugas Kelompok.
              </p>
            )}

            <div className="divide-y divide-[var(--bt-border)]">
              {course.slots.map((slot) => {
                const label =
                  slot.category === 'UTS'
                    ? `Pertemuan ${slot.meetingNumber ?? 8} · UTS`
                    : slot.category === 'UAS'
                      ? `Pertemuan ${slot.meetingNumber ?? 16} · UAS`
                      : `Tugas · Pertemuan ${slot.meetingNumber} · ${slot.allowGroup ? 'Kelompok' : 'Individu'}`;
                return (
                  <form
                    key={slot.id}
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleSaveSlot(slot.id, slot.category);
                    }}
                    className="py-4 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--bt-text-muted)]">
                      <span className="font-semibold" style={{ color: 'var(--bt-accent-text)' }}>
                        {label}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        Deadline saat ini: {formatIndonesianDateTime(slot.deadline)}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-end">
                      {slot.category === 'Tugas' && (
                        <div className="lg:col-span-1">
                          <label
                            htmlFor={`pj-meeting-${slot.id}`}
                            className="block text-xs font-semibold text-[var(--bt-text-muted)] mb-1"
                          >
                            Pert.
                          </label>
                          <input
                            id={`pj-meeting-${slot.id}`}
                            type="number"
                            min={1}
                            max={16}
                            required
                            value={draftMeetings[slot.id] ?? '1'}
                            onChange={(e) =>
                              setDraftMeetings((prev) => ({ ...prev, [slot.id]: e.target.value }))
                            }
                            className="w-full min-h-[44px] px-2.5 py-2 rounded-xl border border-[var(--bt-border)] bg-[var(--bt-surface-muted)] text-sm font-mono tabular-nums text-[var(--bt-text)]"
                          />
                        </div>
                      )}

                      <div className={slot.category === 'Tugas' ? 'lg:col-span-2' : 'lg:col-span-2'}>
                        <label
                          htmlFor={`pj-type-${slot.id}`}
                          className="block text-xs font-semibold text-[var(--bt-text-muted)] mb-1"
                        >
                          Jenis
                        </label>
                        <select
                          id={`pj-type-${slot.id}`}
                          value={draftAllowGroup[slot.id] ? 'kelompok' : 'individu'}
                          onChange={(e) =>
                            setDraftAllowGroup((prev) => ({
                              ...prev,
                              [slot.id]: e.target.value === 'kelompok',
                            }))
                          }
                          className="w-full min-h-[44px] px-2.5 py-2 rounded-xl border border-[var(--bt-border)] bg-[var(--bt-surface-muted)] text-sm font-medium text-[var(--bt-text)]"
                        >
                          <option value="individu">Individu</option>
                          <option value="kelompok">Kelompok</option>
                        </select>
                      </div>

                      <div className={slot.category === 'Tugas' ? 'sm:col-span-2 lg:col-span-4' : 'sm:col-span-2 lg:col-span-5'}>
                        <label
                          htmlFor={`pj-title-${slot.id}`}
                          className="block text-xs font-semibold text-[var(--bt-text-muted)] mb-1"
                        >
                          Nama Tugas
                        </label>
                        <input
                          id={`pj-title-${slot.id}`}
                          type="text"
                          required
                          minLength={2}
                          maxLength={200}
                          value={draftTitles[slot.id] ?? ''}
                          onChange={(e) =>
                            setDraftTitles((prev) => ({ ...prev, [slot.id]: e.target.value }))
                          }
                          placeholder="Masukkan nama tugas..."
                          className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] bg-[var(--bt-surface-muted)] text-sm font-medium text-[var(--bt-text)]"
                        />
                      </div>

                      <div className="lg:col-span-3">
                        <label
                          htmlFor={`pj-deadline-${slot.id}`}
                          className="block text-xs font-semibold text-[var(--bt-text-muted)] mb-1"
                        >
                          Deadline
                        </label>
                        <input
                          id={`pj-deadline-${slot.id}`}
                          type="datetime-local"
                          required
                          value={draftDeadlines[slot.id] || ''}
                          onChange={(e) =>
                            setDraftDeadlines((prev) => ({ ...prev, [slot.id]: e.target.value }))
                          }
                          className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-[var(--bt-border)] bg-[var(--bt-surface-muted)] text-sm font-mono tabular-nums text-[var(--bt-text)]"
                        />
                      </div>

                      <div className="lg:col-span-2 flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={savingSlotId === slot.id}
                          className="flex-1 min-h-[44px] px-3.5 py-2 rounded-xl text-sm font-semibold text-white inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-60"
                          style={{ backgroundColor: 'var(--bt-accent)' }}
                        >
                          <Check className="w-4 h-4" />
                          <span>{savingSlotId === slot.id ? 'Menyimpan...' : 'Simpan'}</span>
                        </button>

                        {slot.category === 'Tugas' && (
                          <button
                            type="button"
                            disabled={deletingSlotId === slot.id}
                            onClick={() => handleDeleteTugasSlot(slot.id)}
                            aria-label={`Hapus folder ${slot.title}`}
                            title="Hapus folder tugas ini"
                            className="min-w-[44px] min-h-[44px] rounded-xl border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 flex items-center justify-center shrink-0 disabled:opacity-60"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </form>
                );
              })}
            </div>
          </div>

          {/* 5. Catatan Ketidakhadiran & Perkuliahan */}
          <div className="space-y-4 pt-4 border-t border-[var(--bt-border)]">
            <h4 className="text-sm font-bold text-[var(--bt-text)] flex items-center gap-2">
              <FileText className="w-4 h-4" style={{ color: 'var(--bt-accent)' }} />
              <span>Catatan Mata Kuliah & Ketidakhadiran Mahasiswa</span>
            </h4>

            <form
              onSubmit={(e) => handleAddNote(e, course.id)}
              className="p-4 rounded-2xl bg-[var(--bt-surface-muted)] border border-[var(--bt-border)] space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[var(--bt-text-muted)] mb-1">Jenis Catatan</label>
                  <select
                    value={noteType}
                    onChange={(e) => setNoteType(e.target.value === 'catatan' ? 'catatan' : 'absensi')}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] bg-white text-sm font-semibold"
                  >
                    <option value="absensi">Ketidakhadiran Mahasiswa</option>
                    <option value="catatan">Catatan Perkuliahan Lainnya</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[var(--bt-text-muted)] mb-1">Pertemuan ke-</label>
                  <input
                    type="number"
                    min={1}
                    max={16}
                    value={noteMeeting}
                    onChange={(e) => setNoteMeeting(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] bg-white font-mono text-sm"
                  />
                </div>
              </div>

              {noteType === 'absensi' && allStudents.length > 0 && (
                <div>
                  <p className="text-xs font-semibold text-[var(--bt-text-muted)] mb-1.5">
                    Pilih Mahasiswa yang Tidak Hadir (opsional):
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 max-h-40 overflow-y-auto p-2.5 rounded-xl bg-white border border-[var(--bt-border)]">
                    {allStudents.map((st) => {
                      const checked = selectedAbsentIds.includes(st.id);
                      return (
                        <label
                          key={st.id}
                          className="flex items-center gap-2 text-xs font-medium text-[var(--bt-text)] cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleAbsentStudent(st.id)}
                            className="w-4 h-4 rounded"
                          />
                          <span className="truncate">{st.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[var(--bt-text-muted)] mb-1">
                  Keterangan / Isi Catatan
                </label>
                <textarea
                  rows={2}
                  required
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  placeholder="Contoh: Sakit dengan surat dokter, atau catatan materi & arahan dosen untuk minggu depan..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--bt-border)] bg-white text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={savingNoteCourseId === course.id}
                className="min-h-[44px] px-5 py-2 rounded-xl text-sm font-semibold text-white inline-flex items-center gap-1.5 disabled:opacity-60"
                style={{ backgroundColor: 'var(--bt-accent)' }}
              >
                <Plus className="w-4 h-4" />
                <span>{savingNoteCourseId === course.id ? 'Menyimpan...' : 'Simpan Catatan'}</span>
              </button>
            </form>

            {course.notes.length === 0 ? (
              <p className="text-xs text-[var(--bt-text-muted)]">Belum ada catatan tersimpan untuk mata kuliah ini.</p>
            ) : (
              <div className="divide-y divide-[var(--bt-border)]">
                {course.notes.map((n) => (
                  <div key={n.id} className="py-3 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold" style={{ color: 'var(--bt-accent-text)' }}>
                        {n.noteType === 'absensi' ? 'Ketidakhadiran' : 'Catatan Perkuliahan'}
                        {n.meetingNumber ? ` · Pertemuan ${n.meetingNumber}` : ''} ·{' '}
                        <span className="font-mono tabular-nums text-[var(--bt-text-muted)]">
                          {formatIndonesianDateTime(n.createdAt)}
                        </span>
                      </p>
                      {n.absentStudentNames && (
                        <p className="text-sm font-bold text-rose-800 mt-0.5">
                          Tidak hadir: {n.absentStudentNames}
                        </p>
                      )}
                      <p className="text-sm text-[var(--bt-text)] mt-0.5">{n.content}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteNote(course.id, n.id)}
                      aria-label="Hapus catatan"
                      className="min-w-[38px] min-h-[38px] rounded-xl text-rose-700 hover:bg-rose-50 flex items-center justify-center shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 6. Jadwal Presentasi Mingguan (Feeds Dashboard Reminder) */}
          <div className="space-y-4 pt-4 border-t border-[var(--bt-border)]">
            <h4 className="text-sm font-bold text-[var(--bt-text)] flex items-center gap-2">
              <Presentation className="w-4 h-4" style={{ color: 'var(--bt-accent)' }} />
              <span>Jadwal Presentasi Mingguan Kelompok</span>
            </h4>

            <form
              onSubmit={(e) => handleAddPresentation(e, course.id)}
              className="p-4 rounded-2xl bg-[var(--bt-surface-muted)] border border-[var(--bt-border)] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5"
            >
              <input
                type="number"
                min={1}
                max={16}
                required
                value={presMeeting}
                onChange={(e) => setPresMeeting(e.target.value)}
                placeholder="Pertemuan ke-"
                aria-label="Pertemuan presentasi"
                className="min-h-[44px] px-3 py-2 rounded-xl border border-[var(--bt-border)] bg-white font-mono text-sm"
              />
              <select
                value={presSession}
                onChange={(e) => setPresSession(Number(e.target.value) === 2 ? 2 : 1)}
                aria-label="Sesi kelompok presentasi"
                className="min-h-[44px] px-3 py-2 rounded-xl border border-[var(--bt-border)] bg-white text-sm"
              >
                <option value={1}>Sesi 1 (P1–8)</option>
                <option value={2}>Sesi 2 (P9–16)</option>
              </select>
              <select
                value={presGroup}
                onChange={(e) => setPresGroup(e.target.value)}
                aria-label="Kelompok yang presentasi"
                className="min-h-[44px] px-3 py-2 rounded-xl border border-[var(--bt-border)] bg-white text-sm"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                  <option key={n} value={`Kelompok ${n}`}>
                    Kelompok {n}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={presTopic}
                onChange={(e) => setPresTopic(e.target.value)}
                placeholder="Topik presentasi"
                aria-label="Topik presentasi"
                className="min-h-[44px] px-3 py-2 rounded-xl border border-[var(--bt-border)] bg-white text-sm"
              />
              <div className="flex gap-2">
                <input
                  type="datetime-local"
                  required
                  value={presDate}
                  onChange={(e) => setPresDate(e.target.value)}
                  aria-label="Tanggal presentasi"
                  className="flex-1 min-w-0 min-h-[44px] px-3 py-2 rounded-xl border border-[var(--bt-border)] bg-white font-mono text-xs"
                />
                <button
                  type="submit"
                  disabled={savingPresCourseId === course.id}
                  className="min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold text-white shrink-0"
                  style={{ backgroundColor: 'var(--bt-accent)' }}
                >
                  Tambah
                </button>
              </div>
            </form>

            {course.presentations.length > 0 && (
              <div className="divide-y divide-[var(--bt-border)]">
                {course.presentations.map((p) => (
                  <div key={p.id} className="py-2.5 flex items-center justify-between gap-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-bold text-[var(--bt-text)]">
                        Pertemuan {p.meetingNumber} · Sesi {p.sessionNumber} · {p.groupName}
                      </p>
                      <p className="text-xs text-[var(--bt-text-muted)]">
                        {p.topic || 'Presentasi materi mingguan'} ·{' '}
                        <span className="font-mono tabular-nums">{formatIndonesianDateTime(p.presentationDate)}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeletePresentation(course.id, p.id)}
                      aria-label="Hapus jadwal presentasi"
                      className="min-w-[38px] min-h-[38px] rounded-xl text-rose-700 hover:bg-rose-50 flex items-center justify-center shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      ))}

      {previewItem && (
        <PdfPreviewModal
          items={[previewItem]}
          currentIndex={0}
          onChangeIndex={() => {}}
          onClose={() => setPreviewItem(null)}
        />
      )}
    </div>
  );
}
