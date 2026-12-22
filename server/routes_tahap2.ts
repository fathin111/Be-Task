import path from 'node:path';
import { and, asc, desc, eq, ne, sql } from 'drizzle-orm';
import ExcelJS from 'exceljs';
import type express from 'express';
import multer from 'multer';
import { db } from '../src/db/index.ts';
import {
  announcements,
  assignmentSlots,
  courseGroups,
  courseNotes,
  courses,
  presentationSchedules,
  schedules,
  submissions,
  users,
} from '../src/db/schema.ts';
import {
  type AuthenticatedRequest,
  hashPin,
  requireActivePin,
  requireAuth,
  requireRole,
} from './auth.ts';
import {
  asyncHandler,
  buildSlotDetailAndRecap,
  getSessionForMeeting,
  setSetting,
} from './pg-helpers.ts';

const MAX_PDF_BYTES = 10 * 1024 * 1024;

const uploadPdf = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PDF_BYTES, files: 1 },
});

function validatePdfFile(file: Express.Multer.File): string | null {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (ext !== '.pdf') return 'Hanya file PDF (.pdf) yang diperbolehkan.';
  if (file.mimetype && file.mimetype !== 'application/pdf' && file.mimetype !== 'application/x-pdf') {
    return 'Tipe file harus dokumen PDF.';
  }
  if (file.size > MAX_PDF_BYTES) return 'Ukuran file maksimal 10 MB.';
  if (!file.buffer || file.buffer.length < 5 || file.buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
    return 'Isi file bukan dokumen PDF yang valid.';
  }
  return null;
}

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._\-\s]/g, '_').trim().slice(0, 140) || 'dokumen.pdf';
}

function isHexColor(val: unknown): val is string {
  return typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim());
}

