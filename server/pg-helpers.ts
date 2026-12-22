import { and, asc, count, eq, sql } from 'drizzle-orm';
import type { NextFunction, Request, Response } from 'express';
import { db } from '../src/db/index.ts';
import {
  announcements,
  appSettings,
  assignmentSlots,
  courseGroups,
  courseNotes,
  courses,
  presentationSchedules,
  schedules,
  submissions,
  users,
} from '../src/db/schema.ts';
import { hashPin } from './auth.ts';

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<void>
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req, res, next)).catch((err: unknown) => {
      console.error('API route error:', err);
      if (res.headersSent) {
        next(err);
        return;
      }
      res.status(500).json({ error: 'Terjadi kesalahan pada server database. Silakan coba lagi.' });
    });
  };
}

export async function getSetting(key: string): Promise<string | null> {
  try {
    const rows = await db
      .select({ value: appSettings.value })
      .from(appSettings)
      .where(eq(appSettings.key, key))
      .limit(1);
    return rows[0]?.value ?? null;
  } catch (error) {
    console.error('Failed to read setting:', error);
    throw new Error('Gagal membaca pengaturan aplikasi.', { cause: error });
  }
}

export async function setSetting(key: string, value: string): Promise<void> {
  try {
    await db
      .insert(appSettings)
      .values({ key, value })
      .onConflictDoUpdate({
        target: appSettings.key,
        set: { value },
      });
  } catch (error) {
    console.error('Failed to save setting:', error);
    throw new Error('Gagal menyimpan pengaturan aplikasi.', { cause: error });
  }
}

