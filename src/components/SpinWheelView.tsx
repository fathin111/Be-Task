import { Lock, RotateCw, Shuffle, Sparkles, Users } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../lib/api';
import { getCoursePastel } from '../lib/pastel';
import type { GroupMemberItem, GroupOverviewCourseEntry, GroupOverviewResponse } from '../types';

interface SpinWheelViewProps {
  onGroupsUpdated?: () => void;
}

const WHEEL_PASTEL_COLORS = [
  '#C7D2FE', // pastel indigo
  '#FDE68A', // pastel amber
  '#A7F3D0', // pastel mint
  '#FBCFE8', // pastel rose
  '#BAE6FD', // pastel sky
  '#DDD6FE', // pastel violet
  '#FED7AA', // pastel peach
  '#BBF7D0', // pastel green
];

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeSlice(cx: number, cy: number, r: number, startAngle: number, endAngle: number): string {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y} Z`;
}

export function SpinWheelView({ onGroupsUpdated }: SpinWheelViewProps) {
  const [overview, setOverview] = useState<GroupOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedCourseId, setSelectedCourseId] = useState<number | null>(null);
  const [selectedSession, setSelectedSession] = useState<1 | 2>(1);
  const [groupCount, setGroupCount] = useState(2);
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [lastResult, setLastResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadOverview() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<GroupOverviewResponse>('/api/groups/overview');
      setOverview(res);
      if (res.entries.length > 0) {
        setSelectedCourseId((prev) => {
          if (prev && res.entries.some((e) => e.courseId === prev)) return prev;
          const firstSpinCourse = res.entries.find((e) => e.canSpin);
          return firstSpinCourse ? firstSpinCourse.courseId : res.entries[0].courseId;
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memuat data kelompok.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadOverview();
  }, []);

  const selectedEntry: GroupOverviewCourseEntry | null = useMemo(() => {
    if (!overview || !selectedCourseId) return null;
    return overview.entries.find((e) => e.courseId === selectedCourseId) ?? null;
  }, [overview, selectedCourseId]);

  const activeMembers: GroupMemberItem[] = useMemo(() => {
    if (!selectedEntry) return [];
    return selectedEntry.sessions[selectedSession] ?? [];
  }, [selectedEntry, selectedSession]);

  useEffect(() => {
    if (activeMembers.length > 0) {
      const firstUnassigned = activeMembers.find((s) => !s.groupName) ?? activeMembers[0];
      setSelectedStudentId(String(firstUnassigned.studentId));
    } else {
      setSelectedStudentId('');
    }
  }, [selectedCourseId, selectedSession, activeMembers.length]);

  const groupLabels = useMemo(
    () => Array.from({ length: groupCount }, (_, i) => `Kelompok ${i + 1}`),
    [groupCount]
  );

  const groupedRoster = useMemo(() => {
    const map = new Map<string, GroupMemberItem[]>();
    for (const label of groupLabels) {
      map.set(label, []);
    }
    for (const st of activeMembers) {
      if (st.groupName) {
        const list = map.get(st.groupName) ?? [];
        list.push(st);
        map.set(st.groupName, list);
      }
    }
    return map;
  }, [activeMembers, groupLabels]);

  const unassignedStudents = useMemo(
    () => activeMembers.filter((s) => !s.groupName),
    [activeMembers]
  );

  async function spinForSingleStudent() {
    if (spinning || !selectedEntry?.canSpin || activeMembers.length === 0) return;
    const targetId = Number(selectedStudentId);
    const student = activeMembers.find((s) => s.studentId === targetId);
    if (!student) {
      setError('Pilih nama mahasiswa terlebih dahulu.');
      return;
    }

    setError(null);
    setLastResult(null);
    setSpinning(true);

    const counts = groupLabels.map((lbl) => ({
      lbl,
      count: activeMembers.filter((s) => s.studentId !== student.studentId && s.groupName === lbl).length,
    }));
    const minCount = Math.min(...counts.map((c) => c.count));
    const candidates = counts.map((c, idx) => ({ ...c, idx })).filter((c) => c.count === minCount);
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];

    const sliceAngle = 360 / groupCount;
    const targetCenterAngle = chosen.idx * sliceAngle + sliceAngle / 2;
    const extraSpins = 5 * 360;
    const currentMod = ((rotation % 360) + 360) % 360;
    const desiredMod = (360 - targetCenterAngle + 360) % 360;
    const delta = (desiredMod - currentMod + 360) % 360;
    const nextRotation = rotation + extraSpins + delta;

    setRotation(nextRotation);

    setTimeout(async () => {
      try {
        const res = await apiRequest<{ message: string }>('/api/groups/spin', {
          method: 'POST',
          body: JSON.stringify({
            courseId: selectedEntry.courseId,
            sessionNumber: selectedSession,
            assignments: [{ studentId: student.studentId, groupName: chosen.lbl }],
          }),
        });
        setLastResult(`${student.name} masuk ke ${chosen.lbl} (${selectedEntry.courseCode} · Sesi ${selectedSession}). ${res.message}`);
        await loadOverview();
        onGroupsUpdated?.();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal menyimpan hasil spin.');
      } finally {
        setSpinning(false);
      }
    }, 3600);
  }

  async function spinAndDivideAll() {
    if (spinning || !selectedEntry?.canSpin || activeMembers.length === 0) return;
    setError(null);
    setLastResult(null);
    setSpinning(true);

    const shuffled = [...activeMembers];
    for (let i = shuffled.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }

    const assignments = shuffled.map((st, idx) => ({
      studentId: st.studentId,
      groupName: groupLabels[idx % groupCount],
    }));

    setRotation((prev) => prev + 6 * 360 + Math.floor(Math.random() * 360));

    setTimeout(async () => {
      try {
        await apiRequest<{ message: string }>('/api/groups/spin', {
          method: 'POST',
          body: JSON.stringify({
            courseId: selectedEntry.courseId,
            sessionNumber: selectedSession,
            assignments,
          }),
        });
        setLastResult(
          `Seluruh ${activeMembers.length} mahasiswa berhasil dibagi merata ke ${groupCount} kelompok untuk ${selectedEntry.courseCode} Sesi ${selectedSession}.`
        );
        await loadOverview();
        onGroupsUpdated?.();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal menyimpan pembagian kelompok.');
      } finally {
        setSpinning(false);
      }
    }, 3600);
  }

  if (loading && !overview) {
    return <div className="h-64 rounded-2xl bg-white border border-[var(--bt-border)] animate-pulse" />;
  }

  const sliceAngle = 360 / groupCount;
  const hasAnySpinAccess = Boolean(overview?.entries.some((e) => e.canSpin));
  const selfStudentId = overview?.selfStudent?.id;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-medium text-[var(--bt-text-muted)]">
          Kelompok Kelas MPI 3B · Sesi 1 (Pertemuan 1–8) & Sesi 2 (Pertemuan 9–16)
        </p>
        <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-[var(--bt-text)] mt-1">
          {hasAnySpinAccess ? 'Spin Wheel & Daftar Kelompok per Mata Kuliah' : 'Daftar Kelompok Anda per Mata Kuliah'}
        </h2>
      </div>

      {error && (
        <div role="alert" className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-sm font-medium text-rose-800">
          {error}
        </div>
      )}

      {lastResult && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-sm font-semibold text-emerald-900 flex items-center gap-2.5">
          <Sparkles className="w-5 h-5 text-emerald-700 shrink-0" />
          <span>{lastResult}</span>
        </div>
      )}

      {/* Course Selector Cards for Mahasiswa (highlights own group + teammates count) */}
      {overview && overview.role === 'mahasiswa' && overview.selfStudent && (
        <section className="p-5 md:p-6 rounded-3xl bg-white border border-[var(--bt-border)] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h3 className="text-base md:text-lg font-bold text-[var(--bt-text)]">
                Kelompok yang Diikuti {overview.selfStudent.name}
              </h3>
              <p className="text-xs text-[var(--bt-text-muted)]">
                NIM <span className="font-mono tabular-nums">{overview.selfStudent.nim}</span> · Klik mata kuliah untuk melihat daftar anggota kelompok Anda di Sesi 1 & Sesi 2.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3.5">
            {overview.entries.map((entry, idx) => {
              const active = entry.courseId === selectedCourseId;
              const pastel = getCoursePastel(idx);
              return (
                <button
                  key={entry.courseId}
                  type="button"
                  onClick={() => setSelectedCourseId(entry.courseId)}
                  className={`p-4 rounded-2xl border text-left transition-all duration-200 hover:-translate-y-0.5 ${
                    active ? 'border-[var(--bt-accent)] shadow-sm' : 'border-[var(--bt-border)] hover:border-[var(--bt-accent)]/60'
                  }`}
                  style={{ backgroundColor: active ? 'var(--bt-accent-soft)' : pastel.softSurface }}
                >
                  <p className="text-xs font-bold" style={{ color: pastel.tileText }}>
                    {entry.courseCode}
                    {entry.isPj ? ' · Anda PJ' : ''}
                  </p>
                  <h4 className="text-sm font-bold text-[var(--bt-text)] mt-0.5 line-clamp-2">{entry.courseName}</h4>
                  <div className="mt-3 pt-2.5 border-t border-[var(--bt-border)] space-y-1 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[var(--bt-text-muted)]">Sesi 1:</span>
                      <span className="font-bold text-[var(--bt-text)]">
                        {entry.mySessions[1] || 'Belum dibagi'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[var(--bt-text-muted)]">Sesi 2:</span>
                      <span className="font-bold text-[var(--bt-text)]">
                        {entry.mySessions[2] || 'Belum dibagi'}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Course Selector + Detail Panel */}
      {overview && selectedEntry && (
        <div className="space-y-5">
          {/* Course & Session Bar */}
          <div className="p-4 rounded-2xl bg-white border border-[var(--bt-border)] flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex-1 min-w-0">
              <label htmlFor="group-course-select" className="block text-xs font-semibold text-[var(--bt-text-muted)] mb-1">
                Pilih Mata Kuliah
              </label>
              <select
                id="group-course-select"
                disabled={spinning}
                value={selectedEntry.courseId}
                onChange={(e) => setSelectedCourseId(Number(e.target.value))}
                className="w-full md:min-w-[320px] min-h-[46px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] bg-[var(--bt-surface-muted)] text-sm font-semibold text-[var(--bt-text)]"
              >
                {overview.entries.map((e) => (
                  <option key={e.courseId} value={e.courseId}>
                    {e.courseCode} — {e.courseName} {e.isPj ? '(PJ Matkul)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <p className="text-xs font-semibold text-[var(--bt-text-muted)] mb-1">Pilih Sesi Kelompok</p>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[var(--bt-surface-muted)]">
                <button
                  type="button"
                  disabled={spinning}
                  onClick={() => setSelectedSession(1)}
                  className={`min-h-[40px] px-4 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    selectedSession === 1 ? 'bg-white text-[var(--bt-text)] shadow-sm' : 'text-[var(--bt-text-muted)]'
                  }`}
                >
                  Sesi 1 (P1–8)
                </button>
                <button
                  type="button"
                  disabled={spinning}
                  onClick={() => setSelectedSession(2)}
                  className={`min-h-[40px] px-4 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    selectedSession === 2 ? 'bg-white text-[var(--bt-text)] shadow-sm' : 'text-[var(--bt-text-muted)]'
                  }`}
                >
                  Sesi 2 (P9–16)
                </button>
              </div>
            </div>
          </div>

          {selectedEntry.canSpin ? (
            /* ============================================================
               PJ MATA KULIAH (on own course) OR ADMIN: SPIN WHEEL + FULL ROSTER
            ============================================================ */
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left: Spin Wheel Interactive Panel */}
              <div className="lg:col-span-6 p-6 rounded-3xl bg-white border border-[var(--bt-border)] flex flex-col items-center">
                <div className="w-full mb-4 pb-3 border-b border-[var(--bt-border)]">
                  <p className="text-xs font-semibold" style={{ color: 'var(--bt-accent-text)' }}>
                    Spin Wheel Pembagian Kelompok · {selectedEntry.courseCode}
                  </p>
                  <h3 className="text-lg font-bold text-[var(--bt-text)]">
                    Atur Kelompok Sesi {selectedSession}
                  </h3>
                </div>

                {/* Controls: Jumlah Kelompok + Pilihan Sesi 1 / Sesi 2 di bawahnya */}
                <div className="w-full space-y-3 mb-5">
                  <div>
                    <label htmlFor="wheel-group-count" className="block text-xs font-semibold text-[var(--bt-text-muted)] mb-1">
                      Jumlah Kelompok
                    </label>
                    <select
                      id="wheel-group-count"
                      disabled={spinning}
                      value={groupCount}
                      onChange={(e) => setGroupCount(Number(e.target.value))}
                      className="w-full min-h-[46px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] bg-[var(--bt-surface-muted)] text-sm font-semibold text-[var(--bt-text)]"
                    >
                      {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                        <option key={n} value={n}>
                          {n} Kelompok
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <p className="block text-xs font-semibold text-[var(--bt-text-muted)] mb-1">
                      Pilihan Sesi (Spin Bisa Dilakukan 2 Kali)
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={spinning}
                        onClick={() => setSelectedSession(1)}
                        className={`min-h-[46px] px-4 py-2 rounded-xl border text-sm font-semibold transition-all ${
                          selectedSession === 1
                            ? 'border-[var(--bt-accent)] bg-[var(--bt-accent-soft)] text-[var(--bt-accent-text)]'
                            : 'border-[var(--bt-border)] bg-white text-[var(--bt-text-muted)]'
                        }`}
                      >
                        Sesi 1 (Pertemuan 1–8)
                      </button>
                      <button
                        type="button"
                        disabled={spinning}
                        onClick={() => setSelectedSession(2)}
                        className={`min-h-[46px] px-4 py-2 rounded-xl border text-sm font-semibold transition-all ${
                          selectedSession === 2
                            ? 'border-[var(--bt-accent)] bg-[var(--bt-accent-soft)] text-[var(--bt-accent-text)]'
                            : 'border-[var(--bt-border)] bg-white text-[var(--bt-text-muted)]'
                        }`}
                      >
                        Sesi 2 (Pertemuan 9–16)
                      </button>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="wheel-student-select" className="block text-xs font-semibold text-[var(--bt-text-muted)] mb-1">
                      Mahasiswa yang Diputar (Sesi {selectedSession})
                    </label>
                    <select
                      id="wheel-student-select"
                      disabled={spinning}
                      value={selectedStudentId}
                      onChange={(e) => setSelectedStudentId(e.target.value)}
                      className="w-full min-h-[46px] px-3.5 py-2 rounded-xl border border-[var(--bt-border)] bg-[var(--bt-surface-muted)] text-sm font-semibold text-[var(--bt-text)]"
                    >
                      {activeMembers.map((st) => (
                        <option key={st.studentId} value={st.studentId}>
                          {st.name} {st.groupName ? `(${st.groupName})` : '(Belum ada)'}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Pointer + SVG Wheel */}
                <div className="relative w-72 h-72 sm:w-80 sm:h-80 flex items-center justify-center my-2">
                  <div
                    className="absolute -top-3 left-1/2 -translate-x-1/2 z-20 w-0 h-0 border-l-[12px] border-r-[12px] border-t-[22px] border-l-transparent border-r-transparent"
                    style={{ borderTopColor: 'var(--bt-accent)' }}
                    aria-hidden="true"
                  />

                  <svg
                    viewBox="0 0 320 320"
                    className="w-full h-full drop-shadow-sm"
                    style={{
                      transform: `rotate(${rotation}deg)`,
                      transition: spinning ? 'transform 3.5s cubic-bezier(0.16, 1, 0.2, 1)' : 'none',
                    }}
                  >
                    {groupLabels.map((label, idx) => {
                      const start = idx * sliceAngle;
                      const end = start + sliceAngle;
                      const mid = start + sliceAngle / 2;
                      const textPos = polarToCartesian(160, 160, 96, mid);
                      const fill = WHEEL_PASTEL_COLORS[idx % WHEEL_PASTEL_COLORS.length];

                      return (
                        <g key={label}>
                          <path d={describeSlice(160, 160, 152, start, end)} fill={fill} stroke="#ffffff" strokeWidth="2.5" />
                          <text
                            x={textPos.x}
                            y={textPos.y}
                            fill="#1e2030"
                            fontSize="12"
                            fontWeight="700"
                            textAnchor="middle"
                            dominantBaseline="middle"
                            transform={`rotate(${mid}, ${textPos.x}, ${textPos.y})`}
                          >
                            {label}
                          </text>
                        </g>
                      );
                    })}
                    <circle cx="160" cy="160" r="26" fill="#ffffff" stroke="#e5e2ec" strokeWidth="3" />
                  </svg>
                </div>

                {/* Big Action Buttons */}
                <div className="w-full flex flex-col sm:flex-row gap-3 mt-6">
                  <button
                    type="button"
                    disabled={spinning || activeMembers.length === 0}
                    onClick={spinForSingleStudent}
                    className="flex-1 min-h-[50px] px-4 py-3 rounded-xl text-sm font-semibold text-white inline-flex items-center justify-center gap-2 disabled:opacity-60"
                    style={{ backgroundColor: 'var(--bt-accent)' }}
                  >
                    <RotateCw className={`w-4 h-4 ${spinning ? 'animate-spin' : ''}`} />
                    <span>{spinning ? 'Memutar...' : `Putar Sesi ${selectedSession}`}</span>
                  </button>

                  <button
                    type="button"
                    disabled={spinning || activeMembers.length === 0}
                    onClick={spinAndDivideAll}
                    className="min-h-[50px] px-4 py-3 rounded-xl border border-[var(--bt-border)] bg-[var(--bt-surface-muted)] hover:bg-white text-sm font-semibold text-[var(--bt-text)] inline-flex items-center justify-center gap-2 disabled:opacity-60"
                  >
                    <Shuffle className="w-4 h-4" />
                    <span>Bagi Semua Otomatis</span>
                  </button>
                </div>
              </div>

              {/* Right: Full Roster for PJ / Admin for this Course & Session */}
              <div className="lg:col-span-6 p-6 rounded-3xl bg-white border border-[var(--bt-border)] space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Users className="w-5 h-5" style={{ color: 'var(--bt-accent)' }} aria-hidden="true" />
                    <div>
                      <h3 className="text-lg font-bold text-[var(--bt-text)]">
                        Daftar Kelompok {selectedEntry.courseCode} · Sesi {selectedSession}
                      </h3>
                      <p className="text-xs text-[var(--bt-text-muted)]">
                        Semua mahasiswa pada mata kuliah yang Anda kelola.
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-[var(--bt-text-muted)]">
                    {activeMembers.length} mhs
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  {Array.from(groupedRoster.entries()).map(([gName, members]) => (
                    <div key={gName} className="p-4 rounded-2xl border border-[var(--bt-border)] bg-[var(--bt-surface-muted)]">
                      <div className="flex items-center justify-between pb-2 mb-2 border-b border-[var(--bt-border)]">
                        <h4 className="text-sm font-bold text-[var(--bt-text)]">{gName}</h4>
                        <span className="text-xs font-mono tabular-nums text-[var(--bt-text-muted)]">{members.length}</span>
                      </div>
                      {members.length === 0 ? (
                        <p className="text-xs text-[var(--bt-text-muted)]">Belum ada anggota.</p>
                      ) : (
                        <ul className="space-y-1.5 text-sm">
                          {members.map((m) => (
                            <li key={m.studentId} className="flex items-center justify-between gap-2">
                              <span className="font-medium text-[var(--bt-text)] truncate">{m.name}</span>
                              <span className="text-xs font-mono tabular-nums text-[var(--bt-text-muted)] shrink-0">
                                {m.nim}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>

                {unassignedStudents.length > 0 && (
                  <div className="p-4 rounded-2xl border border-dashed border-[var(--bt-border)]">
                    <p className="text-xs font-bold text-[var(--bt-text-muted)] mb-2">
                      Belum Memiliki Kelompok ({unassignedStudents.length})
                    </p>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--bt-text)]">
                      {unassignedStudents.map((s) => (
                        <span key={s.studentId}>
                          {s.name} (<span className="font-mono">{s.nim}</span>)
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* ============================================================
               REGULAR MAHASISWA (OR NON-PJ COURSE): ONLY OWN GROUP + TEAMMATES IN THAT GROUP
            ============================================================ */
            <div className="p-6 rounded-3xl bg-white border border-[var(--bt-border)] space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[var(--bt-border)]">
                <div>
                  <p className="text-xs font-semibold" style={{ color: 'var(--bt-accent-text)' }}>
                    {selectedEntry.courseCode} · {selectedEntry.lecturerName}
                  </p>
                  <h3 className="text-lg font-bold text-[var(--bt-text)]">{selectedEntry.courseName}</h3>
                </div>
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--bt-text-muted)]">
                  <Lock className="w-3.5 h-3.5" />
                  <span>Menampilkan kelompok Anda beserta anggota satu tim</span>
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {([1, 2] as const).map((sess) => {
                  const members = selectedEntry.sessions[sess] ?? [];
                  const myGroupName = selectedEntry.mySessions[sess];
                  return (
                    <div
                      key={sess}
                      className={`p-5 rounded-2xl border space-y-3 ${
                        selectedSession === sess
                          ? 'border-[var(--bt-accent)] bg-[var(--bt-accent-soft)]'
                          : 'border-[var(--bt-border)] bg-[var(--bt-surface-muted)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--bt-border)]">
                        <div>
                          <p className="text-xs font-semibold" style={{ color: 'var(--bt-accent-text)' }}>
                            Sesi {sess} ({sess === 1 ? 'Pertemuan 1–8' : 'Pertemuan 9–16'})
                          </p>
                          <p className="text-lg font-bold text-[var(--bt-text)] mt-0.5">
                            {myGroupName || 'Belum dibagi kelompok'}
                          </p>
                        </div>
                        <span className="text-xs font-mono tabular-nums font-semibold text-[var(--bt-text-muted)]">
                          {myGroupName ? `${members.length} anggota` : '—'}
                        </span>
                      </div>

                      {members.length === 0 ? (
                        <p className="text-xs text-[var(--bt-text-muted)]">Belum ada data anggota kelompok.</p>
                      ) : (
                        <ul className="space-y-2 text-sm">
                          {members.map((m) => {
                            const isSelf = m.studentId === selfStudentId;
                            return (
                              <li
                                key={m.studentId}
                                className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl ${
                                  isSelf ? 'bg-white border border-[var(--bt-accent)]/40 font-semibold' : 'bg-white/60'
                                }`}
                              >
                                <span className="text-[var(--bt-text)] truncate">
                                  {m.name}
                                  {isSelf ? ' (Anda)' : ''}
                                </span>
                                <span className="text-xs font-mono tabular-nums text-[var(--bt-text-muted)] shrink-0">
                                  {m.nim}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