export function registerTahap2Routes(router: express.Router): void {
  // ============================================================
  // MAHASISWA DASHBOARD, RPS, & GROUPS
  // ============================================================
  router.get(
    '/mahasiswa/dashboard',
    requireAuth,
    requireActivePin,
    requireRole('mahasiswa'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const [student] = await db
        .select({
          id: users.id,
          nim: users.nim,
          name: users.name,
          groupName: users.groupName,
        })
        .from(users)
        .where(and(eq(users.id, req.user!.id), eq(users.role, 'mahasiswa')))
        .limit(1);

      if (!student) {
        res.status(404).json({ error: 'Data mahasiswa tidak ditemukan.' });
        return;
      }

      const [allUsers, rawCourses, annList, schedList, allCourseGroupRows, allPresentations] =
        await Promise.all([
          db
            .select({
              id: users.id,
              nim: users.nim,
              name: users.name,
              role: users.role,
              groupName: users.groupName,
            })
            .from(users)
            .orderBy(asc(users.nim), asc(users.name)),
          db
            .select({
              id: courses.id,
              code: courses.code,
              name: courses.name,
              lecturerId: courses.lecturerId,
              pjStudentId: courses.pjStudentId,
              rpsOriginalName: courses.rpsOriginalName,
            })
            .from(courses)
            .orderBy(asc(courses.code)),
          db
            .select({
              id: announcements.id,
              title: announcements.title,
              content: announcements.content,
              authorLabel: announcements.authorLabel,
              isPinned: announcements.isPinned,
              createdAt: announcements.createdAt,
            })
            .from(announcements)
            .orderBy(desc(announcements.isPinned), desc(announcements.id)),
          db
            .select({
              id: schedules.id,
              dayOfWeek: schedules.dayOfWeek,
              startTime: schedules.startTime,
              endTime: schedules.endTime,
              room: schedules.room,
              note: schedules.note,
              courseId: courses.id,
              courseCode: courses.code,
              courseName: courses.name,
              lecturerName: users.name,
            })
            .from(schedules)
            .innerJoin(courses, eq(courses.id, schedules.courseId))
            .innerJoin(users, eq(users.id, courses.lecturerId))
            .orderBy(
              sql`CASE ${schedules.dayOfWeek}
                WHEN 'Senin' THEN 1 WHEN 'Selasa' THEN 2 WHEN 'Rabu' THEN 3
                WHEN 'Kamis' THEN 4 WHEN 'Jumat' THEN 5 WHEN 'Sabtu' THEN 6 ELSE 7 END`,
              asc(schedules.startTime)
            ),
          db
            .select({
              courseId: courseGroups.courseId,
              sessionNumber: courseGroups.sessionNumber,
              studentId: courseGroups.studentId,
              groupName: courseGroups.groupName,
            })
            .from(courseGroups),
          db
            .select({
              id: presentationSchedules.id,
              courseId: presentationSchedules.courseId,
              meetingNumber: presentationSchedules.meetingNumber,
              sessionNumber: presentationSchedules.sessionNumber,
              groupName: presentationSchedules.groupName,
              topic: presentationSchedules.topic,
              presentationDate: presentationSchedules.presentationDate,
              courseCode: courses.code,
              courseName: courses.name,
              lecturerName: users.name,
            })
            .from(presentationSchedules)
            .innerJoin(courses, eq(courses.id, presentationSchedules.courseId))
            .innerJoin(users, eq(users.id, courses.lecturerId))
            .orderBy(asc(presentationSchedules.presentationDate), asc(presentationSchedules.meetingNumber)),
        ]);

      const userMap = new Map(allUsers.map((u) => [u.id, u]));
      const allStudentsForGroups = allUsers.filter((u) => u.role === 'mahasiswa');

      const coursesList = rawCourses.map((c) => ({
        id: c.id,
        code: c.code,
        name: c.name,
        lecturerName: userMap.get(c.lecturerId)?.name ?? '',
        pjStudentId: c.pjStudentId,
        pjStudentName: c.pjStudentId ? userMap.get(c.pjStudentId)?.name ?? null : null,
        hasRps: Boolean(c.rpsOriginalName),
        rpsOriginalName: c.rpsOriginalName,
      }));

      const groupByCourseSession = new Map<string, string>();
      for (const row of allCourseGroupRows) {
        groupByCourseSession.set(`${row.courseId}:${row.sessionNumber}:${row.studentId}`, row.groupName);
      }

      const myCourseGroups = coursesList.map((c) => {
        const s1Group = groupByCourseSession.get(`${c.id}:1:${student.id}`) ?? student.groupName ?? null;
        const s2Group = groupByCourseSession.get(`${c.id}:2:${student.id}`) ?? student.groupName ?? null;

        const session1Members = s1Group
          ? allStudentsForGroups
              .filter(
                (st) => (groupByCourseSession.get(`${c.id}:1:${st.id}`) ?? st.groupName ?? null) === s1Group
              )
              .map((st) => ({ studentId: st.id, nim: st.nim ?? '', name: st.name, groupName: s1Group }))
          : [];

        const session2Members = s2Group
          ? allStudentsForGroups
              .filter(
                (st) => (groupByCourseSession.get(`${c.id}:2:${st.id}`) ?? st.groupName ?? null) === s2Group
              )
              .map((st) => ({ studentId: st.id, nim: st.nim ?? '', name: st.name, groupName: s2Group }))
          : [];

        return {
          courseId: c.id,
          courseCode: c.code,
          courseName: c.name,
          session1Group: s1Group,
          session2Group: s2Group,
          session1Members,
          session2Members,
        };
      });

      const presentationReminders = allPresentations.filter((p) => {
        const myGroup =
          groupByCourseSession.get(`${p.courseId}:${p.sessionNumber}:${student.id}`) ?? student.groupName;
        return Boolean(myGroup) && myGroup === p.groupName;
      });

      const pjCourses = coursesList
        .filter((c) => c.pjStudentId === student.id)
        .map((c) => ({
          id: c.id,
          code: c.code,
          name: c.name,
          hasRps: c.hasRps,
          rpsOriginalName: c.rpsOriginalName,
        }));

      res.json({
        student: {
          id: student.id,
          nim: student.nim ?? '',
          name: student.name,
          groupName: student.groupName,
        },
        courses: coursesList,
        pjCourses,
        announcements: annList.map((a) => ({
          ...a,
          createdAt: a.createdAt.toISOString(),
        })),
        schedules: schedList,
        myCourseGroups,
        presentationReminders: presentationReminders.map((p) => ({
          ...p,
          sessionNumber: p.sessionNumber === 2 ? 2 : 1,
        })),
      });
    })
  );

  // ============================================================
  // GROUPS OVERVIEW & SPIN WHEEL (PJ Matkul on own course + Admin only)
  // ============================================================
  router.get(
    '/groups/overview',
    requireAuth,
    requireActivePin,
    requireRole('mahasiswa', 'admin'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const user = req.user!;
      const [allUsers, rawCourses, allAssignments] = await Promise.all([
        db
          .select({
            id: users.id,
            nim: users.nim,
            name: users.name,
            role: users.role,
            groupName: users.groupName,
          })
          .from(users)
          .orderBy(asc(users.nim), asc(users.name)),
        db
          .select({
            id: courses.id,
            code: courses.code,
            name: courses.name,
            lecturerId: courses.lecturerId,
            pjStudentId: courses.pjStudentId,
          })
          .from(courses)
          .orderBy(asc(courses.code)),
        db
          .select({
            courseId: courseGroups.courseId,
            sessionNumber: courseGroups.sessionNumber,
            studentId: courseGroups.studentId,
            groupName: courseGroups.groupName,
          })
          .from(courseGroups),
      ]);

      const userMap = new Map(allUsers.map((u) => [u.id, u]));
      const studentList = allUsers.filter((u) => u.role === 'mahasiswa');

      const assignMap = new Map<string, string>();
      for (const a of allAssignments) {
        assignMap.set(`${a.courseId}:${a.sessionNumber}:${a.studentId}`, a.groupName);
      }

      const currentStudent =
        user.role === 'mahasiswa' ? studentList.find((s) => s.id === user.id) ?? null : null;

      const entries = rawCourses.map((course) => {
        const isPj = user.role === 'mahasiswa' && course.pjStudentId === user.id;
        const canSpin = user.role === 'admin' || isPj;
        const canViewAll = user.role === 'admin' || isPj;

        const buildSessionMembers = (sessionNumber: 1 | 2) => {
          if (canViewAll) {
            return studentList.map((st) => ({
              studentId: st.id,
              nim: st.nim ?? '',
              name: st.name,
              groupName: assignMap.get(`${course.id}:${sessionNumber}:${st.id}`) ?? st.groupName ?? null,
            }));
          }
          if (currentStudent) {
            const myGroup =
              assignMap.get(`${course.id}:${sessionNumber}:${currentStudent.id}`) ??
              currentStudent.groupName ??
              null;
            if (!myGroup) {
              return [
                {
                  studentId: currentStudent.id,
                  nim: currentStudent.nim ?? '',
                  name: currentStudent.name,
                  groupName: null,
                },
              ];
            }
            return studentList
              .filter(
                (st) => (assignMap.get(`${course.id}:${sessionNumber}:${st.id}`) ?? st.groupName ?? null) === myGroup
              )
              .map((st) => ({
                studentId: st.id,
                nim: st.nim ?? '',
                name: st.name,
                groupName: myGroup,
              }));
          }
          return [];
        };

        return {
          courseId: course.id,
          courseCode: course.code,
          courseName: course.name,
          lecturerName: userMap.get(course.lecturerId)?.name ?? '',
          pjStudentName: course.pjStudentId ? userMap.get(course.pjStudentId)?.name ?? null : null,
          isPj,
          canSpin,
          canViewAll,
          mySessions: {
            1: currentStudent
              ? assignMap.get(`${course.id}:1:${currentStudent.id}`) ?? currentStudent.groupName ?? null
              : null,
            2: currentStudent
              ? assignMap.get(`${course.id}:2:${currentStudent.id}`) ?? currentStudent.groupName ?? null
              : null,
          },
          sessions: {
            1: buildSessionMembers(1),
            2: buildSessionMembers(2),
          },
        };
      });

      res.json({
        role: user.role,
        selfStudent: currentStudent
          ? { id: currentStudent.id, nim: currentStudent.nim ?? '', name: currentStudent.name }
          : null,
        entries,
      });
    })
  );

  router.post(
    '/groups/spin',
    requireAuth,
    requireActivePin,
    requireRole('mahasiswa', 'admin'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const user = req.user!;
      const { courseId, sessionNumber, assignments } = req.body ?? {};
      const cId = Number(courseId);
      const sNum = Number(sessionNumber);

      if (!Number.isInteger(cId) || (sNum !== 1 && sNum !== 2)) {
        res.status(400).json({ error: 'Mata kuliah dan sesi (Sesi 1 atau Sesi 2) wajib dipilih.' });
        return;
      }

      const [course] = await db
        .select({ id: courses.id, code: courses.code, pjStudentId: courses.pjStudentId })
        .from(courses)
        .where(eq(courses.id, cId))
        .limit(1);

      if (!course) {
        res.status(404).json({ error: 'Mata kuliah tidak ditemukan.' });
        return;
      }

      if (user.role === 'mahasiswa' && course.pjStudentId !== user.id) {
        res.status(403).json({
          error: 'Akses ditolak. Fitur Spin Wheel hanya untuk PJ mata kuliah ini atau Admin.',
        });
        return;
      }

      if (!Array.isArray(assignments) || assignments.length === 0) {
        res.status(400).json({ error: 'Daftar hasil pembagian kelompok tidak valid.' });
        return;
      }

      await db.transaction(async (tx) => {
        for (const item of assignments) {
          const sId = Number(item?.studentId);
          const groupName = typeof item?.groupName === 'string' ? item.groupName.trim().slice(0, 50) : '';
          if (!Number.isInteger(sId) || !groupName) {
            throw new Error('Data mahasiswa atau nama kelompok tidak valid.');
          }
          await tx
            .insert(courseGroups)
            .values({
              courseId: cId,
              sessionNumber: sNum,
              studentId: sId,
              groupName,
              isDemo: false,
              updatedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: [courseGroups.courseId, courseGroups.sessionNumber, courseGroups.studentId],
              set: { groupName, updatedAt: new Date() },
            });
          if (sNum === 1) {
            await tx.update(users).set({ groupName }).where(eq(users.id, sId));
          }
        }
      });

      res.json({
        message: `Hasil Spin Wheel ${course.code} Sesi ${sNum} berhasil disimpan.`,
      });
    })
  );

  // ============================================================
  // SHARED RPS PREVIEW / DOWNLOAD (Directly from Cloud SQL bytea)
  // ============================================================
  router.get(
    '/courses/:courseId/rps/file',
    requireAuth,
    requireActivePin,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const courseId = Number(req.params.courseId);
      if (!Number.isInteger(courseId)) {
        res.status(400).json({ error: 'Mata kuliah tidak valid.' });
        return;
      }

      const [course] = await db
        .select({
          id: courses.id,
          lecturerId: courses.lecturerId,
          rpsOriginalName: courses.rpsOriginalName,
          rpsData: courses.rpsData,
        })
        .from(courses)
        .where(eq(courses.id, courseId))
        .limit(1);

      if (!course || !course.rpsData) {
        res.status(404).json({ error: 'RPS untuk mata kuliah ini belum tersedia.' });
        return;
      }

      const user = req.user!;
      if (user.role === 'dosen' && course.lecturerId !== user.id) {
        res.status(403).json({ error: 'Anda hanya dapat mengakses RPS mata kuliah yang Anda ampu.' });
        return;
      }

      const pdfBuffer = Buffer.isBuffer(course.rpsData) ? course.rpsData : Buffer.from(course.rpsData);
      const isDownload = req.query.download === '1';
      const safeName = sanitizeFilename(course.rpsOriginalName || 'RPS.pdf');
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `${isDownload ? 'attachment' : 'inline'}; filename="${safeName}"`);
      res.setHeader('Cache-Control', 'private, no-store');
      res.send(pdfBuffer);
    })
  );

  // ============================================================
  // PJ MATA KULIAH ROUTES
  // ============================================================
  router.get(
    '/pj/courses',
    requireAuth,
    requireActivePin,
    requireRole('mahasiswa'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const myCourses = await db
        .select({
          id: courses.id,
          code: courses.code,
          name: courses.name,
          rpsOriginalName: courses.rpsOriginalName,
          lecturerName: users.name,
        })
        .from(courses)
        .innerJoin(users, eq(users.id, courses.lecturerId))
        .where(eq(courses.pjStudentId, req.user!.id))
        .orderBy(asc(courses.code));

      if (myCourses.length === 0) {
        res.status(403).json({ error: 'Anda tidak terdaftar sebagai PJ Mata Kuliah.' });
        return;
      }

      const allStudents = await db
        .select({ id: users.id, nim: users.nim, name: users.name })
        .from(users)
        .where(eq(users.role, 'mahasiswa'))
        .orderBy(asc(users.nim), asc(users.name));

      const enriched = await Promise.all(
        myCourses.map(async (c) => {
          const [courseSlots, courseScheds, notesList, presList] = await Promise.all([
            db
              .select({
                id: assignmentSlots.id,
                courseId: assignmentSlots.courseId,
                category: assignmentSlots.category,
                meetingNumber: assignmentSlots.meetingNumber,
                title: assignmentSlots.title,
                description: assignmentSlots.description,
                deadline: assignmentSlots.deadline,
                allowGroup: assignmentSlots.allowGroup,
              })
              .from(assignmentSlots)
              .where(eq(assignmentSlots.courseId, c.id))
              .orderBy(
                sql`CASE ${assignmentSlots.category} WHEN 'Tugas' THEN 1 WHEN 'UTS' THEN 2 ELSE 3 END`,
                sql`COALESCE(${assignmentSlots.meetingNumber}, 0) ASC`
              ),
            db
              .select({
                id: schedules.id,
                dayOfWeek: schedules.dayOfWeek,
                startTime: schedules.startTime,
                endTime: schedules.endTime,
                room: schedules.room,
                note: schedules.note,
              })
              .from(schedules)
              .where(eq(schedules.courseId, c.id))
              .orderBy(asc(schedules.id)),
            db
              .select({
                id: courseNotes.id,
                courseId: courseNotes.courseId,
                noteType: courseNotes.noteType,
                meetingNumber: courseNotes.meetingNumber,
                absentStudentNames: courseNotes.absentStudentNames,
                content: courseNotes.content,
                createdAt: courseNotes.createdAt,
              })
              .from(courseNotes)
              .where(eq(courseNotes.courseId, c.id))
              .orderBy(desc(courseNotes.id)),
            db
              .select({
                id: presentationSchedules.id,
                courseId: presentationSchedules.courseId,
                meetingNumber: presentationSchedules.meetingNumber,
                sessionNumber: presentationSchedules.sessionNumber,
                groupName: presentationSchedules.groupName,
                topic: presentationSchedules.topic,
                presentationDate: presentationSchedules.presentationDate,
              })
              .from(presentationSchedules)
              .where(eq(presentationSchedules.courseId, c.id))
              .orderBy(asc(presentationSchedules.meetingNumber), asc(presentationSchedules.presentationDate)),
          ]);

          const unsubmittedBySlot = await Promise.all(
            courseSlots.map(async (sl) => {
              const detail = await buildSlotDetailAndRecap(sl.id);
              const unsubmittedStudents = detail
                ? detail.recapRows
                    .filter((r) => r.status === 'belum')
                    .map((r) => ({
                      studentId: r.studentId,
                      nim: r.nim,
                      name: r.name,
                      groupName: r.groupName,
                    }))
                : [];
              return {
                slotId: sl.id,
                category: sl.category as 'Tugas' | 'UTS' | 'UAS',
                meetingNumber: sl.meetingNumber,
                title: sl.title,
                deadline: sl.deadline,
                allowGroup: Boolean(sl.allowGroup),
                counts: detail?.counts ?? { total: 0, sudah: 0, terlambat: 0, belum: 0 },
                unsubmittedStudents,
              };
            })
          );

          return {
            id: c.id,
            code: c.code,
            name: c.name,
            lecturerName: c.lecturerName,
            hasRps: Boolean(c.rpsOriginalName),
            rpsOriginalName: c.rpsOriginalName,
            slots: courseSlots.map((sl) => ({
              ...sl,
              category: sl.category as 'Tugas' | 'UTS' | 'UAS',
              allowGroup: sl.allowGroup ? 1 : 0,
            })),
            unsubmittedBySlot,
            schedules: courseScheds,
            notes: notesList.map((n) => ({
              ...n,
              noteType: n.noteType === 'absensi' ? 'absensi' : 'catatan',
              createdAt: n.createdAt.toISOString(),
            })),
            presentations: presList.map((p) => ({
              ...p,
              sessionNumber: p.sessionNumber === 2 ? 2 : 1,
            })),
          };
        })
      );

      res.json({
        courses: enriched,
        allStudents: allStudents.map((s) => ({ id: s.id, nim: s.nim ?? '', name: s.name })),
      });
    })
  );

  router.post(
    '/pj/courses/:courseId/rps',
    requireAuth,
    requireActivePin,
    requireRole('mahasiswa'),
    (req: AuthenticatedRequest, res) => {
      void (async () => {
        try {
          const courseId = Number(req.params.courseId);
          if (!Number.isInteger(courseId)) {
            res.status(400).json({ error: 'Mata kuliah tidak valid.' });
            return;
          }

          const [course] = await db
            .select({ id: courses.id, pjStudentId: courses.pjStudentId })
            .from(courses)
            .where(eq(courses.id, courseId))
            .limit(1);

          if (!course) {
            res.status(404).json({ error: 'Mata kuliah tidak ditemukan.' });
            return;
          }
          if (course.pjStudentId !== req.user!.id) {
            res.status(403).json({ error: 'Akses ditolak. Anda bukan PJ mata kuliah ini.' });
            return;
          }

          uploadPdf.single('file')(req, res, (multerErr: unknown) => {
            void (async () => {
              try {
                if (multerErr) {
                  if (multerErr instanceof multer.MulterError && multerErr.code === 'LIMIT_FILE_SIZE') {
                    res.status(400).json({ error: 'Ukuran file RPS maksimal 10 MB.' });
                    return;
                  }
                  res.status(400).json({ error: 'Gagal memproses file RPS.' });
                  return;
                }
                const file = req.file;
                if (!file) {
                  res.status(400).json({ error: 'Pilih file PDF RPS terlebih dahulu.' });
                  return;
                }
                const errMsg = validatePdfFile(file);
                if (errMsg) {
                  res.status(400).json({ error: errMsg });
                  return;
                }

                const safeOriginal = sanitizeFilename(file.originalname || 'RPS.pdf');
                await db
                  .update(courses)
                  .set({ rpsOriginalName: safeOriginal, rpsData: file.buffer })
                  .where(eq(courses.id, course.id));

                res.json({
                  message: 'File RPS berhasil diunggah untuk mata kuliah ini.',
                  rpsOriginalName: safeOriginal,
                });
              } catch (err) {
                console.error('PJ RPS upload error:', err);
                res.status(500).json({ error: 'Gagal menyimpan RPS ke database cloud.' });
              }
            })();
          });
        } catch (err) {
          console.error('PJ RPS auth error:', err);
          res.status(500).json({ error: 'Gagal memverifikasi akses RPS.' });
        }
      })();
    }
  );

  router.patch(
    '/pj/slots/:slotId/deadline',
    requireAuth,
    requireActivePin,
    requireRole('mahasiswa'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const slotId = Number(req.params.slotId);
      const { deadline } = req.body ?? {};
      if (!Number.isInteger(slotId) || typeof deadline !== 'string') {
        res.status(400).json({ error: 'Data deadline tidak valid.' });
        return;
      }

      const parsedDate = new Date(deadline);
      if (Number.isNaN(parsedDate.getTime())) {
        res.status(400).json({ error: 'Format tanggal & waktu deadline tidak valid.' });
        return;
      }

      const [slot] = await db
        .select({ id: assignmentSlots.id, pjStudentId: courses.pjStudentId })
        .from(assignmentSlots)
        .innerJoin(courses, eq(courses.id, assignmentSlots.courseId))
        .where(eq(assignmentSlots.id, slotId))
        .limit(1);

      if (!slot) {
        res.status(404).json({ error: 'Folder tugas tidak ditemukan.' });
        return;
      }
      if (slot.pjStudentId !== req.user!.id) {
        res.status(403).json({
          error: 'Akses ditolak. Anda hanya dapat mengubah deadline mata kuliah yang Anda tangani.',
        });
        return;
      }

      await db
        .update(assignmentSlots)
        .set({ deadline: parsedDate.toISOString() })
        .where(eq(assignmentSlots.id, slot.id));
      res.json({ message: 'Deadline berhasil diperbarui.', deadline: parsedDate.toISOString() });
    })
  );

  router.post(
    '/pj/courses/:courseId/slots',
    requireAuth,
    requireActivePin,
    requireRole('mahasiswa'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const courseId = Number(req.params.courseId);
      const { meetingNumber, title, description, deadline, allowGroup } = req.body ?? {};
      const mNum = Number(meetingNumber);

      if (!Number.isInteger(courseId)) {
        res.status(400).json({ error: 'Mata kuliah tidak valid.' });
        return;
      }
      if (!Number.isInteger(mNum) || mNum < 1 || mNum > 16) {
        res.status(400).json({ error: 'Nomor pertemuan harus berupa angka 1 hingga 16.' });
        return;
      }
      if (typeof title !== 'string' || title.trim().length < 2 || title.trim().length > 200) {
        res.status(400).json({ error: 'Nama tugas harus terdiri dari 2 hingga 200 karakter.' });
        return;
      }
      if (typeof deadline !== 'string') {
        res.status(400).json({ error: 'Deadline wajib diisi.' });
        return;
      }
      const parsedDate = new Date(deadline);
      if (Number.isNaN(parsedDate.getTime())) {
        res.status(400).json({ error: 'Format tanggal & waktu deadline tidak valid.' });
        return;
      }

      const [course] = await db
        .select({ id: courses.id, code: courses.code, pjStudentId: courses.pjStudentId })
        .from(courses)
        .where(eq(courses.id, courseId))
        .limit(1);

      if (!course) {
        res.status(404).json({ error: 'Mata kuliah tidak ditemukan.' });
        return;
      }
      if (course.pjStudentId !== req.user!.id) {
        res.status(403).json({
          error: 'Akses ditolak. Hanya PJ mata kuliah ini yang dapat menambah folder tugas.',
        });
        return;
      }

      const cleanTitle = title.trim();
      const cleanDesc =
        typeof description === 'string' && description.trim()
          ? description.trim().slice(0, 500)
          : `Unggah dokumen PDF maksimal 10 MB untuk Pertemuan ${mNum}.`;

      const [inserted] = await db
        .insert(assignmentSlots)
        .values({
          courseId,
          category: 'Tugas',
          meetingNumber: mNum,
          title: cleanTitle,
          description: cleanDesc,
          deadline: parsedDate.toISOString(),
          allowGroup: Boolean(allowGroup),
          isDemo: false,
        })
        .returning({ id: assignmentSlots.id });

      res.status(201).json({
        id: inserted.id,
        message: `Folder tugas "${cleanTitle}" (Pertemuan ${mNum}) berhasil ditambahkan.`,
      });
    })
  );

  router.patch(
    '/pj/slots/:slotId',
    requireAuth,
    requireActivePin,
    requireRole('mahasiswa'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const slotId = Number(req.params.slotId);
      const { title, deadline, meetingNumber, allowGroup, description } = req.body ?? {};

      if (!Number.isInteger(slotId)) {
        res.status(400).json({ error: 'ID folder tugas tidak valid.' });
        return;
      }

      const [slot] = await db
        .select({
          id: assignmentSlots.id,
          category: assignmentSlots.category,
          meetingNumber: assignmentSlots.meetingNumber,
          title: assignmentSlots.title,
          description: assignmentSlots.description,
          deadline: assignmentSlots.deadline,
          allowGroup: assignmentSlots.allowGroup,
          pjStudentId: courses.pjStudentId,
        })
        .from(assignmentSlots)
        .innerJoin(courses, eq(courses.id, assignmentSlots.courseId))
        .where(eq(assignmentSlots.id, slotId))
        .limit(1);

      if (!slot) {
        res.status(404).json({ error: 'Folder tugas tidak ditemukan.' });
        return;
      }
      if (slot.pjStudentId !== req.user!.id) {
        res.status(403).json({
          error: 'Akses ditolak. Anda hanya dapat mengubah tugas mata kuliah yang Anda tangani.',
        });
        return;
      }

      if (
        title === undefined &&
        deadline === undefined &&
        meetingNumber === undefined &&
        allowGroup === undefined &&
        description === undefined
      ) {
        res.status(400).json({
          error: 'Minimal satu perubahan (nama tugas, deadline, pertemuan, atau jenis) harus diisi.',
        });
        return;
      }

      let nextTitle = slot.title;
      if (title !== undefined) {
        if (typeof title !== 'string' || title.trim().length < 2 || title.trim().length > 200) {
          res.status(400).json({ error: 'Nama tugas harus terdiri dari 2 hingga 200 karakter.' });
          return;
        }
        nextTitle = title.trim();
      }

      let nextDeadline = slot.deadline;
      if (deadline !== undefined) {
        if (typeof deadline !== 'string') {
          res.status(400).json({ error: 'Format deadline tidak valid.' });
          return;
        }
        const parsedDate = new Date(deadline);
        if (Number.isNaN(parsedDate.getTime())) {
          res.status(400).json({ error: 'Format tanggal & waktu deadline tidak valid.' });
          return;
        }
        nextDeadline = parsedDate.toISOString();
      }

      let nextMeeting = slot.meetingNumber;
      if (meetingNumber !== undefined && slot.category === 'Tugas') {
        const parsedMeeting = Number(meetingNumber);
        if (!Number.isInteger(parsedMeeting) || parsedMeeting < 1 || parsedMeeting > 16) {
          res.status(400).json({ error: 'Nomor pertemuan tugas harus antara 1 hingga 16.' });
          return;
        }
        nextMeeting = parsedMeeting;
      }

      const nextAllowGroup = allowGroup !== undefined ? Boolean(allowGroup) : slot.allowGroup;
      const nextDescription =
        typeof description === 'string' ? description.trim().slice(0, 500) : slot.description;

      await db
        .update(assignmentSlots)
        .set({
          title: nextTitle,
          description: nextDescription,
          deadline: nextDeadline,
          meetingNumber: nextMeeting,
          allowGroup: nextAllowGroup,
        })
        .where(eq(assignmentSlots.id, slot.id));

      res.json({
        message: 'Folder tugas & deadline berhasil diperbarui.',
        title: nextTitle,
        deadline: nextDeadline,
        meetingNumber: nextMeeting,
        allowGroup: nextAllowGroup,
      });
    })
  );

  router.delete(
    '/pj/slots/:slotId',
    requireAuth,
    requireActivePin,
    requireRole('mahasiswa'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const slotId = Number(req.params.slotId);
      if (!Number.isInteger(slotId)) {
        res.status(400).json({ error: 'ID folder tugas tidak valid.' });
        return;
      }

      const [slot] = await db
        .select({
          id: assignmentSlots.id,
          category: assignmentSlots.category,
          pjStudentId: courses.pjStudentId,
        })
        .from(assignmentSlots)
        .innerJoin(courses, eq(courses.id, assignmentSlots.courseId))
        .where(eq(assignmentSlots.id, slotId))
        .limit(1);

      if (!slot) {
        res.status(404).json({ error: 'Folder tugas tidak ditemukan.' });
        return;
      }
      if (slot.pjStudentId !== req.user!.id) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }
      if (slot.category !== 'Tugas') {
        res.status(400).json({ error: 'Folder UTS dan UAS tidak dapat dihapus oleh PJ.' });
        return;
      }

      await db.delete(assignmentSlots).where(eq(assignmentSlots.id, slotId));
      res.json({ message: 'Folder tugas berhasil dihapus.' });
    })
  );

  router.patch(
    '/pj/courses/:courseId/room',
    requireAuth,
    requireActivePin,
    requireRole('mahasiswa'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const courseId = Number(req.params.courseId);
      const { scheduleId, room } = req.body ?? {};
      if (!Number.isInteger(courseId) || typeof room !== 'string' || !room.trim()) {
        res.status(400).json({ error: 'Nama ruang kelas wajib diisi.' });
        return;
      }

      const [course] = await db
        .select({ id: courses.id, code: courses.code, pjStudentId: courses.pjStudentId })
        .from(courses)
        .where(eq(courses.id, courseId))
        .limit(1);

      if (!course) {
        res.status(404).json({ error: 'Mata kuliah tidak ditemukan.' });
        return;
      }
      if (course.pjStudentId !== req.user!.id) {
        res.status(403).json({
          error: 'Akses ditolak. Anda hanya dapat mengubah ruang kelas mata kuliah yang Anda PJ-i.',
        });
        return;
      }

      const cleanRoom = room.trim().slice(0, 100);
      if (scheduleId && Number.isInteger(Number(scheduleId))) {
        const updated = await db
          .update(schedules)
          .set({ room: cleanRoom })
          .where(and(eq(schedules.id, Number(scheduleId)), eq(schedules.courseId, courseId)))
          .returning({ id: schedules.id });
        if (updated.length === 0) {
          res.status(404).json({ error: 'Jadwal tidak ditemukan pada mata kuliah ini.' });
          return;
        }
      } else {
        const existing = await db
          .select({ id: schedules.id })
          .from(schedules)
          .where(eq(schedules.courseId, courseId));
        if (existing.length > 0) {
          await db.update(schedules).set({ room: cleanRoom }).where(eq(schedules.courseId, courseId));
        } else {
          await db.insert(schedules).values({
            dayOfWeek: 'Senin',
            startTime: '08:00',
            endTime: '09:40',
            courseId,
            room: cleanRoom,
            note: 'Diperbarui oleh PJ Mata Kuliah',
            isDemo: false,
          });
        }
      }

      res.json({ message: `Ruang kelas ${course.code} berhasil diperbarui ke ${cleanRoom}.` });
    })
  );

  router.post(
    '/pj/courses/:courseId/notes',
    requireAuth,
    requireActivePin,
    requireRole('mahasiswa'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const courseId = Number(req.params.courseId);
      const { noteType, meetingNumber, absentStudentNames, content } = req.body ?? {};
      if (!Number.isInteger(courseId) || typeof content !== 'string' || !content.trim()) {
        res.status(400).json({ error: 'Isi catatan wajib diisi.' });
        return;
      }

      const [course] = await db
        .select({ id: courses.id, pjStudentId: courses.pjStudentId })
        .from(courses)
        .where(eq(courses.id, courseId))
        .limit(1);

      if (!course) {
        res.status(404).json({ error: 'Mata kuliah tidak ditemukan.' });
        return;
      }
      if (course.pjStudentId !== req.user!.id) {
        res.status(403).json({ error: 'Akses ditolak. Hanya PJ mata kuliah yang dapat menambah catatan.' });
        return;
      }

      const cleanType = noteType === 'absensi' ? 'absensi' : 'catatan';
      const mNum = meetingNumber ? Number(meetingNumber) : null;
      const cleanAbsent = typeof absentStudentNames === 'string' ? absentStudentNames.trim().slice(0, 400) : '';
      const cleanContent = content.trim().slice(0, 1000);

      const [inserted] = await db
        .insert(courseNotes)
        .values({
          courseId,
          authorStudentId: req.user!.id,
          noteType: cleanType,
          meetingNumber: mNum && Number.isInteger(mNum) ? mNum : null,
          absentStudentNames: cleanAbsent,
          content: cleanContent,
          isDemo: false,
        })
        .returning({ id: courseNotes.id });

      res.status(201).json({ id: inserted.id, message: 'Catatan berhasil disimpan.' });
    })
  );

  router.delete(
    '/pj/courses/:courseId/notes/:noteId',
    requireAuth,
    requireActivePin,
    requireRole('mahasiswa'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const courseId = Number(req.params.courseId);
      const noteId = Number(req.params.noteId);
      if (!Number.isInteger(courseId) || !Number.isInteger(noteId)) {
        res.status(400).json({ error: 'Parameter catatan tidak valid.' });
        return;
      }

      const [course] = await db
        .select({ id: courses.id, pjStudentId: courses.pjStudentId })
        .from(courses)
        .where(eq(courses.id, courseId))
        .limit(1);
      if (!course || course.pjStudentId !== req.user!.id) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }

      await db
        .delete(courseNotes)
        .where(and(eq(courseNotes.id, noteId), eq(courseNotes.courseId, courseId)));
      res.json({ message: 'Catatan berhasil dihapus.' });
    })
  );

  router.post(
    '/pj/courses/:courseId/presentations',
    requireAuth,
    requireActivePin,
    requireRole('mahasiswa'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const courseId = Number(req.params.courseId);
      const { meetingNumber, sessionNumber, groupName, topic, presentationDate } = req.body ?? {};
      const mNum = Number(meetingNumber);
      const sNum = Number(sessionNumber) === 2 ? 2 : 1;

      if (
        !Number.isInteger(courseId) ||
        !Number.isInteger(mNum) ||
        mNum < 1 ||
        typeof groupName !== 'string' ||
        !groupName.trim() ||
        typeof presentationDate !== 'string'
      ) {
        res.status(400).json({ error: 'Pertemuan, nama kelompok, dan tanggal presentasi wajib diisi.' });
        return;
      }

      const parsedDate = new Date(presentationDate);
      if (Number.isNaN(parsedDate.getTime())) {
        res.status(400).json({ error: 'Format tanggal presentasi tidak valid.' });
        return;
      }

      const [course] = await db
        .select({ id: courses.id, pjStudentId: courses.pjStudentId })
        .from(courses)
        .where(eq(courses.id, courseId))
        .limit(1);
      if (!course || course.pjStudentId !== req.user!.id) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }

      const [inserted] = await db
        .insert(presentationSchedules)
        .values({
          courseId,
          meetingNumber: mNum,
          sessionNumber: sNum,
          groupName: groupName.trim().slice(0, 50),
          topic: typeof topic === 'string' ? topic.trim().slice(0, 200) : '',
          presentationDate: parsedDate.toISOString(),
          isDemo: false,
        })
        .returning({ id: presentationSchedules.id });

      res.status(201).json({
        id: inserted.id,
        message: 'Jadwal presentasi mingguan berhasil ditambahkan.',
      });
    })
  );

  router.delete(
    '/pj/courses/:courseId/presentations/:presId',
    requireAuth,
    requireActivePin,
    requireRole('mahasiswa'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const courseId = Number(req.params.courseId);
      const presId = Number(req.params.presId);
      if (!Number.isInteger(courseId) || !Number.isInteger(presId)) {
        res.status(400).json({ error: 'Parameter jadwal presentasi tidak valid.' });
        return;
      }

      const [course] = await db
        .select({ id: courses.id, pjStudentId: courses.pjStudentId })
        .from(courses)
        .where(eq(courses.id, courseId))
        .limit(1);
      if (!course || course.pjStudentId !== req.user!.id) {
        res.status(403).json({ error: 'Akses ditolak.' });
        return;
      }

      await db
        .delete(presentationSchedules)
        .where(
          and(eq(presentationSchedules.id, presId), eq(presentationSchedules.courseId, courseId))
        );
      res.json({ message: 'Jadwal presentasi berhasil dihapus.' });
    })
  );

  // ============================================================
  // ADMIN FULL MANAGEMENT ROUTES
  // ============================================================
  router.get(
    '/admin/management',
    requireAuth,
    requireActivePin,
    requireRole('admin'),
    asyncHandler(async (_req, res) => {
      const [allUsers, rawCourses, slotsList, annList, schedList, filesList] = await Promise.all([
        db
          .select({
            id: users.id,
            nim: users.nim,
            name: users.name,
            role: users.role,
            groupName: users.groupName,
            mustChangePin: users.mustChangePin,
            isDemo: users.isDemo,
          })
          .from(users)
          .orderBy(asc(users.nim), asc(users.name)),
        db
          .select({
            id: courses.id,
            code: courses.code,
            name: courses.name,
            lecturerId: courses.lecturerId,
            pjStudentId: courses.pjStudentId,
            rpsOriginalName: courses.rpsOriginalName,
          })
          .from(courses)
          .orderBy(asc(courses.code)),
        db
          .select({
            id: assignmentSlots.id,
            courseId: assignmentSlots.courseId,
            courseCode: courses.code,
            courseName: courses.name,
            category: assignmentSlots.category,
            meetingNumber: assignmentSlots.meetingNumber,
            title: assignmentSlots.title,
            description: assignmentSlots.description,
            deadline: assignmentSlots.deadline,
            allowGroup: assignmentSlots.allowGroup,
          })
          .from(assignmentSlots)
          .innerJoin(courses, eq(courses.id, assignmentSlots.courseId))
          .orderBy(
            asc(courses.code),
            sql`CASE ${assignmentSlots.category} WHEN 'Tugas' THEN 1 WHEN 'UTS' THEN 2 ELSE 3 END`,
            sql`COALESCE(${assignmentSlots.meetingNumber}, 0) ASC`
          ),
        db
          .select({
            id: announcements.id,
            title: announcements.title,
            content: announcements.content,
            authorLabel: announcements.authorLabel,
            isPinned: announcements.isPinned,
            createdAt: announcements.createdAt,
          })
          .from(announcements)
          .orderBy(desc(announcements.isPinned), desc(announcements.id)),
        db
          .select({
            id: schedules.id,
            dayOfWeek: schedules.dayOfWeek,
            startTime: schedules.startTime,
            endTime: schedules.endTime,
            courseId: schedules.courseId,
            room: schedules.room,
            note: schedules.note,
            courseCode: courses.code,
            courseName: courses.name,
          })
          .from(schedules)
          .innerJoin(courses, eq(courses.id, schedules.courseId))
          .orderBy(
            sql`CASE ${schedules.dayOfWeek}
              WHEN 'Senin' THEN 1 WHEN 'Selasa' THEN 2 WHEN 'Rabu' THEN 3
              WHEN 'Kamis' THEN 4 WHEN 'Jumat' THEN 5 WHEN 'Sabtu' THEN 6 ELSE 7 END`,
            asc(schedules.startTime)
          ),
        db
          .select({
            id: submissions.id,
            slotId: submissions.slotId,
            studentId: submissions.studentId,
            submissionType: submissions.submissionType,
            groupName: submissions.groupName,
            originalFilename: submissions.originalFilename,
            fileSize: submissions.fileSize,
            uploadedAt: submissions.uploadedAt,
            updatedAt: submissions.updatedAt,
            studentName: users.name,
            studentNim: users.nim,
            category: assignmentSlots.category,
            meetingNumber: assignmentSlots.meetingNumber,
            slotTitle: assignmentSlots.title,
            courseCode: courses.code,
            courseName: courses.name,
          })
          .from(submissions)
          .innerJoin(users, eq(users.id, submissions.studentId))
          .innerJoin(assignmentSlots, eq(assignmentSlots.id, submissions.slotId))
          .innerJoin(courses, eq(courses.id, assignmentSlots.courseId))
          .orderBy(desc(submissions.uploadedAt)),
      ]);

      const userMap = new Map(allUsers.map((u) => [u.id, u]));

      res.json({
        courses: rawCourses.map((c) => ({
          id: c.id,
          code: c.code,
          name: c.name,
          lecturerId: c.lecturerId,
          pjStudentId: c.pjStudentId,
          rpsOriginalName: c.rpsOriginalName,
          lecturerName: userMap.get(c.lecturerId)?.name ?? '',
          pjStudentName: c.pjStudentId ? userMap.get(c.pjStudentId)?.name ?? null : null,
          hasRps: Boolean(c.rpsOriginalName),
        })),
        students: allUsers
          .filter((u) => u.role === 'mahasiswa')
          .map((s) => ({
            id: s.id,
            nim: s.nim ?? '',
            name: s.name,
            groupName: s.groupName,
            mustChangePin: s.mustChangePin ? 1 : 0,
            isDemo: s.isDemo ? 1 : 0,
          })),
        lecturers: allUsers
          .filter((u) => u.role === 'dosen')
          .map((l) => ({
            id: l.id,
            name: l.name,
            mustChangePin: l.mustChangePin ? 1 : 0,
            isDemo: l.isDemo ? 1 : 0,
          })),
        slots: slotsList.map((sl) => ({ ...sl, allowGroup: sl.allowGroup ? 1 : 0 })),
        announcements: annList.map((a) => ({
          ...a,
          isPinned: a.isPinned ? 1 : 0,
          createdAt: a.createdAt.toISOString(),
        })),
        schedules: schedList,
        files: filesList.map((f) => ({ ...f, studentNim: f.studentNim ?? '' })),
      });
    })
  );

  // --- Admin: Students CRUD (role='mahasiswa' in `users`) ---
  router.post(
    '/admin/students',
    requireAuth,
    requireActivePin,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const { nim, name, pin, groupName } = req.body ?? {};
      if (typeof nim !== 'string' || typeof name !== 'string' || typeof pin !== 'string') {
        res.status(400).json({ error: 'NIM, nama, dan PIN awal wajib diisi.' });
        return;
      }
      const cleanNim = nim.trim();
      const cleanName = name.trim();
      const cleanPin = pin.trim();
      const cleanGroup = typeof groupName === 'string' && groupName.trim() ? groupName.trim() : null;

      if (!cleanNim || !cleanName || cleanPin.length < 6) {
        res.status(400).json({ error: 'NIM dan nama tidak boleh kosong, dan PIN minimal 6 karakter.' });
        return;
      }

      try {
        const [inserted] = await db
          .insert(users)
          .values({
            nim: cleanNim,
            name: cleanName,
            role: 'mahasiswa',
            pinHash: hashPin(cleanPin),
            mustChangePin: true,
            groupName: cleanGroup,
            isDemo: false,
          })
          .returning({ id: users.id });
        res.status(201).json({ id: inserted.id, message: 'Mahasiswa berhasil ditambahkan.' });
      } catch {
        res.status(409).json({ error: 'NIM tersebut sudah terdaftar.' });
      }
    })
  );

  router.put(
    '/admin/students/:id',
    requireAuth,
    requireActivePin,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const { nim, name, groupName } = req.body ?? {};
      if (!Number.isInteger(id) || typeof nim !== 'string' || typeof name !== 'string') {
        res.status(400).json({ error: 'Data mahasiswa tidak valid.' });
        return;
      }
      const cleanGroup = typeof groupName === 'string' && groupName.trim() ? groupName.trim() : null;
      try {
        const updated = await db
          .update(users)
          .set({ nim: nim.trim(), name: name.trim(), groupName: cleanGroup })
          .where(and(eq(users.id, id), eq(users.role, 'mahasiswa')))
          .returning({ id: users.id });
        if (updated.length === 0) {
          res.status(404).json({ error: 'Mahasiswa tidak ditemukan.' });
          return;
        }
        res.json({ message: 'Data mahasiswa berhasil diperbarui.' });
      } catch {
        res.status(409).json({ error: 'NIM sudah digunakan oleh mahasiswa lain.' });
      }
    })
  );

  router.delete(
    '/admin/students/:id',
    requireAuth,
    requireActivePin,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) {
        res.status(400).json({ error: 'ID mahasiswa tidak valid.' });
        return;
      }
      const deleted = await db
        .delete(users)
        .where(and(eq(users.id, id), eq(users.role, 'mahasiswa')))
        .returning({ id: users.id });
      if (deleted.length === 0) {
        res.status(404).json({ error: 'Mahasiswa tidak ditemukan.' });
        return;
      }
      res.json({ message: 'Mahasiswa berhasil dihapus.' });
    })
  );

  // --- Admin: Lecturers CRUD (role='dosen' in `users`) ---
  router.post(
    '/admin/lecturers',
    requireAuth,
    requireActivePin,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const { name, pin } = req.body ?? {};
      if (typeof name !== 'string' || typeof pin !== 'string' || !name.trim() || pin.trim().length < 6) {
        res.status(400).json({ error: 'Nama dosen wajib diisi dan PIN minimal 6 karakter.' });
        return;
      }
      const cleanName = name.trim();
      const existing = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.role, 'dosen'), sql`LOWER(${users.name}) = LOWER(${cleanName})`))
        .limit(1);
      if (existing.length > 0) {
        res.status(409).json({ error: 'Nama dosen sudah terdaftar.' });
        return;
      }

      const [inserted] = await db
        .insert(users)
        .values({
          name: cleanName,
          nim: null,
          role: 'dosen',
          pinHash: hashPin(pin.trim()),
          mustChangePin: true,
          isDemo: false,
        })
        .returning({ id: users.id });
      res.status(201).json({ id: inserted.id, message: 'Dosen berhasil ditambahkan.' });
    })
  );

  router.put(
    '/admin/lecturers/:id',
    requireAuth,
    requireActivePin,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const { name } = req.body ?? {};
      if (!Number.isInteger(id) || typeof name !== 'string' || !name.trim()) {
        res.status(400).json({ error: 'Nama dosen tidak valid.' });
        return;
      }
      const cleanName = name.trim();
      const dup = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.role, 'dosen'), ne(users.id, id), sql`LOWER(${users.name}) = LOWER(${cleanName})`))
        .limit(1);
      if (dup.length > 0) {
        res.status(409).json({ error: 'Nama dosen sudah digunakan.' });
        return;
      }

      const updated = await db
        .update(users)
        .set({ name: cleanName })
        .where(and(eq(users.id, id), eq(users.role, 'dosen')))
        .returning({ id: users.id });
      if (updated.length === 0) {
        res.status(404).json({ error: 'Dosen tidak ditemukan.' });
        return;
      }
      res.json({ message: 'Nama dosen berhasil diperbarui.' });
    })
  );

  router.delete(
    '/admin/lecturers/:id',
    requireAuth,
    requireActivePin,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) {
        res.status(400).json({ error: 'ID dosen tidak valid.' });
        return;
      }
      const deleted = await db
        .delete(users)
        .where(and(eq(users.id, id), eq(users.role, 'dosen')))
        .returning({ id: users.id });
      if (deleted.length === 0) {
        res.status(404).json({ error: 'Dosen tidak ditemukan.' });
        return;
      }
      res.json({ message: 'Dosen berhasil dihapus.' });
    })
  );

  // --- Admin: Courses CRUD & RPS ---
  router.post(
    '/admin/courses',
    requireAuth,
    requireActivePin,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const { code, name, lecturerId, pjStudentId } = req.body ?? {};
      const lecId = Number(lecturerId);
      const pjId = pjStudentId ? Number(pjStudentId) : null;
      if (
        typeof code !== 'string' ||
        typeof name !== 'string' ||
        !code.trim() ||
        !name.trim() ||
        !Number.isInteger(lecId)
      ) {
        res.status(400).json({ error: 'Kode, nama mata kuliah, dan dosen pengampu wajib diisi.' });
        return;
      }
      try {
        const createdCourse = await db.transaction(async (tx) => {
          const [c] = await tx
            .insert(courses)
            .values({
              code: code.trim().toUpperCase(),
              name: name.trim(),
              lecturerId: lecId,
              pjStudentId: pjId,
              isDemo: false,
            })
            .returning({ id: courses.id });

          const in14 = new Date(Date.now() + 14 * 86400000).toISOString();
          const in30 = new Date(Date.now() + 30 * 86400000).toISOString();
          await tx.insert(assignmentSlots).values([
            {
              courseId: c.id,
              category: 'UTS',
              meetingNumber: 8,
              title: `Ujian Tengah Semester (Pertemuan 8) — ${name.trim()}`,
              description: 'Kumpulkan berkas UTS (Pertemuan 8) format PDF.',
              deadline: in14,
              allowGroup: false,
              isDemo: false,
            },
            {
              courseId: c.id,
              category: 'UAS',
              meetingNumber: 16,
              title: `Ujian Akhir Semester (Pertemuan 16) — ${name.trim()}`,
              description: 'Kumpulkan berkas UAS (Pertemuan 16) format PDF.',
              deadline: in30,
              allowGroup: true,
              isDemo: false,
            },
          ]);
          return c;
        });

        res.status(201).json({
          id: createdCourse.id,
          message: 'Mata kuliah beserta folder UTS (P8) & UAS (P16) berhasil ditambahkan.',
        });
      } catch {
        res.status(409).json({ error: 'Kode mata kuliah sudah digunakan.' });
      }
    })
  );

  router.put(
    '/admin/courses/:id',
    requireAuth,
    requireActivePin,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const { code, name, lecturerId, pjStudentId } = req.body ?? {};
      const lecId = Number(lecturerId);
      const pjId = pjStudentId ? Number(pjStudentId) : null;
      if (!Number.isInteger(id) || typeof code !== 'string' || typeof name !== 'string' || !Number.isInteger(lecId)) {
        res.status(400).json({ error: 'Data mata kuliah tidak valid.' });
        return;
      }
      try {
        const updated = await db
          .update(courses)
          .set({
            code: code.trim().toUpperCase(),
            name: name.trim(),
            lecturerId: lecId,
            pjStudentId: pjId,
          })
          .where(eq(courses.id, id))
          .returning({ id: courses.id });
        if (updated.length === 0) {
          res.status(404).json({ error: 'Mata kuliah tidak ditemukan.' });
          return;
        }
        res.json({ message: 'Mata kuliah berhasil diperbarui.' });
      } catch {
        res.status(409).json({ error: 'Kode mata kuliah sudah digunakan.' });
      }
    })
  );

  router.delete(
    '/admin/courses/:id',
    requireAuth,
    requireActivePin,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) {
        res.status(400).json({ error: 'ID mata kuliah tidak valid.' });
        return;
      }
      const deleted = await db.delete(courses).where(eq(courses.id, id)).returning({ id: courses.id });
      if (deleted.length === 0) {
        res.status(404).json({ error: 'Mata kuliah tidak ditemukan.' });
        return;
      }
      res.json({ message: 'Mata kuliah berhasil dihapus.' });
    })
  );

  router.post(
    '/admin/courses/:id/rps',
    requireAuth,
    requireActivePin,
    requireRole('admin'),
    (req, res) => {
      void (async () => {
        try {
          const courseId = Number(req.params.id);
          if (!Number.isInteger(courseId)) {
            res.status(400).json({ error: 'Mata kuliah tidak valid.' });
            return;
          }
          const [course] = await db
            .select({ id: courses.id })
            .from(courses)
            .where(eq(courses.id, courseId))
            .limit(1);
          if (!course) {
            res.status(404).json({ error: 'Mata kuliah tidak ditemukan.' });
            return;
          }

          uploadPdf.single('file')(req, res, (multerErr: unknown) => {
            void (async () => {
              try {
                if (multerErr) {
                  res.status(400).json({ error: 'Gagal memproses file RPS (maks. 10 MB).' });
                  return;
                }
                const file = req.file;
                if (!file) {
                  res.status(400).json({ error: 'Pilih file PDF RPS.' });
                  return;
                }
                const errMsg = validatePdfFile(file);
                if (errMsg) {
                  res.status(400).json({ error: errMsg });
                  return;
                }
                const safeOriginal = sanitizeFilename(file.originalname || 'RPS.pdf');
                await db
                  .update(courses)
                  .set({ rpsOriginalName: safeOriginal, rpsData: file.buffer })
                  .where(eq(courses.id, course.id));
                res.json({ message: 'File RPS berhasil diperbarui.' });
              } catch (err) {
                console.error('Admin RPS upload error:', err);
                res.status(500).json({ error: 'Gagal menyimpan RPS ke database cloud.' });
              }
            })();
          });
        } catch (err) {
          console.error('Admin RPS error:', err);
          res.status(500).json({ error: 'Gagal memproses permintaan RPS.' });
        }
      })();
    }
  );

  // --- Admin: Assignment Slots / Pertemuan CRUD ---
  router.post(
    '/admin/slots',
    requireAuth,
    requireActivePin,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const { courseId, category, meetingNumber, title, description, deadline, allowGroup } = req.body ?? {};
      const cId = Number(courseId);
      const cat = category === 'UTS' || category === 'UAS' ? category : 'Tugas';
      const mNum = cat === 'Tugas' ? Number(meetingNumber) : cat === 'UTS' ? 8 : 16;

      if (!Number.isInteger(cId) || typeof title !== 'string' || !title.trim() || typeof deadline !== 'string') {
        res.status(400).json({ error: 'Mata kuliah, judul tugas, dan deadline wajib diisi.' });
        return;
      }
      if (cat === 'Tugas' && (!Number.isInteger(mNum) || mNum < 1)) {
        res.status(400).json({ error: 'Nomor pertemuan harus berupa angka positif untuk kategori Tugas.' });
        return;
      }
      const d = new Date(deadline);
      if (Number.isNaN(d.getTime())) {
        res.status(400).json({ error: 'Format deadline tidak valid.' });
        return;
      }

      const [inserted] = await db
        .insert(assignmentSlots)
        .values({
          courseId: cId,
          category: cat,
          meetingNumber: mNum,
          title: title.trim(),
          description: typeof description === 'string' ? description.trim() : '',
          deadline: d.toISOString(),
          allowGroup: Boolean(allowGroup),
          isDemo: false,
        })
        .returning({ id: assignmentSlots.id });

      res.status(201).json({
        id: inserted.id,
        message: 'Pertemuan / folder tugas berhasil ditambahkan.',
      });
    })
  );

  router.put(
    '/admin/slots/:id',
    requireAuth,
    requireActivePin,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const { title, description, deadline, allowGroup, meetingNumber } = req.body ?? {};
      if (!Number.isInteger(id) || typeof title !== 'string' || !title.trim() || typeof deadline !== 'string') {
        res.status(400).json({ error: 'Data folder tugas tidak valid.' });
        return;
      }
      const d = new Date(deadline);
      if (Number.isNaN(d.getTime())) {
        res.status(400).json({ error: 'Format deadline tidak valid.' });
        return;
      }
      const [existing] = await db
        .select({ category: assignmentSlots.category, meetingNumber: assignmentSlots.meetingNumber })
        .from(assignmentSlots)
        .where(eq(assignmentSlots.id, id))
        .limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Folder tugas tidak ditemukan.' });
        return;
      }

      const nextMeeting =
        existing.category === 'Tugas' && meetingNumber ? Number(meetingNumber) : existing.meetingNumber;
      await db
        .update(assignmentSlots)
        .set({
          title: title.trim(),
          description: typeof description === 'string' ? description.trim() : '',
          deadline: d.toISOString(),
          allowGroup: Boolean(allowGroup),
          meetingNumber: nextMeeting,
        })
        .where(eq(assignmentSlots.id, id));

      res.json({ message: 'Folder tugas & deadline berhasil diperbarui.' });
    })
  );

  router.delete(
    '/admin/slots/:id',
    requireAuth,
    requireActivePin,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) {
        res.status(400).json({ error: 'ID folder tidak valid.' });
        return;
      }
      const deleted = await db
        .delete(assignmentSlots)
        .where(eq(assignmentSlots.id, id))
        .returning({ id: assignmentSlots.id });
      if (deleted.length === 0) {
        res.status(404).json({ error: 'Folder tugas tidak ditemukan.' });
        return;
      }
      res.json({ message: 'Folder tugas berhasil dihapus.' });
    })
  );

  // --- Admin: Announcements CRUD ---
  router.post(
    '/admin/announcements',
    requireAuth,
    requireActivePin,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const { title, content, isPinned } = req.body ?? {};
      if (typeof title !== 'string' || typeof content !== 'string' || !title.trim() || !content.trim()) {
        res.status(400).json({ error: 'Judul dan isi pengumuman wajib diisi.' });
        return;
      }
      const [inserted] = await db
        .insert(announcements)
        .values({
          title: title.trim(),
          content: content.trim(),
          authorLabel: 'Admin Kelas MPI 3B',
          isPinned: Boolean(isPinned),
          isDemo: false,
        })
        .returning({ id: announcements.id });
      res.status(201).json({ id: inserted.id, message: 'Pengumuman berhasil diterbitkan.' });
    })
  );

  router.delete(
    '/admin/announcements/:id',
    requireAuth,
    requireActivePin,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) {
        res.status(400).json({ error: 'ID pengumuman tidak valid.' });
        return;
      }
      await db.delete(announcements).where(eq(announcements.id, id));
      res.json({ message: 'Pengumuman berhasil dihapus.' });
    })
  );

  // --- Admin: Schedules CRUD ---
  router.post(
    '/admin/schedules',
    requireAuth,
    requireActivePin,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const { dayOfWeek, startTime, endTime, courseId, room, note } = req.body ?? {};
      const cId = Number(courseId);
      if (
        typeof dayOfWeek !== 'string' ||
        typeof startTime !== 'string' ||
        typeof endTime !== 'string' ||
        !Number.isInteger(cId)
      ) {
        res.status(400).json({ error: 'Hari, jam mulai/selesai, dan mata kuliah wajib diisi.' });
        return;
      }
      const [inserted] = await db
        .insert(schedules)
        .values({
          dayOfWeek: dayOfWeek.trim(),
          startTime: startTime.trim(),
          endTime: endTime.trim(),
          courseId: cId,
          room: typeof room === 'string' ? room.trim() : '',
          note: typeof note === 'string' ? note.trim() : '',
          isDemo: false,
        })
        .returning({ id: schedules.id });
      res.status(201).json({ id: inserted.id, message: 'Jadwal kuliah berhasil ditambahkan.' });
    })
  );

  router.delete(
    '/admin/schedules/:id',
    requireAuth,
    requireActivePin,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) {
        res.status(400).json({ error: 'ID jadwal tidak valid.' });
        return;
      }
      await db.delete(schedules).where(eq(schedules.id, id));
      res.json({ message: 'Jadwal berhasil dihapus.' });
    })
  );

  // --- Admin: File Manager (Rename, Move, Delete) ---
  router.patch(
    '/admin/files/:id',
    requireAuth,
    requireActivePin,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const subId = Number(req.params.id);
      const { originalFilename, targetSlotId } = req.body ?? {};
      if (!Number.isInteger(subId)) {
        res.status(400).json({ error: 'ID berkas tidak valid.' });
        return;
      }

      const [existing] = await db
        .select({
          id: submissions.id,
          slotId: submissions.slotId,
          studentId: submissions.studentId,
          originalFilename: submissions.originalFilename,
        })
        .from(submissions)
        .where(eq(submissions.id, subId))
        .limit(1);

      if (!existing) {
        res.status(404).json({ error: 'Berkas tidak ditemukan.' });
        return;
      }

      let nextName = existing.originalFilename;
      if (typeof originalFilename === 'string' && originalFilename.trim()) {
        const cleaned = sanitizeFilename(originalFilename.trim());
        nextName = cleaned.toLowerCase().endsWith('.pdf') ? cleaned : `${cleaned}.pdf`;
      }

      let nextSlotId = existing.slotId;
      if (targetSlotId !== undefined && targetSlotId !== null) {
        const parsedTarget = Number(targetSlotId);
        if (!Number.isInteger(parsedTarget)) {
          res.status(400).json({ error: 'Folder tujuan tidak valid.' });
          return;
        }
        const [targetExists] = await db
          .select({ id: assignmentSlots.id })
          .from(assignmentSlots)
          .where(eq(assignmentSlots.id, parsedTarget))
          .limit(1);
        if (!targetExists) {
          res.status(404).json({ error: 'Folder tujuan tidak ditemukan.' });
          return;
        }
        const [collision] = await db
          .select({ id: submissions.id })
          .from(submissions)
          .where(
            and(
              eq(submissions.slotId, parsedTarget),
              eq(submissions.studentId, existing.studentId),
              ne(submissions.id, existing.id)
            )
          )
          .limit(1);
        if (collision) {
          res.status(409).json({ error: 'Mahasiswa tersebut sudah memiliki file pada folder tujuan.' });
          return;
        }
        nextSlotId = parsedTarget;
      }

      await db
        .update(submissions)
        .set({
          originalFilename: nextName,
          slotId: nextSlotId,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(submissions.id, existing.id));

      res.json({ message: 'Berkas berhasil diperbarui.' });
    })
  );

  router.delete(
    '/admin/files/:id',
    requireAuth,
    requireActivePin,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const subId = Number(req.params.id);
      if (!Number.isInteger(subId)) {
        res.status(400).json({ error: 'ID berkas tidak valid.' });
        return;
      }
      const deleted = await db
        .delete(submissions)
        .where(eq(submissions.id, subId))
        .returning({ id: submissions.id });
      if (deleted.length === 0) {
        res.status(404).json({ error: 'Berkas tidak ditemukan.' });
        return;
      }
      res.json({ message: 'Berkas tugas berhasil dihapus.' });
    })
  );

  // --- Admin: Theme & Pastel Appearance Customization ---
  router.put(
    '/admin/theme',
    requireAuth,
    requireActivePin,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const { preset, accent, accentSoft, accentText, bg, surfaceMuted, cardStyle } = req.body ?? {};
      if (
        !isHexColor(accent) ||
        !isHexColor(accentSoft) ||
        !isHexColor(accentText) ||
        !isHexColor(bg) ||
        !isHexColor(surfaceMuted)
      ) {
        res.status(400).json({ error: 'Format warna hex tidak valid.' });
        return;
      }
      const cleanPreset = typeof preset === 'string' && preset.trim() ? preset.trim().slice(0, 40) : 'custom';
      const cleanCardStyle = cardStyle === 'crisp' ? 'crisp' : 'soft';

      await Promise.all([
        setSetting('theme_preset', cleanPreset),
        setSetting('theme_accent', accent),
        setSetting('theme_accent_soft', accentSoft),
        setSetting('theme_accent_text', accentText),
        setSetting('theme_bg', bg),
        setSetting('theme_surface_muted', surfaceMuted),
        setSetting('theme_card_style', cleanCardStyle),
      ]);

      res.json({
        message: 'Tampilan & warna pastel berhasil disimpan.',
        theme: {
          preset: cleanPreset,
          accent,
          accentSoft,
          accentText,
          bg,
          surfaceMuted,
          cardStyle: cleanCardStyle,
        },
      });
    })
  );

  // --- Admin: Web App Name & Subtitle Customization ---
  router.put(
    '/admin/app-info',
    requireAuth,
    requireActivePin,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const { appName, appSubtitle } = req.body ?? {};
      if (typeof appName !== 'string' || appName.trim().length < 2 || appName.trim().length > 40) {
        res.status(400).json({ error: 'Nama web aplikasi harus terdiri dari 2 hingga 40 karakter.' });
        return;
      }
      const cleanName = appName.trim();
      const cleanSubtitle =
        typeof appSubtitle === 'string' && appSubtitle.trim()
          ? appSubtitle.trim().slice(0, 80)
          : 'Manajemen Pendidikan Islam · Kelas 3B';

      await Promise.all([setSetting('app_name', cleanName), setSetting('app_subtitle', cleanSubtitle)]);

      res.json({
        message: `Nama web aplikasi berhasil diperbarui menjadi "${cleanName}".`,
        appName: cleanName,
        appSubtitle: cleanSubtitle,
      });
    })
  );

  // --- Admin: Excel Export (.xlsx) ---
  router.get(
    '/admin/export-excel',
    requireAuth,
    requireActivePin,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const courseIdFilter = req.query.courseId ? Number(req.query.courseId) : null;
      const slotIdFilter = req.query.slotId ? Number(req.query.slotId) : null;

      let baseQuery = db
        .select({
          id: assignmentSlots.id,
          courseId: assignmentSlots.courseId,
          courseCode: courses.code,
          courseName: courses.name,
          category: assignmentSlots.category,
          meetingNumber: assignmentSlots.meetingNumber,
          title: assignmentSlots.title,
          deadline: assignmentSlots.deadline,
        })
        .from(assignmentSlots)
        .innerJoin(courses, eq(courses.id, assignmentSlots.courseId))
        .$dynamic();

      if (slotIdFilter && Number.isInteger(slotIdFilter)) {
        baseQuery = baseQuery.where(eq(assignmentSlots.id, slotIdFilter));
      } else if (courseIdFilter && Number.isInteger(courseIdFilter)) {
        baseQuery = baseQuery.where(eq(assignmentSlots.courseId, courseIdFilter));
      }

      const [slotsList, studentList, allSubs, allGroupRows] = await Promise.all([
        baseQuery.orderBy(
          asc(courses.code),
          sql`CASE ${assignmentSlots.category} WHEN 'Tugas' THEN 1 WHEN 'UTS' THEN 2 ELSE 3 END`,
          sql`COALESCE(${assignmentSlots.meetingNumber}, 0) ASC`
        ),
        db
          .select({
            id: users.id,
            nim: users.nim,
            name: users.name,
            groupName: users.groupName,
          })
          .from(users)
          .where(eq(users.role, 'mahasiswa'))
          .orderBy(asc(users.nim), asc(users.name)),
        db
          .select({
            slotId: submissions.slotId,
            studentId: submissions.studentId,
            submissionType: submissions.submissionType,
            groupName: submissions.groupName,
            originalFilename: submissions.originalFilename,
            uploadedAt: submissions.uploadedAt,
          })
          .from(submissions),
        db
          .select({
            courseId: courseGroups.courseId,
            sessionNumber: courseGroups.sessionNumber,
            studentId: courseGroups.studentId,
            groupName: courseGroups.groupName,
          })
          .from(courseGroups),
      ]);

      const groupMap = new Map<string, string>();
      for (const g of allGroupRows) {
        groupMap.set(`${g.courseId}:${g.sessionNumber}:${g.studentId}`, g.groupName);
      }

      const workbook = new ExcelJS.Workbook();
      workbook.creator = 'Be-Task MPI 3B';
      workbook.created = new Date();

      const sheet = workbook.addWorksheet('Rekap Tugas MPI 3B');
      sheet.columns = [
        { header: 'Kode MK', key: 'courseCode', width: 12 },
        { header: 'Mata Kuliah', key: 'courseName', width: 32 },
        { header: 'Folder', key: 'folder', width: 16 },
        { header: 'Judul Tugas', key: 'slotTitle', width: 34 },
        { header: 'NIM', key: 'nim', width: 15 },
        { header: 'Nama Mahasiswa', key: 'studentName', width: 26 },
        { header: 'Kelompok', key: 'groupName', width: 14 },
        { header: 'Status', key: 'status', width: 14 },
        { header: 'Waktu Upload', key: 'uploadedAt', width: 22 },
        { header: 'Nama File PDF', key: 'filename', width: 32 },
      ];
      sheet.getRow(1).font = { bold: true };

      for (const sl of slotsList) {
        const folderLabel =
          sl.category === 'Tugas'
            ? `Pertemuan ${sl.meetingNumber}`
            : `${sl.category} (Pertemuan ${sl.meetingNumber ?? (sl.category === 'UTS' ? 8 : 16)})`;
        const deadlineMs = new Date(sl.deadline).getTime();
        const session = getSessionForMeeting(sl.meetingNumber);

        for (const st of studentList) {
          const activeGroup = groupMap.get(`${sl.courseId}:${session}:${st.id}`) ?? st.groupName ?? null;
          const sub =
            allSubs.find((x) => x.slotId === sl.id && x.studentId === st.id) ||
            (activeGroup
              ? allSubs.find(
                  (x) =>
                    x.slotId === sl.id &&
                    x.submissionType === 'kelompok' &&
                    x.groupName === activeGroup
                )
              : undefined);

          let statusText = 'Belum';
          let uploadedText = '—';
          if (sub) {
            const upMs = new Date(sub.uploadedAt).getTime();
            statusText = upMs > deadlineMs ? 'Terlambat' : 'Sudah';
            uploadedText = new Intl.DateTimeFormat('id-ID', {
              dateStyle: 'medium',
              timeStyle: 'short',
            }).format(new Date(sub.uploadedAt));
          }

          sheet.addRow({
            courseCode: sl.courseCode,
            courseName: sl.courseName,
            folder: folderLabel,
            slotTitle: sl.title,
            nim: st.nim ?? '',
            studentName: st.name,
            groupName: activeGroup || '—',
            status: statusText,
            uploadedAt: uploadedText,
            filename: sub ? sub.originalFilename : '—',
          });
        }
      }

      const buffer = await workbook.xlsx.writeBuffer();
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', 'attachment; filename="Rekap_Tugas_MPI_3B.xlsx"');
      res.send(Buffer.from(buffer));
    })
  );
}
