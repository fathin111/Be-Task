import { BellRing, Calendar, Clock, FileUp, Megaphone, Pin, Presentation, Sparkles, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatIndonesianDateTime } from '../lib/api';
import { getCoursePastel } from '../lib/pastel';
import type { MahasiswaDashboardData, MahasiswaSlot } from '../types';
import { StatusLabel } from './StatusLabel';

interface MahasiswaDashboardViewProps {
  dashboard: MahasiswaDashboardData;
  slots: MahasiswaSlot[];
  onGoToUpload: () => void;
  onGoToGroups: () => void;
}

const WEEK_DAYS = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'] as const;

function getIndonesianTodayName(): string {
  const names = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  return names[new Date().getDay()] || 'Senin';
}

function formatSlotFolderLabel(slot: MahasiswaSlot): string {
  if (slot.category === 'UTS') return `Pertemuan ${slot.meetingNumber ?? 8} · UTS`;
  if (slot.category === 'UAS') return `Pertemuan ${slot.meetingNumber ?? 16} · UAS`;
  return `Pertemuan ${slot.meetingNumber}`;
}

export function MahasiswaDashboardView({
  dashboard,
  slots,
  onGoToUpload,
  onGoToGroups,
}: MahasiswaDashboardViewProps) {
  const todayName = useMemo(() => getIndonesianTodayName(), []);
  const [selectedDay, setSelectedDay] = useState<string>(() =>
    WEEK_DAYS.includes(todayName as (typeof WEEK_DAYS)[number]) ? todayName : 'Semua'
  );

  const courseMap = new Map(dashboard.courses.map((c) => [c.id, c]));

  const upcomingDeadlines = slots
    .filter((s) => !s.isPastDeadline)
    .sort((a, b) => new Date(a.deadline).getTime() - new Date(b.deadline).getTime())
    .slice(0, 4);

  const todaySchedules = useMemo(
    () => dashboard.schedules.filter((s) => s.dayOfWeek === todayName),
    [dashboard.schedules, todayName]
  );

  const visibleSchedules = useMemo(() => {
    if (selectedDay === 'Semua') return dashboard.schedules;
    return dashboard.schedules.filter((s) => s.dayOfWeek === selectedDay);
  }, [dashboard.schedules, selectedDay]);

  const progressStats = useMemo(() => {
    const total = slots.length;
    const completed = slots.filter((s) => s.status === 'sudah' || s.status === 'terlambat').length;
    const belum = total - completed;
    const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, belum, pct };
  }, [slots]);

  // Circular SVG progress ring math
  const ringRadius = 26;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference - (progressStats.pct / 100) * ringCircumference;

  return (
    <div className="space-y-8">
      {/* Hero Banner with Soft Pastel Gradient & Progress Ring */}
      <section
        className="relative overflow-hidden p-6 md:p-7 rounded-3xl border border-[var(--bt-border)]"
        style={{
          background: 'linear-gradient(135deg, var(--bt-accent-soft) 0%, #ffffff 72%)',
        }}
      >
        <div
          className="pointer-events-none absolute -right-12 -top-12 w-48 h-48 rounded-full opacity-35"
          style={{ backgroundColor: 'var(--bt-accent)' }}
          aria-hidden="true"
        />

        <div className="relative flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div>
            <p className="text-xs font-semibold inline-flex items-center gap-1.5" style={{ color: 'var(--bt-accent-text)' }}>
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                Kelas MPI 3B · NIM <span className="font-mono tabular-nums">{dashboard.student.nim}</span> · Hari ini: {todayName}
              </span>
            </p>
            <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-[var(--bt-text)] mt-1.5">
              Selamat Datang, {dashboard.student.name}
            </h2>
            <p className="text-sm text-[var(--bt-text-muted)] mt-1 max-w-xl">
              Pantau jadwal kuliah harian, pengingat presentasi kelompok, dan progres tugas semester Anda dalam satu tempat.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            {/* Circular Progress Indicator */}
            <div className="flex items-center gap-3 px-4 py-3 rounded-2xl bg-white/90 border border-[var(--bt-border)]">
              <svg className="w-16 h-16 -rotate-90 shrink-0" viewBox="0 0 64 64" aria-hidden="true">
                <circle
                  cx="32"
                  cy="32"
                  r={ringRadius}
                  fill="none"
                  stroke="var(--bt-surface-muted)"
                  strokeWidth="6"
                />
                <circle
                  cx="32"
                  cy="32"
                  r={ringRadius}
                  fill="none"
                  stroke="var(--bt-accent)"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  className="transition-all duration-500"
                />
              </svg>
              <div>
                <p className="text-lg font-bold font-mono tabular-nums text-[var(--bt-text)]">
                  {progressStats.pct}%
                </p>
                <p className="text-xs text-[var(--bt-text-muted)]">
                  {progressStats.completed}/{progressStats.total} tugas tuntas
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onGoToUpload}
              className="min-h-[50px] px-5 py-3 rounded-2xl text-sm font-semibold text-white inline-flex items-center justify-center gap-2 shrink-0 shadow-sm transition-transform active:scale-[0.98]"
              style={{ backgroundColor: 'var(--bt-accent)' }}
            >
              <FileUp className="w-4 h-4" />
              <span>Kumpulkan Tugas</span>
            </button>
          </div>
        </div>
      </section>

      {/* Section 1: Pengingat Hari Ini & Jadwal Presentasi Mingguan Kelompok Anda */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Pengingat Kuliah Hari Ini */}
        <section className="lg:col-span-6 p-5 md:p-6 rounded-2xl bg-white border border-[var(--bt-border)] flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3 mb-3">
              <div className="flex items-center gap-2.5">
                <span
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                  style={{ backgroundColor: 'var(--bt-accent-soft)', color: 'var(--bt-accent-text)' }}
                >
                  <BellRing className="w-4 h-4" aria-hidden="true" />
                </span>
                <h3 className="text-lg font-bold text-[var(--bt-text)]">Pengingat Kuliah ({todayName})</h3>
              </div>
              <span className="text-xs font-mono tabular-nums text-[var(--bt-accent-text)] font-semibold">
                {todaySchedules.length} kelas
              </span>
            </div>

            {todaySchedules.length === 0 ? (
              <div className="p-4 rounded-2xl bg-[var(--bt-surface-muted)] border border-[var(--bt-border)] text-sm text-[var(--bt-text-muted)]">
                Tidak ada jadwal tatap muka pada hari {todayName}. Gunakan waktu untuk memeriksa tenggat tugas dan jadwal presentasi mingguan.
              </div>
            ) : (
              <div className="space-y-3">
                {todaySchedules.map((sc) => (
                  <div
                    key={sc.id}
                    className="p-4 rounded-2xl border border-[var(--bt-border)] bg-[var(--bt-accent-soft)] flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div>
                      <p className="text-xs font-semibold font-mono tabular-nums" style={{ color: 'var(--bt-accent-text)' }}>
                        {sc.startTime}–{sc.endTime} · {sc.room || 'Ruang menyusul'}
                      </p>
                      <h4 className="text-sm font-bold text-[var(--bt-text)] mt-0.5">
                        {sc.courseCode} — {sc.courseName}
                      </h4>
                      {sc.lecturerName && (
                        <p className="text-xs text-[var(--bt-text-muted)] mt-0.5">{sc.lecturerName}</p>
                      )}
                    </div>
                    <span className="text-xs font-semibold text-[var(--bt-accent-text)] shrink-0">
                      Jadwal Hari Ini
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <p className="text-xs text-[var(--bt-text-muted)] mt-4 pt-3 border-t border-[var(--bt-border)]">
            Catatan Akademik: Pertemuan 8 adalah <span className="font-semibold text-[var(--bt-text)]">UTS</span> dan Pertemuan 16 adalah <span className="font-semibold text-[var(--bt-text)]">UAS</span>.
          </p>
        </section>

        {/* Pengingat Jadwal Presentasi Mingguan (sesuai kelompok mahasiswa) */}
        <section className="lg:col-span-6 p-5 md:p-6 rounded-2xl bg-white border border-[var(--bt-border)]">
          <div className="flex items-center justify-between gap-3 mb-3">
            <div className="flex items-center gap-2.5">
              <span
                className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                style={{ backgroundColor: '#FEF3C7', color: '#92400E' }}
              >
                <Presentation className="w-4 h-4" aria-hidden="true" />
              </span>
              <h3 className="text-lg font-bold text-[var(--bt-text)]">Pengingat Presentasi Kelompok Anda</h3>
            </div>
            <span className="text-xs font-mono tabular-nums text-[var(--bt-text-muted)]">
              {dashboard.presentationReminders.length} jadwal
            </span>
          </div>

          {dashboard.presentationReminders.length === 0 ? (
            <p className="text-sm text-[var(--bt-text-muted)] py-4">
              Belum ada jadwal presentasi mingguan yang terhubung dengan kelompok Anda.
            </p>
          ) : (
            <div className="divide-y divide-[var(--bt-border)]">
              {dashboard.presentationReminders.map((pres) => (
                <div key={pres.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold" style={{ color: 'var(--bt-accent-text)' }}>
                      {pres.courseCode} · Pertemuan {pres.meetingNumber} · Sesi {pres.sessionNumber} · {pres.groupName}
                    </p>
                    <p className="text-sm font-bold text-[var(--bt-text)] mt-0.5">
                      {pres.topic || `Presentasi Kelompok ${pres.courseName}`}
                    </p>
                    <p className="text-xs text-[var(--bt-text-muted)] mt-0.5">
                      {pres.courseName} · {pres.lecturerName}
                    </p>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-[var(--bt-text)] font-semibold shrink-0">
                    {formatIndonesianDateTime(pres.presentationDate)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Section 2: Deadline Terdekat & Pengumuman */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Nearest Deadlines */}
        <section className="lg:col-span-7 p-5 md:p-6 rounded-2xl bg-white border border-[var(--bt-border)] flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-3 mb-4">
              <div className="flex items-center gap-2.5">
                <span
                  className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                  style={{ backgroundColor: '#FCE7F3', color: '#9D174D' }}
                >
                  <Clock className="w-4 h-4" aria-hidden="true" />
                </span>
                <h3 className="text-lg font-bold text-[var(--bt-text)]">Deadline Terdekat</h3>
              </div>
              <button
                type="button"
                onClick={onGoToUpload}
                className="text-xs font-semibold hover:underline"
                style={{ color: 'var(--bt-accent-text)' }}
              >
                Buka Folder Tugas
              </button>
            </div>

            {upcomingDeadlines.length === 0 ? (
              <p className="text-sm text-[var(--bt-text-muted)] py-6">
                Tidak ada deadline tugas aktif dalam waktu dekat.
              </p>
            ) : (
              <div className="divide-y divide-[var(--bt-border)]">
                {upcomingDeadlines.map((slot) => {
                  const course = courseMap.get(slot.courseId);
                  return (
                    <div key={slot.id} className="py-3.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs text-[var(--bt-text-muted)]">
                          {course?.code} · {formatSlotFolderLabel(slot)}
                        </p>
                        <p className="text-sm font-bold text-[var(--bt-text)] truncate mt-0.5">{slot.title}</p>
                        <p className="text-xs font-mono tabular-nums text-[var(--bt-text-muted)] mt-0.5">
                          Batas: {formatIndonesianDateTime(slot.deadline)}
                        </p>
                      </div>
                      <StatusLabel status={slot.status} compact />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Announcements */}
        <section className="lg:col-span-5 p-5 md:p-6 rounded-2xl bg-white border border-[var(--bt-border)]">
          <div className="flex items-center gap-2.5 mb-4">
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: '#D1FAE5', color: '#065F46' }}
            >
              <Megaphone className="w-4 h-4" aria-hidden="true" />
            </span>
            <h3 className="text-lg font-bold text-[var(--bt-text)]">Pengumuman Kelas</h3>
          </div>

          {dashboard.announcements.length === 0 ? (
            <p className="text-sm text-[var(--bt-text-muted)] py-6">Belum ada pengumuman terbaru.</p>
          ) : (
            <div className="space-y-4">
              {dashboard.announcements.map((ann) => (
                <article key={ann.id} className="pb-4 border-b border-[var(--bt-border)] last:border-b-0 last:pb-0">
                  <div className="flex items-start gap-2">
                    {ann.isPinned && (
                      <Pin className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--bt-accent)' }} aria-hidden="true" />
                    )}
                    <div className="min-w-0">
                      <h4 className="text-sm font-bold text-[var(--bt-text)]">{ann.title}</h4>
                      <p className="text-sm text-[var(--bt-text-muted)] mt-1 leading-relaxed">{ann.content}</p>
                      <p className="text-xs text-[var(--bt-text-muted)] mt-1.5">
                        {ann.authorLabel} · <span className="font-mono tabular-nums">{formatIndonesianDateTime(ann.createdAt)}</span>
                      </p>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Section 3: Jadwal Kuliah Setiap Hari (Filter per Hari) */}
      <section className="p-5 md:p-6 rounded-2xl bg-white border border-[var(--bt-border)] space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: '#E0F2FE', color: '#075985' }}
            >
              <Calendar className="w-4 h-4" aria-hidden="true" />
            </span>
            <h3 className="text-lg font-bold text-[var(--bt-text)]">Jadwal Kuliah Harian MPI 3B</h3>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--bt-surface-muted)] overflow-x-auto">
            {(['Semua', ...WEEK_DAYS] as const).map((day) => {
              const active = selectedDay === day;
              const isToday = day === todayName;
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => setSelectedDay(day)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    active ? 'bg-white text-[var(--bt-text)] shadow-sm' : 'text-[var(--bt-text-muted)] hover:text-[var(--bt-text)]'
                  }`}
                >
                  {day}{isToday ? ' · Hari Ini' : ''}
                </button>
              );
            })}
          </div>
        </div>

        {visibleSchedules.length === 0 ? (
          <p className="text-sm text-[var(--bt-text-muted)] py-4">
            Tidak ada jadwal kuliah pada hari {selectedDay}.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {visibleSchedules.map((sc, idx) => {
              const isToday = sc.dayOfWeek === todayName;
              const pastel = getCoursePastel(idx);
              return (
                <div
                  key={sc.id}
                  className={`p-4 rounded-2xl border flex flex-col justify-between gap-2 transition-all duration-200 hover:-translate-y-0.5 ${
                    isToday ? 'border-[var(--bt-accent)]' : 'border-[var(--bt-border)]'
                  }`}
                  style={{ backgroundColor: isToday ? 'var(--bt-accent-soft)' : pastel.softSurface }}
                >
                  <div>
                    <p className="text-xs font-semibold" style={{ color: isToday ? 'var(--bt-accent-text)' : pastel.tileText }}>
                      {sc.dayOfWeek}{isToday ? ' (Hari Ini)' : ''} ·{' '}
                      <span className="font-mono tabular-nums">{sc.startTime}–{sc.endTime}</span>
                    </p>
                    <h4 className="text-sm font-bold text-[var(--bt-text)] mt-1">
                      {sc.courseCode} — {sc.courseName}
                    </h4>
                    {sc.lecturerName && (
                      <p className="text-xs text-[var(--bt-text-muted)] mt-1">{sc.lecturerName}</p>
                    )}
                  </div>
                  <p className="text-xs text-[var(--bt-text-muted)] pt-2 border-t border-[var(--bt-border)]">
                    {sc.room || 'Ruang menyusul'}
                    {sc.note ? ` · ${sc.note}` : ''}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 4: Kelompok Anda & Anggota Kelompok di Setiap Mata Kuliah */}
      <section className="p-5 md:p-6 rounded-2xl bg-white border border-[var(--bt-border)]">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: '#EDE9FE', color: '#5B21B6' }}
            >
              <Users className="w-4 h-4" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-lg font-bold text-[var(--bt-text)]">Kelompok Anda di Setiap Mata Kuliah</h3>
              <p className="text-xs text-[var(--bt-text-muted)]">
                Menampilkan kelompok milik {dashboard.student.name} beserta rekan satu kelompok pada Sesi 1 & Sesi 2.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onGoToGroups}
            className="min-h-[42px] px-4 py-2 rounded-xl border border-[var(--bt-border)] text-xs font-semibold text-[var(--bt-text)] hover:bg-[var(--bt-surface-muted)]"
          >
            Lihat Detail Kelompok
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {dashboard.myCourseGroups.map((cg, idx) => {
            const pastel = getCoursePastel(idx);
            return (
              <div
                key={cg.courseId}
                className="p-4 rounded-2xl border border-[var(--bt-border)] space-y-3"
                style={{ backgroundColor: pastel.softSurface }}
              >
                <div>
                  <p className="text-xs font-bold" style={{ color: pastel.tileText }}>
                    {cg.courseCode}
                  </p>
                  <h4 className="text-sm font-bold text-[var(--bt-text)] mt-0.5">{cg.courseName}</h4>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-[var(--bt-border)]">
                  <div className="p-3 rounded-xl bg-white border border-[var(--bt-border)]">
                    <p className="text-xs font-semibold text-[var(--bt-text-muted)]">
                      Sesi 1 · <span className="text-[var(--bt-text)]">{cg.session1Group || 'Belum dibagi'}</span>
                    </p>
                    {cg.session1Members.length > 0 && (
                      <ul className="mt-1.5 space-y-0.5 text-xs text-[var(--bt-text)]">
                        {cg.session1Members.map((m) => (
                          <li key={m.studentId} className="truncate">
                            {m.name}
                            {m.studentId === dashboard.student.id ? ' (Anda)' : ''}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="p-3 rounded-xl bg-white border border-[var(--bt-border)]">
                    <p className="text-xs font-semibold text-[var(--bt-text-muted)]">
                      Sesi 2 · <span className="text-[var(--bt-text)]">{cg.session2Group || 'Belum dibagi'}</span>
                    </p>
                    {cg.session2Members.length > 0 && (
                      <ul className="mt-1.5 space-y-0.5 text-xs text-[var(--bt-text)]">
                        {cg.session2Members.map((m) => (
                          <li key={m.studentId} className="truncate">
                            {m.name}
                            {m.studentId === dashboard.student.id ? ' (Anda)' : ''}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