export function createSimplePdfBuffer(
  title: string,
  author: string,
  courseName: string,
  note: string
): Buffer {
  const safe = (text: string) =>
    text.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const streamLines = [
    'BT',
    '/F1 18 Tf',
    '56 750 Td',
    `(${safe('Be-Task - Dokumen Tugas MPI 3B')}) Tj`,
    '/F1 13 Tf',
    '0 -32 Td',
    `(${safe(title)}) Tj`,
    '/F1 11 Tf',
    '0 -24 Td',
    `(${safe('Mata Kuliah: ' + courseName)}) Tj`,
    '0 -20 Td',
    `(${safe('Pengumpul: ' + author)}) Tj`,
    '0 -28 Td',
    `(${safe(note)}) Tj`,
    '0 -24 Td',
    `(${safe('Dokumen ini adalah berkas PDF contoh untuk pratinjau di dalam aplikasi Be-Task.')}) Tj`,
    'ET',
  ].join('\n');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${Buffer.byteLength(streamLines, 'utf8')} >>\nstream\n${streamLines}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'utf8'));
    pdf += obj;
  }
  const xrefPos = Buffer.byteLength(pdf, 'utf8');
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`;
  return Buffer.from(pdf, 'utf8');
}

export function getSessionForMeeting(meetingNumber: number | null): 1 | 2 {
  return meetingNumber && meetingNumber > 8 ? 2 : 1;
}

export async function getStudentGroupForCourseSession(
  studentId: number,
  courseId: number,
  meetingNumber: number | null,
  fallbackGroup: string | null = null
): Promise<string | null> {
  const session = getSessionForMeeting(meetingNumber);
  try {
    const rows = await db
      .select({ groupName: courseGroups.groupName })
      .from(courseGroups)
      .where(
        and(
          eq(courseGroups.courseId, courseId),
          eq(courseGroups.sessionNumber, session),
          eq(courseGroups.studentId, studentId)
        )
      )
      .limit(1);
    return rows[0]?.groupName ?? fallbackGroup;
  } catch (error) {
    console.error('Failed to read student course group:', error);
    throw new Error('Gagal membaca data kelompok mahasiswa.', { cause: error });
  }
}

export function computeStatus(uploadedAt: string | null, deadline: string): 'sudah' | 'terlambat' | 'belum' {
  if (!uploadedAt) return 'belum';
  return new Date(uploadedAt).getTime() > new Date(deadline).getTime() ? 'terlambat' : 'sudah';
}

export async function buildSlotDetailAndRecap(slotId: number) {
  try {
    const slotRows = await db
      .select({
        id: assignmentSlots.id,
        courseId: assignmentSlots.courseId,
        courseCode: courses.code,
        courseName: courses.name,
        lecturerName: users.name,
        category: assignmentSlots.category,
        meetingNumber: assignmentSlots.meetingNumber,
        title: assignmentSlots.title,
        description: assignmentSlots.description,
        deadline: assignmentSlots.deadline,
        allowGroup: assignmentSlots.allowGroup,
      })
      .from(assignmentSlots)
      .innerJoin(courses, eq(courses.id, assignmentSlots.courseId))
      .innerJoin(users, eq(users.id, courses.lecturerId))
      .where(eq(assignmentSlots.id, slotId))
      .limit(1);

    const slot = slotRows[0];
    if (!slot) return null;

    const studentList = await db
      .select({
        id: users.id,
        nim: users.nim,
        name: users.name,
        groupName: users.groupName,
        mustChangePin: users.mustChangePin,
        isDemo: users.isDemo,
      })
      .from(users)
      .where(eq(users.role, 'mahasiswa'))
      .orderBy(asc(users.nim), asc(users.name));

    const sessionNumber = getSessionForMeeting(slot.meetingNumber);
    const groupRows = await db
      .select({
        studentId: courseGroups.studentId,
        groupName: courseGroups.groupName,
      })
      .from(courseGroups)
      .where(
        and(
          eq(courseGroups.courseId, slot.courseId),
          eq(courseGroups.sessionNumber, sessionNumber)
        )
      );

    const groupOverrideMap = new Map<number, string>();
    for (const g of groupRows) {
      groupOverrideMap.set(g.studentId, g.groupName);
    }

    const studentSessionGroupMap = new Map<number, string | null>();
    for (const st of studentList) {
      studentSessionGroupMap.set(st.id, groupOverrideMap.get(st.id) ?? st.groupName ?? null);
    }

    const subRows = await db
      .select({
        id: submissions.id,
        slotId: submissions.slotId,
        studentId: submissions.studentId,
        studentName: users.name,
        studentNim: users.nim,
        submissionType: submissions.submissionType,
        groupName: submissions.groupName,
        originalFilename: submissions.originalFilename,
        fileSize: submissions.fileSize,
        uploadedAt: submissions.uploadedAt,
        updatedAt: submissions.updatedAt,
      })
      .from(submissions)
      .innerJoin(users, eq(users.id, submissions.studentId))
      .where(eq(submissions.slotId, slotId))
      .orderBy(asc(submissions.uploadedAt));

    const submittedFiles = subRows.map((sub) => {
      const status = computeStatus(sub.uploadedAt, slot.deadline);
      const groupMembers =
        sub.submissionType === 'kelompok' && sub.groupName
          ? studentList
              .filter((st) => studentSessionGroupMap.get(st.id) === sub.groupName)
              .map((st) => st.name)
          : [];
      return {
        submissionId: sub.id,
        studentId: sub.studentId,
        studentName: sub.studentName,
        studentNim: sub.studentNim ?? '',
        submissionType: sub.submissionType as 'individu' | 'kelompok',
        groupName: sub.groupName,
        groupMembers,
        originalFilename: sub.originalFilename,
        fileSize: sub.fileSize,
        uploadedAt: sub.uploadedAt,
        updatedAt: sub.updatedAt,
        status,
      };
    });

    const recapRows = studentList.map((st) => {
      const activeGroup = studentSessionGroupMap.get(st.id) ?? null;
      const matchedSub =
        subRows.find((sub) => sub.studentId === st.id) ||
        (activeGroup
          ? subRows.find(
              (sub) => sub.submissionType === 'kelompok' && sub.groupName === activeGroup
            )
          : undefined);

      const status = computeStatus(matchedSub ? matchedSub.uploadedAt : null, slot.deadline);
      return {
        studentId: st.id,
        nim: st.nim ?? '',
        name: st.name,
        groupName: activeGroup,
        status,
        submissionId: matchedSub ? matchedSub.id : null,
        submissionType: matchedSub ? (matchedSub.submissionType as 'individu' | 'kelompok') : null,
        submittedByGroup: matchedSub?.submissionType === 'kelompok' ? matchedSub.groupName : null,
        submittedByName: matchedSub ? matchedSub.studentName : null,
        originalFilename: matchedSub ? matchedSub.originalFilename : null,
        fileSize: matchedSub ? matchedSub.fileSize : null,
        uploadedAt: matchedSub ? matchedSub.uploadedAt : null,
      };
    });

    const counts = {
      total: recapRows.length,
      sudah: recapRows.filter((r) => r.status === 'sudah').length,
      terlambat: recapRows.filter((r) => r.status === 'terlambat').length,
      belum: recapRows.filter((r) => r.status === 'belum').length,
    };

    return {
      slot: {
        id: slot.id,
        courseId: slot.courseId,
        courseCode: slot.courseCode,
        courseName: slot.courseName,
        lecturerName: slot.lecturerName,
        category: slot.category as 'Tugas' | 'UTS' | 'UAS',
        meetingNumber: slot.meetingNumber,
        title: slot.title,
        description: slot.description,
        deadline: slot.deadline,
        allowGroup: Boolean(slot.allowGroup),
      },
      submittedFiles,
      recapRows,
      counts,
    };
  } catch (error) {
    console.error('Failed to build slot detail and recap:', error);
    throw new Error('Gagal memuat detail folder tugas.', { cause: error });
  }
}

let seedDone = false;
let seedInFlight: Promise<void> | null = null;

// Strictly seeds ONCE when tables are completely empty — NEVER overwrites admin changes!
export async function ensureSeededOnce(): Promise<void> {
  if (seedDone) return;
  if (seedInFlight) return seedInFlight;

  seedInFlight = (async () => {
    try {
      const marker = await db
        .select({ value: appSettings.value })
        .from(appSettings)
        .where(eq(appSettings.key, 'initial_seed_completed'))
        .limit(1);

      if (marker[0]?.value === '1') {
        seedDone = true;
        return;
      }

      // Double check if ANY user (student/dosen) or course already exists — never overwrite!
      const [existingUsers, existingCourses] = await Promise.all([
        db
          .select({ cnt: count() })
          .from(users)
          .where(sql`${users.role} IN ('mahasiswa', 'dosen')`),
        db.select({ cnt: count() }).from(courses),
      ]);

      if ((existingUsers[0]?.cnt ?? 0) > 0 || (existingCourses[0]?.cnt ?? 0) > 0) {
        await db
          .insert(appSettings)
          .values({ key: 'initial_seed_completed', value: '1' })
          .onConflictDoUpdate({ target: appSettings.key, set: { value: '1' } });
        seedDone = true;
        return;
      }

      const demoPinHash = hashPin('123456');

      await db.transaction(async (tx) => {
        // Re-check marker inside transaction to prevent concurrent race
        const recheck = await tx
          .select({ value: appSettings.value })
          .from(appSettings)
          .where(eq(appSettings.key, 'initial_seed_completed'))
          .limit(1);
        if (recheck[0]?.value === '1') return;

        // Default pastel theme settings (only insert if missing)
        const defaultSettings = [
          { key: 'theme_preset', value: 'periwinkle' },
          { key: 'theme_accent', value: '#5563c7' },
          { key: 'theme_accent_soft', value: '#ebeefc' },
          { key: 'theme_accent_text', value: '#354199' },
          { key: 'theme_bg', value: '#f7f6f9' },
          { key: 'theme_surface_muted', value: '#f1eff6' },
          { key: 'theme_card_style', value: 'soft' },
        ];
        for (const s of defaultSettings) {
          await tx.insert(appSettings).values(s).onConflictDoNothing();
        }

        const demoStudents = [
          { nim: '240101001', name: 'Aulia Rahma', groupName: 'Kelompok 1' },
          { nim: '240101002', name: 'Bagus Prasetyo', groupName: 'Kelompok 1' },
          { nim: '240101003', name: 'Citra Dewi Lestari', groupName: 'Kelompok 1' },
          { nim: '240101004', name: 'Dimas Saputra', groupName: 'Kelompok 1' },
          { nim: '240101005', name: 'Eka Putriani', groupName: 'Kelompok 2' },
          { nim: '240101006', name: 'Fajar Nugroho', groupName: 'Kelompok 2' },
          { nim: '240101007', name: 'Gita Salsabila', groupName: 'Kelompok 2' },
          { nim: '240101008', name: 'Hendra Wijaya', groupName: 'Kelompok 2' },
        ];

        const insertedStudents = await tx
          .insert(users)
          .values(
            demoStudents.map((s) => ({
              name: s.name,
              nim: s.nim,
              role: 'mahasiswa',
              pinHash: demoPinHash,
              mustChangePin: true,
              groupName: s.groupName,
              isDemo: true,
            }))
          )
          .returning({ id: users.id, nim: users.nim, name: users.name, groupName: users.groupName });

        const insertedLecturers = await tx
          .insert(users)
          .values([
            {
              name: 'Dr. Ahmad Fauzi, M.Pd.',
              role: 'dosen',
              pinHash: demoPinHash,
              mustChangePin: true,
              isDemo: true,
            },
            {
              name: 'Siti Nurhaliza, M.Ag.',
              role: 'dosen',
              pinHash: demoPinHash,
              mustChangePin: true,
              isDemo: true,
            },
            {
              name: 'Dr. Hendro Kusumo, M.Pd.I.',
              role: 'dosen',
              pinHash: demoPinHash,
              mustChangePin: true,
              isDemo: true,
            },
          ])
          .returning({ id: users.id, name: users.name });

        const courseSeedDefs = [
          {
            code: 'MPI301',
            name: 'Manajemen Kurikulum Pendidikan Islam',
            lecturerIdx: 0,
            pjIdx: 0,
            withRps: true,
          },
          {
            code: 'MPI302',
            name: 'Kepemimpinan Pendidikan Islam',
            lecturerIdx: 0,
            pjIdx: 1,
            withRps: true,
          },
          {
            code: 'MPI303',
            name: 'Supervisi & Evaluasi Pendidikan',
            lecturerIdx: 1,
            pjIdx: 2,
            withRps: false,
          },
          {
            code: 'MPI304',
            name: 'Administrasi & Pembiayaan Lembaga Islam',
            lecturerIdx: 2,
            pjIdx: 3,
            withRps: false,
          },
        ];

        const insertedCourses = await tx
          .insert(courses)
          .values(
            courseSeedDefs.map((cd) => ({
              code: cd.code,
              name: cd.name,
              lecturerId: insertedLecturers[cd.lecturerIdx].id,
              pjStudentId: insertedStudents[cd.pjIdx].id,
              rpsOriginalName: cd.withRps ? `RPS_${cd.code}_MPI3B.pdf` : null,
              rpsData: cd.withRps
                ? createSimplePdfBuffer(
                    `Rencana Pembelajaran Semester (RPS) - ${cd.code}`,
                    insertedLecturers[cd.lecturerIdx].name,
                    cd.name,
                    'Silabus perkuliahan 16 pertemuan, komponen penilaian Tugas, UTS (P8), dan UAS (P16) kelas MPI 3B.'
                  )
                : null,
              isDemo: true,
            }))
          )
          .returning({ id: courses.id, code: courses.code, name: courses.name });

        const now = Date.now();
        const dayMs = 24 * 60 * 60 * 1000;
        const isoOffset = (daysFromNow: number, hour = 23, minute = 59) => {
          const d = new Date(now + daysFromNow * dayMs);
          d.setHours(hour, minute, 0, 0);
          return d.toISOString();
        };

        const c1Slots: { id: number; title: string; deadline: string }[] = [];

        for (let cIdx = 0; cIdx < insertedCourses.length; cIdx += 1) {
          const course = insertedCourses[cIdx];
          const meetings = [
            { num: 1, title: 'Resume Landasan Kurikulum & Kebijakan', offset: -5, group: false },
            { num: 2, title: 'Makalah Analisis Implementasi Kurikulum Merdeka', offset: -2, group: true },
            { num: 3, title: 'Studi Kasus Pengelolaan Program Madrasah', offset: 2, group: true },
            { num: 4, title: 'Rancangan Evaluasi Program Semester', offset: 7, group: false },
          ];
          for (const m of meetings) {
            const deadline = isoOffset(m.offset);
            const [createdSlot] = await tx
              .insert(assignmentSlots)
              .values({
                courseId: course.id,
                category: 'Tugas',
                meetingNumber: m.num,
                title: m.title,
                description: `Unggah dokumen PDF maksimal 10 MB untuk Pertemuan ${m.num}.`,
                deadline,
                allowGroup: m.group,
                isDemo: true,
              })
              .returning({ id: assignmentSlots.id, title: assignmentSlots.title, deadline: assignmentSlots.deadline });
            if (cIdx === 0) c1Slots.push(createdSlot);
          }

          // Pertemuan 8 = UTS & Pertemuan 16 = UAS
          await tx.insert(assignmentSlots).values([
            {
              courseId: course.id,
              category: 'UTS',
              meetingNumber: 8,
              title: `Ujian Tengah Semester (Pertemuan 8) — ${course.name}`,
              description: 'Kumpulkan lembar jawaban atau makalah proyek UTS (Pertemuan 8) dalam format PDF.',
              deadline: isoOffset(10),
              allowGroup: false,
              isDemo: true,
            },
            {
              courseId: course.id,
              category: 'UAS',
              meetingNumber: 16,
              title: `Ujian Akhir Semester (Pertemuan 16) — ${course.name}`,
              description: 'Kumpulkan laporan akhir proyek UAS (Pertemuan 16) dalam format PDF.',
              deadline: isoOffset(28),
              allowGroup: true,
              isDemo: true,
            },
          ]);
        }

        // Sample PDF submissions stored directly in Cloud SQL bytea
        const sampleUploads = [
          {
            slotIdx: 0,
            studentIdx: 0,
            type: 'individu' as const,
            group: null,
            filename: 'Resume_P1_Aulia_Rahma.pdf',
            hoursAfterDeadline: -12,
            note: 'Ringkasan komprehensif landasan filosofis dan yuridis kurikulum.',
          },
          {
            slotIdx: 0,
            studentIdx: 1,
            type: 'individu' as const,
            group: null,
            filename: 'Resume_P1_Bagus_Prasetyo.pdf',
            hoursAfterDeadline: -4,
            note: 'Analisis perbandingan kurikulum madrasah dan sekolah umum.',
          },
          {
            slotIdx: 0,
            studentIdx: 2,
            type: 'individu' as const,
            group: null,
            filename: 'Resume_P1_Citra_Dewi.pdf',
            hoursAfterDeadline: 6,
            note: 'Dikumpulkan terlambat 6 jam karena kendala jaringan.',
          },
          {
            slotIdx: 1,
            studentIdx: 0,
            type: 'kelompok' as const,
            group: 'Kelompok 1',
            filename: 'Makalah_P2_Kelompok1_MPI3B.pdf',
            hoursAfterDeadline: -8,
            note: 'Makalah kelompok membahas implementasi P5RA di MTs Negeri.',
          },
          {
            slotIdx: 2,
            studentIdx: 4,
            type: 'kelompok' as const,
            group: 'Kelompok 2',
            filename: 'Studi_Kasus_P3_Kelompok2.pdf',
            hoursAfterDeadline: -24,
            note: 'Studi kasus manajemen mutu madrasah aliyah unggulan.',
          },
        ];

        for (const item of sampleUploads) {
          const slot = c1Slots[item.slotIdx];
          if (!slot) continue;
          const student = insertedStudents[item.studentIdx];
          const deadlineMs = new Date(slot.deadline).getTime();
          const uploadedAt = new Date(deadlineMs + item.hoursAfterDeadline * 3600 * 1000).toISOString();
          const pdfBuf = createSimplePdfBuffer(
            slot.title,
            item.group ? `${student.name} (${item.group})` : `${student.name} (${student.nim})`,
            insertedCourses[0].name,
            item.note
          );
          await tx.insert(submissions).values({
            slotId: slot.id,
            studentId: student.id,
            submissionType: item.type,
            groupName: item.group,
            originalFilename: item.filename,
            fileSize: pdfBuf.length,
            fileData: pdfBuf,
            uploadedAt,
            updatedAt: uploadedAt,
          });
        }

        await tx.insert(announcements).values([
          {
            title: 'Pengumpulan Makalah Pertemuan 3 Dibuka',
            content:
              'Harap unggah berkas dalam format PDF maksimal 10 MB sebelum tenggat waktu. Pengumpulan kelompok cukup diwakili oleh satu anggota.',
            authorLabel: 'Admin Kelas MPI 3B',
            isPinned: true,
            isDemo: true,
          },
          {
            title: 'Pembagian Kelompok Presentasi Semester',
            content:
              'Lihat susunan kelompok Sesi 1 dan Sesi 2 di menu Kelompok. Pengacakan dilakukan oleh PJ mata kuliah atau Admin.',
            authorLabel: 'Admin Kelas MPI 3B',
            isPinned: false,
            isDemo: true,
          },
        ]);

        const rooms = [
          'Gedung Tarbiyah R.201',
          'Gedung Tarbiyah R.204',
          'Gedung MPI R.102',
          'Aula Fakultas Lt. 2',
        ];
        const days = ['Senin', 'Selasa', 'Rabu', 'Kamis'];
        const times = [
          ['08:00', '09:40'],
          ['10:00', '11:40'],
          ['13:00', '14:40'],
          ['08:30', '10:10'],
        ];

        for (let cIdx = 0; cIdx < insertedCourses.length; cIdx += 1) {
          const course = insertedCourses[cIdx];
          const t = times[cIdx % times.length];
          await tx.insert(schedules).values({
            dayOfWeek: days[cIdx % days.length],
            startTime: t[0],
            endTime: t[1],
            courseId: course.id,
            room: rooms[cIdx % rooms.length],
            note: 'Tatap muka & diskusi kelas',
            isDemo: true,
          });

          const groupValues = insertedStudents.flatMap((st, sIdx) => [
            {
              courseId: course.id,
              sessionNumber: 1,
              studentId: st.id,
              groupName: sIdx < Math.ceil(insertedStudents.length / 2) ? 'Kelompok 1' : 'Kelompok 2',
              isDemo: true,
            },
            {
              courseId: course.id,
              sessionNumber: 2,
              studentId: st.id,
              groupName: (sIdx + cIdx) % 2 === 0 ? 'Kelompok 1' : 'Kelompok 2',
              isDemo: true,
            },
          ]);
          await tx.insert(courseGroups).values(groupValues).onConflictDoNothing();

          await tx.insert(presentationSchedules).values([
            {
              courseId: course.id,
              meetingNumber: 3,
              sessionNumber: 1,
              groupName: 'Kelompok 1',
              topic: `Presentasi Mingguan Materi Pertemuan 3 (${course.code})`,
              presentationDate: new Date(now + 2 * dayMs).toISOString(),
              isDemo: true,
            },
            {
              courseId: course.id,
              meetingNumber: 4,
              sessionNumber: 1,
              groupName: 'Kelompok 2',
              topic: `Presentasi Mingguan Materi Pertemuan 4 (${course.code})`,
              presentationDate: new Date(now + 9 * dayMs).toISOString(),
              isDemo: true,
            },
            {
              courseId: course.id,
              meetingNumber: 9,
              sessionNumber: 2,
              groupName: 'Kelompok 1',
              topic: `Presentasi Sesi 2 Materi Pertemuan 9 (${course.code})`,
              presentationDate: new Date(now + 16 * dayMs).toISOString(),
              isDemo: true,
            },
            {
              courseId: course.id,
              meetingNumber: 10,
              sessionNumber: 2,
              groupName: 'Kelompok 2',
              topic: `Presentasi Sesi 2 Materi Pertemuan 10 (${course.code})`,
              presentationDate: new Date(now + 23 * dayMs).toISOString(),
              isDemo: true,
            },
          ]);
        }

        await tx.insert(courseNotes).values({
          courseId: insertedCourses[0].id,
          authorStudentId: insertedStudents[0].id,
          noteType: 'absensi',
          meetingNumber: 2,
          absentStudentNames: 'Dimas Saputra',
          content: 'Izin mengikuti kegiatan organisasi kampus, surat izin sudah disampaikan ke dosen.',
          isDemo: true,
        });

        await tx
          .insert(appSettings)
          .values({ key: 'initial_seed_completed', value: '1' })
          .onConflictDoUpdate({ target: appSettings.key, set: { value: '1' } });
      });

      seedDone = true;
    } catch (error) {
      console.error('Initial PostgreSQL seed error:', error);
      // Allow retry on next request if transient failure happened
    } finally {
      seedInFlight = null;
    }
  })();

  return seedInFlight;
}
