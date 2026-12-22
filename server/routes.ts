import path from 'node:path';
import { and, asc, count, eq, or, sql } from 'drizzle-orm';
import express from 'express';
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
  constantTimeTextEqual,
  hashPin,
  requireActivePin,
  requireAuth,
  requireRole,
  signToken,
  verifyPin,
} from './auth.ts';
import {
  asyncHandler,
  buildSlotDetailAndRecap,
  computeStatus,
  ensureSeededOnce,
  getSessionForMeeting,
  getSetting,
  getStudentGroupForCourseSession,
} from './pg-helpers.ts';
import { registerTahap2Routes } from './routes_tahap2.ts';

const MAX_PDF_BYTES = 10 * 1024 * 1024; // 10 MB

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PDF_BYTES,
    files: 1,
  },
});

function sanitizeDownloadFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || 'dokumen.pdf';
}

function isValidPdfUpload(file: Express.Multer.File): string | null {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (ext !== '.pdf') {
    return 'Hanya file dengan ekstensi .pdf yang diperbolehkan.';
  }
  if (file.mimetype && file.mimetype !== 'application/pdf' && file.mimetype !== 'application/x-pdf') {
    return 'Tipe file harus berupa dokumen PDF.';
  }
  if (file.size > MAX_PDF_BYTES) {
    return 'Ukuran file melebihi batas maksimal 10 MB.';
  }
  if (!file.buffer || file.buffer.length < 5) {
    return 'File PDF kosong atau rusak.';
  }
  const magic = file.buffer.subarray(0, 5).toString('ascii');
  if (magic !== '%PDF-') {
    return 'Isi file bukan dokumen PDF yang valid.';
  }
  return null;
}

export function createApiRouter(): express.Router {
  const router = express.Router();

  // Lazily run one-time seed when tables are completely empty (never overwrites admin changes)
  router.use(
    asyncHandler(async (_req, _res, next) => {
      await ensureSeededOnce();
      next();
    })
  );

  // --- Public Configuration & Demo Helper ---
  router.get(
    '/public/config',
    asyncHandler(async (_req, res) => {
      const hasEnvAdminPin = Boolean(process.env.ADMIN_PIN && process.env.ADMIN_PIN.trim().length > 0);
      const [adminRows, demoUsers, appName, appSubtitle, preset, accent, accentSoft, accentText, bg, surfaceMuted, cardStyle] =
        await Promise.all([
          db.select({ id: users.id }).from(users).where(eq(users.role, 'admin')).limit(1),
          db
            .select({ cnt: count() })
            .from(users)
            .where(and(eq(users.role, 'mahasiswa'), eq(users.isDemo, true))),
          getSetting('app_name'),
          getSetting('app_subtitle'),
          getSetting('theme_preset'),
          getSetting('theme_accent'),
          getSetting('theme_accent_soft'),
          getSetting('theme_accent_text'),
          getSetting('theme_bg'),
          getSetting('theme_surface_muted'),
          getSetting('theme_card_style'),
        ]);

      res.json({
        adminConfigured: hasEnvAdminPin || adminRows.length > 0,
        hasDemoData: (demoUsers[0]?.cnt ?? 0) > 0,
        appName: appName || 'Be-Task',
        appSubtitle: appSubtitle || 'Manajemen Pendidikan Islam · Kelas 3B',
        theme: {
          preset: preset || 'periwinkle',
          accent: accent || '#5563c7',
          accentSoft: accentSoft || '#ebeefc',
          accentText: accentText || '#354199',
          bg: bg || '#f7f6f9',
          surfaceMuted: surfaceMuted || '#f1eff6',
          cardStyle: cardStyle || 'soft',
        },
      });
    })
  );

  router.get(
    '/public/demo-info',
    asyncHandler(async (_req, res) => {
      const demoStudents = await db
        .select({
          nim: users.nim,
          name: users.name,
          group_name: users.groupName,
          must_change_pin: users.mustChangePin,
        })
        .from(users)
        .where(and(eq(users.role, 'mahasiswa'), eq(users.isDemo, true)))
        .orderBy(asc(users.nim))
        .limit(4);

      const demoLecturers = await db
        .select({
          lecturerName: users.name,
          courseCode: courses.code,
          courseName: courses.name,
        })
        .from(users)
        .innerJoin(courses, eq(courses.lecturerId, users.id))
        .where(and(eq(users.role, 'dosen'), eq(users.isDemo, true)))
        .orderBy(asc(users.id), asc(courses.id));

      res.json({
        hasDemoData: demoStudents.length > 0 || demoLecturers.length > 0,
        initialPinHint: '123456',
        students: demoStudents.map((s) => ({
          nim: s.nim ?? '',
          name: s.name,
          group_name: s.group_name,
          must_change_pin: s.must_change_pin ? 1 : 0,
        })),
        lecturers: demoLecturers,
      });
    })
  );

  // --- Auth: Dosen dropdown options (no typing required) ---
  router.get(
    '/auth/dosen-options',
    asyncHandler(async (_req, res) => {
      const [lecturersList, coursesList] = await Promise.all([
        db
          .select({ id: users.id, name: users.name })
          .from(users)
          .where(eq(users.role, 'dosen'))
          .orderBy(asc(users.name)),
        db
          .select({
            id: courses.id,
            code: courses.code,
            name: courses.name,
            lecturerId: courses.lecturerId,
          })
          .from(courses)
          .orderBy(asc(courses.code)),
      ]);

      res.json({ lecturers: lecturersList, courses: coursesList });
    })
  );

  // --- Auth: Mahasiswa Login (Nama + NIM + PIN against unified `users` table) ---
  router.post(
    '/auth/login/mahasiswa',
    asyncHandler(async (req, res) => {
      const { name, nim, pin } = req.body ?? {};
      if (typeof name !== 'string' || typeof nim !== 'string' || typeof pin !== 'string') {
        res.status(400).json({ error: 'Nama, NIM, dan PIN wajib diisi.' });
        return;
      }
      const cleanNim = nim.trim();
      const cleanName = name.trim();
      const cleanPin = pin.trim();

      if (!cleanNim || !cleanName || !cleanPin) {
        res.status(400).json({ error: 'Nama, NIM, dan PIN tidak boleh kosong.' });
        return;
      }

      const [student] = await db
        .select({
          id: users.id,
          nim: users.nim,
          name: users.name,
          pinHash: users.pinHash,
          mustChangePin: users.mustChangePin,
          groupName: users.groupName,
        })
        .from(users)
        .where(and(eq(users.role, 'mahasiswa'), eq(users.nim, cleanNim)))
        .limit(1);

      if (!student) {
        res.status(401).json({ error: 'NIM tidak terdaftar. Hanya NIM yang didaftarkan admin yang dapat masuk.' });
        return;
      }

      if (student.name.trim().toLowerCase() !== cleanName.toLowerCase()) {
        res.status(401).json({ error: 'Nama tidak sesuai dengan NIM yang terdaftar.' });
        return;
      }

      if (!verifyPin(cleanPin, student.pinHash)) {
        res.status(401).json({ error: 'PIN salah. Silakan periksa kembali PIN Anda.' });
        return;
      }

      const mustChangePin = Boolean(student.mustChangePin);
      const token = signToken({
        id: student.id,
        role: 'mahasiswa',
        name: student.name,
        nim: student.nim ?? '',
        groupName: student.groupName,
        mustChangePin,
        tokenVersion: 1,
      });

      const pjCourses = await db
        .select({ cnt: count() })
        .from(courses)
        .where(eq(courses.pjStudentId, student.id));

      res.json({
        token,
        user: {
          id: student.id,
          role: 'mahasiswa',
          name: student.name,
          nim: student.nim ?? '',
          groupName: student.groupName,
          isPjMatkul: (pjCourses[0]?.cnt ?? 0) > 0,
          mustChangePin,
        },
      });
    })
  );

  // --- Auth: Dosen Login (Select Name + Course from list + PIN against `users` table) ---
  router.post(
    '/auth/login/dosen',
    asyncHandler(async (req, res) => {
      const { lecturerId, courseId, pin } = req.body ?? {};
      const lecIdNum = Number(lecturerId);
      const courseIdNum = Number(courseId);
      if (!Number.isInteger(lecIdNum) || !Number.isInteger(courseIdNum) || typeof pin !== 'string' || !pin.trim()) {
        res.status(400).json({ error: 'Pilih nama dosen, mata kuliah dari daftar, dan masukkan PIN.' });
        return;
      }

      const [lecturer] = await db
        .select({
          id: users.id,
          name: users.name,
          pinHash: users.pinHash,
          mustChangePin: users.mustChangePin,
        })
        .from(users)
        .where(and(eq(users.role, 'dosen'), eq(users.id, lecIdNum)))
        .limit(1);

      if (!lecturer) {
        res.status(401).json({ error: 'Data dosen tidak ditemukan.' });
        return;
      }

      const [course] = await db
        .select({ id: courses.id, code: courses.code, name: courses.name, lecturerId: courses.lecturerId })
        .from(courses)
        .where(and(eq(courses.id, courseIdNum), eq(courses.lecturerId, lecturer.id)))
        .limit(1);

      if (!course) {
        res.status(403).json({ error: 'Mata kuliah yang dipilih tidak diampu oleh dosen tersebut.' });
        return;
      }

      if (!verifyPin(pin.trim(), lecturer.pinHash)) {
        res.status(401).json({ error: 'PIN dosen salah.' });
        return;
      }

      const mustChangePin = Boolean(lecturer.mustChangePin);
      const token = signToken({
        id: lecturer.id,
        role: 'dosen',
        name: lecturer.name,
        selectedCourseId: course.id,
        mustChangePin,
        tokenVersion: 1,
      });

      res.json({
        token,
        user: {
          id: lecturer.id,
          role: 'dosen',
          name: lecturer.name,
          selectedCourseId: course.id,
          mustChangePin,
        },
      });
    })
  );

  // --- Auth: First-Run Admin PIN Setup (creates role='admin' row in `users` table) ---
  router.post(
    '/auth/admin-setup',
    asyncHandler(async (req, res) => {
      const envPin = process.env.ADMIN_PIN?.trim();
      const existingAdmins = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.role, 'admin'))
        .limit(1);

      if (envPin || existingAdmins.length > 0) {
        res.status(409).json({ error: 'PIN Admin sudah dikonfigurasi. Silakan masuk menggunakan PIN Admin.' });
        return;
      }

      const { pin } = req.body ?? {};
      if (typeof pin !== 'string' || pin.trim().length < 6) {
        res.status(400).json({ error: 'PIN Admin minimal 6 karakter.' });
        return;
      }

      const cleanPin = pin.trim();
      const [adminRow] = await db
        .insert(users)
        .values({
          name: 'Admin Kelas MPI 3B',
          nim: null,
          role: 'admin',
          pinHash: hashPin(cleanPin),
          mustChangePin: false,
          isDemo: false,
        })
        .returning({ id: users.id, name: users.name });

      const token = signToken({
        id: adminRow.id,
        role: 'admin',
        name: adminRow.name,
        mustChangePin: false,
        tokenVersion: 1,
      });

      res.json({
        token,
        user: {
          id: adminRow.id,
          role: 'admin',
          name: adminRow.name,
          mustChangePin: false,
        },
      });
    })
  );

  // --- Auth: Admin Login (matches PIN against `users` table role='admin', or ADMIN_PIN env) ---
  router.post(
    '/auth/login/admin',
    asyncHandler(async (req, res) => {
      const { pin } = req.body ?? {};
      if (typeof pin !== 'string' || !pin.trim()) {
        res.status(400).json({ error: 'Masukkan PIN Admin.' });
        return;
      }
      const cleanPin = pin.trim();
      const envPin = process.env.ADMIN_PIN?.trim();
      const [adminRow] = await db
        .select({ id: users.id, name: users.name, pinHash: users.pinHash })
        .from(users)
        .where(eq(users.role, 'admin'))
        .limit(1);

      let valid = false;
      if (envPin) {
        valid = constantTimeTextEqual(cleanPin, envPin);
      } else if (adminRow) {
        valid = verifyPin(cleanPin, adminRow.pinHash);
      } else {
        res.status(400).json({ error: 'PIN Admin belum dibuat. Silakan atur PIN Admin terlebih dahulu.' });
        return;
      }

      if (!valid) {
        res.status(401).json({ error: 'PIN Admin tidak valid.' });
        return;
      }

      const adminId = adminRow?.id ?? 0;
      const adminName = adminRow?.name ?? 'Admin Kelas MPI 3B';
      const token = signToken({
        id: adminId,
        role: 'admin',
        name: adminName,
        mustChangePin: false,
        tokenVersion: 1,
      });

      res.json({
        token,
        user: {
          id: adminId,
          role: 'admin',
          name: adminName,
          mustChangePin: false,
        },
      });
    })
  );

  // --- Auth: Current User ---
  router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user });
  });

  // --- Auth: Change PIN (mandatory on first login or voluntary, stored as scrypt hash in `users`) ---
  router.post(
    '/auth/change-pin',
    requireAuth,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const user = req.user!;
      const { currentPin, newPin } = req.body ?? {};
      if (typeof currentPin !== 'string' || typeof newPin !== 'string') {
        res.status(400).json({ error: 'PIN lama dan PIN baru wajib diisi.' });
        return;
      }
      const cleanCurrent = currentPin.trim();
      const cleanNew = newPin.trim();

      if (cleanNew.length < 6 || cleanNew.length > 32) {
        res.status(400).json({ error: 'PIN baru harus terdiri dari 6 sampai 32 karakter.' });
        return;
      }
      if (cleanNew === cleanCurrent) {
        res.status(400).json({ error: 'PIN baru tidak boleh sama dengan PIN awal/lama.' });
        return;
      }

      if (user.role === 'admin' && process.env.ADMIN_PIN?.trim()) {
        res.status(400).json({ error: 'PIN Admin dikelola oleh variabel lingkungan server (ADMIN_PIN).' });
        return;
      }

      const [row] = await db
        .select({
          id: users.id,
          name: users.name,
          nim: users.nim,
          role: users.role,
          groupName: users.groupName,
          pinHash: users.pinHash,
        })
        .from(users)
        .where(and(eq(users.id, user.id), eq(users.role, user.role)))
        .limit(1);

      if (!row || !verifyPin(cleanCurrent, row.pinHash)) {
        res.status(401).json({ error: 'PIN lama tidak sesuai.' });
        return;
      }

      await db
        .update(users)
        .set({ pinHash: hashPin(cleanNew), mustChangePin: false })
        .where(eq(users.id, row.id));

      if (user.role === 'mahasiswa') {
        const pjCourses = await db
          .select({ cnt: count() })
          .from(courses)
          .where(eq(courses.pjStudentId, row.id));
        const token = signToken({
          id: row.id,
          role: 'mahasiswa',
          name: row.name,
          nim: row.nim ?? '',
          groupName: row.groupName,
          mustChangePin: false,
          tokenVersion: 1,
        });
        res.json({
          token,
          user: {
            id: row.id,
            role: 'mahasiswa',
            name: row.name,
            nim: row.nim ?? '',
            groupName: row.groupName,
            isPjMatkul: (pjCourses[0]?.cnt ?? 0) > 0,
            mustChangePin: false,
          },
        });
        return;
      }

      if (user.role === 'dosen') {
        const token = signToken({
          id: row.id,
          role: 'dosen',
          name: row.name,
          selectedCourseId: user.selectedCourseId ?? null,
          mustChangePin: false,
          tokenVersion: 1,
        });
        res.json({
          token,
          user: {
            id: row.id,
            role: 'dosen',
            name: row.name,
            selectedCourseId: user.selectedCourseId ?? null,
            mustChangePin: false,
          },
        });
        return;
      }

      const token = signToken({
        id: row.id,
        role: 'admin',
        name: row.name,
        mustChangePin: false,
        tokenVersion: 1,
      });
      res.json({
        token,
        user: {
          id: row.id,
          role: 'admin',
          name: row.name,
          mustChangePin: false,
        },
      });
    })
  );

  // ============================================================
  // MAHASISWA ROUTES
  // ============================================================
  router.get(
    '/mahasiswa/slots',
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

      const [coursesList, slotsList, allSubs, myGroupRows] = await Promise.all([
        db
          .select({
            id: courses.id,
            code: courses.code,
            name: courses.name,
            lecturerName: users.name,
          })
          .from(courses)
          .innerJoin(users, eq(users.id, courses.lecturerId))
          .orderBy(asc(courses.code)),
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
          .orderBy(
            asc(assignmentSlots.courseId),
            sql`CASE ${assignmentSlots.category} WHEN 'Tugas' THEN 1 WHEN 'UTS' THEN 2 ELSE 3 END`,
            sql`COALESCE(${assignmentSlots.meetingNumber}, 0) ASC`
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
            uploaderName: users.name,
          })
          .from(submissions)
          .innerJoin(users, eq(users.id, submissions.studentId)),
        db
          .select({
            courseId: courseGroups.courseId,
            sessionNumber: courseGroups.sessionNumber,
            groupName: courseGroups.groupName,
          })
          .from(courseGroups)
          .where(eq(courseGroups.studentId, student.id)),
      ]);

      const groupMap = new Map<string, string>();
      for (const g of myGroupRows) {
        groupMap.set(`${g.courseId}:${g.sessionNumber}`, g.groupName);
      }

      const nowMs = Date.now();
      const enrichedSlots = slotsList.map((slot) => {
        const sessionNumber = getSessionForMeeting(slot.meetingNumber);
        const myGroupForSlot = groupMap.get(`${slot.courseId}:${sessionNumber}`) ?? student.groupName ?? null;

        const sub =
          allSubs.find((x) => x.slotId === slot.id && x.studentId === student.id) ||
          (myGroupForSlot
            ? allSubs.find(
                (x) =>
                  x.slotId === slot.id &&
                  x.submissionType === 'kelompok' &&
                  x.groupName === myGroupForSlot
              )
            : undefined);

        const deadlineMs = new Date(slot.deadline).getTime();
        const status = computeStatus(sub ? sub.uploadedAt : null, slot.deadline);
        const canReplace = Boolean(sub) && nowMs <= deadlineMs;

        return {
          ...slot,
          category: slot.category as 'Tugas' | 'UTS' | 'UAS',
          allowGroup: Boolean(slot.allowGroup),
          myGroupForSlot,
          sessionNumber,
          isPastDeadline: nowMs > deadlineMs,
          status,
          canReplace,
          submission: sub
            ? {
                id: sub.id,
                submissionType: sub.submissionType as 'individu' | 'kelompok',
                groupName: sub.groupName,
                uploaderName: sub.uploaderName,
                originalFilename: sub.originalFilename,
                fileSize: sub.fileSize,
                uploadedAt: sub.uploadedAt,
                updatedAt: sub.updatedAt,
              }
            : null,
        };
      });

      res.json({
        student: {
          id: student.id,
          nim: student.nim ?? '',
          name: student.name,
          groupName: student.groupName,
        },
        courses: coursesList,
        slots: enrichedSlots,
      });
    })
  );

  router.post(
    '/mahasiswa/submissions',
    requireAuth,
    requireActivePin,
    requireRole('mahasiswa'),
    (req: AuthenticatedRequest, res) => {
      upload.single('file')(req, res, (multerErr: unknown) => {
        void (async () => {
          try {
            if (multerErr) {
              if (multerErr instanceof multer.MulterError && multerErr.code === 'LIMIT_FILE_SIZE') {
                res.status(400).json({ error: 'Ukuran file maksimal adalah 10 MB.' });
                return;
              }
              res.status(400).json({ error: 'Gagal memproses file yang diunggah.' });
              return;
            }

            const file = req.file;
            if (!file) {
              res.status(400).json({ error: 'Pilih file PDF tugas terlebih dahulu.' });
              return;
            }

            const pdfError = isValidPdfUpload(file);
            if (pdfError) {
              res.status(400).json({ error: pdfError });
              return;
            }

            const slotId = Number(req.body?.slotId);
            const submissionType = req.body?.submissionType === 'kelompok' ? 'kelompok' : 'individu';
            if (!Number.isInteger(slotId)) {
              res.status(400).json({ error: 'Slot tugas tidak valid.' });
              return;
            }

            const [slot] = await db
              .select({
                id: assignmentSlots.id,
                courseId: assignmentSlots.courseId,
                category: assignmentSlots.category,
                meetingNumber: assignmentSlots.meetingNumber,
                title: assignmentSlots.title,
                deadline: assignmentSlots.deadline,
                allowGroup: assignmentSlots.allowGroup,
              })
              .from(assignmentSlots)
              .where(eq(assignmentSlots.id, slotId))
              .limit(1);

            if (!slot) {
              res.status(404).json({ error: 'Tugas atau pertemuan tidak ditemukan.' });
              return;
            }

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

            const effectiveGroup = await getStudentGroupForCourseSession(
              student.id,
              slot.courseId,
              slot.meetingNumber,
              student.groupName
            );

            if (submissionType === 'kelompok') {
              if (!slot.allowGroup) {
                res.status(400).json({ error: 'Tugas ini hanya untuk pengumpulan individu.' });
                return;
              }
              if (!effectiveGroup) {
                res.status(400).json({ error: 'Anda belum terdaftar dalam kelompok untuk mata kuliah & sesi ini.' });
                return;
              }
            }

            const existingRows = await db
              .select({
                id: submissions.id,
                studentId: submissions.studentId,
                uploadedAt: submissions.uploadedAt,
              })
              .from(submissions)
              .where(
                and(
                  eq(submissions.slotId, slot.id),
                  effectiveGroup
                    ? or(
                        eq(submissions.studentId, student.id),
                        and(eq(submissions.submissionType, 'kelompok'), eq(submissions.groupName, effectiveGroup))
                      )
                    : eq(submissions.studentId, student.id)
                )
              )
              .limit(1);

            const existing = existingRows[0];
            const nowIso = new Date().toISOString();
            const isPastDeadline = Date.now() > new Date(slot.deadline).getTime();

            if (existing && isPastDeadline) {
              res.status(403).json({
                error: 'Batas waktu pengumpulan sudah lewat. File yang sudah dikumpulkan tidak dapat diganti setelah deadline.',
              });
              return;
            }

            const safeOriginalName = path.basename(file.originalname || 'tugas.pdf').slice(0, 180);

            if (existing) {
              await db
                .update(submissions)
                .set({
                  studentId: student.id,
                  submissionType,
                  groupName: submissionType === 'kelompok' ? effectiveGroup : null,
                  originalFilename: safeOriginalName,
                  fileSize: file.size,
                  fileData: file.buffer,
                  updatedAt: nowIso,
                })
                .where(eq(submissions.id, existing.id));

              res.json({
                message: 'File tugas berhasil diperbarui sebelum batas waktu.',
                submissionId: existing.id,
                status: computeStatus(existing.uploadedAt, slot.deadline),
              });
              return;
            }

            const [inserted] = await db
              .insert(submissions)
              .values({
                slotId: slot.id,
                studentId: student.id,
                submissionType,
                groupName: submissionType === 'kelompok' ? effectiveGroup : null,
                originalFilename: safeOriginalName,
                fileSize: file.size,
                fileData: file.buffer,
                uploadedAt: nowIso,
                updatedAt: nowIso,
              })
              .returning({ id: submissions.id });

            const status = computeStatus(nowIso, slot.deadline);
            res.status(201).json({
              message:
                status === 'terlambat'
                  ? 'Tugas berhasil dikumpulkan dengan status Terlambat.'
                  : 'Tugas berhasil dikumpulkan tepat waktu.',
              submissionId: inserted.id,
              status,
            });
          } catch (error) {
            console.error('Upload submission error:', error);
            res.status(500).json({ error: 'Gagal menyimpan berkas PDF ke database cloud.' });
          }
        })();
      });
    }
  );

  // ============================================================
  // AUTHENTICATED PDF PREVIEW & DOWNLOAD (Directly from Cloud SQL bytea)
  // ============================================================
  router.get(
    '/submissions/:id/file',
    requireAuth,
    requireActivePin,
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const subId = Number(req.params.id);
      if (!Number.isInteger(subId)) {
        res.status(400).json({ error: 'ID file tidak valid.' });
        return;
      }

      const [row] = await db
        .select({
          id: submissions.id,
          studentId: submissions.studentId,
          courseId: assignmentSlots.courseId,
          meetingNumber: assignmentSlots.meetingNumber,
          submissionType: submissions.submissionType,
          groupName: submissions.groupName,
          originalFilename: submissions.originalFilename,
          fileData: submissions.fileData,
          lecturerId: courses.lecturerId,
        })
        .from(submissions)
        .innerJoin(assignmentSlots, eq(assignmentSlots.id, submissions.slotId))
        .innerJoin(courses, eq(courses.id, assignmentSlots.courseId))
        .where(eq(submissions.id, subId))
        .limit(1);

      if (!row) {
        res.status(404).json({ error: 'Berkas tugas tidak ditemukan.' });
        return;
      }

      const user = req.user!;
      let authorized = false;
      if (user.role === 'admin') {
        authorized = true;
      } else if (user.role === 'dosen') {
        authorized = row.lecturerId === user.id;
      } else if (user.role === 'mahasiswa') {
        const [currentStudent] = await db
          .select({ groupName: users.groupName })
          .from(users)
          .where(eq(users.id, user.id))
          .limit(1);
        const activeGroup = await getStudentGroupForCourseSession(
          user.id,
          row.courseId,
          row.meetingNumber,
          currentStudent?.groupName ?? null
        );
        authorized =
          row.studentId === user.id ||
          (row.submissionType === 'kelompok' && Boolean(activeGroup) && row.groupName === activeGroup);
      }

      if (!authorized) {
        res.status(403).json({ error: 'Anda tidak memiliki hak akses untuk melihat berkas ini.' });
        return;
      }

      const pdfBuffer = Buffer.isBuffer(row.fileData) ? row.fileData : Buffer.from(row.fileData);
      const isDownload = req.query.download === '1';
      const safeFilename = sanitizeDownloadFilename(row.originalFilename);
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `${isDownload ? 'attachment' : 'inline'}; filename="${safeFilename}"`);
      res.setHeader('Cache-Control', 'private, no-store');
      res.send(pdfBuffer);
    })
  );

  // ============================================================
  // DOSEN ROUTES (Read-only, strictly scoped to courses taught)
  // ============================================================
  router.get(
    '/dosen/courses',
    requireAuth,
    requireActivePin,
    requireRole('dosen'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const courseList = await db
        .select({
          id: courses.id,
          code: courses.code,
          name: courses.name,
          rpsOriginalName: courses.rpsOriginalName,
        })
        .from(courses)
        .where(eq(courses.lecturerId, req.user!.id))
        .orderBy(asc(courses.code));

      res.json({
        courses: courseList.map((c) => ({
          id: c.id,
          code: c.code,
          name: c.name,
          hasRps: Boolean(c.rpsOriginalName),
          rpsOriginalName: c.rpsOriginalName,
        })),
        defaultCourseId: req.user!.selectedCourseId ?? courseList[0]?.id ?? null,
      });
    })
  );

  router.get(
    '/dosen/courses/:courseId/structure',
    requireAuth,
    requireActivePin,
    requireRole('dosen'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const courseId = Number(req.params.courseId);
      if (!Number.isInteger(courseId)) {
        res.status(400).json({ error: 'Mata kuliah tidak valid.' });
        return;
      }

      const [course] = await db
        .select({ id: courses.id, code: courses.code, name: courses.name, lecturerId: courses.lecturerId })
        .from(courses)
        .where(eq(courses.id, courseId))
        .limit(1);

      if (!course) {
        res.status(404).json({ error: 'Mata kuliah tidak ditemukan.' });
        return;
      }

      if (course.lecturerId !== req.user!.id) {
        res.status(403).json({ error: 'Anda tidak mengampu mata kuliah ini.' });
        return;
      }

      const slotsList = await db
        .select({
          id: assignmentSlots.id,
          category: assignmentSlots.category,
          meetingNumber: assignmentSlots.meetingNumber,
          title: assignmentSlots.title,
          description: assignmentSlots.description,
          deadline: assignmentSlots.deadline,
          allowGroup: assignmentSlots.allowGroup,
        })
        .from(assignmentSlots)
        .where(eq(assignmentSlots.courseId, course.id))
        .orderBy(
          sql`CASE ${assignmentSlots.category} WHEN 'Tugas' THEN 1 WHEN 'UTS' THEN 2 ELSE 3 END`,
          sql`COALESCE(${assignmentSlots.meetingNumber}, 0) ASC`
        );

      const folders = await Promise.all(
        slotsList.map(async (sl) => {
          const recap = await buildSlotDetailAndRecap(sl.id);
          return {
            ...sl,
            category: sl.category as 'Tugas' | 'UTS' | 'UAS',
            allowGroup: Boolean(sl.allowGroup),
            counts: recap?.counts ?? { total: 0, sudah: 0, terlambat: 0, belum: 0 },
            submittedCount: recap ? recap.submittedFiles.length : 0,
          };
        })
      );

      res.json({
        course: { id: course.id, code: course.code, name: course.name },
        tugasMeetings: folders.filter((f) => f.category === 'Tugas'),
        utsSlot: folders.find((f) => f.category === 'UTS') ?? null,
        uasSlot: folders.find((f) => f.category === 'UAS') ?? null,
      });
    })
  );

  router.get(
    '/dosen/slots/:slotId/submissions',
    requireAuth,
    requireActivePin,
    requireRole('dosen'),
    asyncHandler(async (req: AuthenticatedRequest, res) => {
      const slotId = Number(req.params.slotId);
      if (!Number.isInteger(slotId)) {
        res.status(400).json({ error: 'Folder tugas tidak valid.' });
        return;
      }

      const [ownerCheck] = await db
        .select({ lecturerId: courses.lecturerId })
        .from(assignmentSlots)
        .innerJoin(courses, eq(courses.id, assignmentSlots.courseId))
        .where(eq(assignmentSlots.id, slotId))
        .limit(1);

      if (!ownerCheck) {
        res.status(404).json({ error: 'Folder tugas tidak ditemukan.' });
        return;
      }
      if (ownerCheck.lecturerId !== req.user!.id) {
        res.status(403).json({ error: 'Akses ditolak. Mata kuliah ini bukan yang Anda ampu.' });
        return;
      }

      const detail = await buildSlotDetailAndRecap(slotId);
      res.json(detail);
    })
  );

  // ============================================================
  // ADMIN ROUTES
  // ============================================================
  router.get(
    '/admin/overview',
    requireAuth,
    requireActivePin,
    requireRole('admin'),
    asyncHandler(async (_req, res) => {
      const [coursesList, slotsList, studentsList, lecturersList] = await Promise.all([
        db
          .select({
            id: courses.id,
            code: courses.code,
            name: courses.name,
            lecturerName: users.name,
          })
          .from(courses)
          .innerJoin(users, eq(users.id, courses.lecturerId))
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
            deadline: assignmentSlots.deadline,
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
            id: users.id,
            nim: users.nim,
            name: users.name,
            groupName: users.groupName,
            mustChangePin: users.mustChangePin,
            isDemo: users.isDemo,
          })
          .from(users)
          .where(eq(users.role, 'mahasiswa'))
          .orderBy(asc(users.nim), asc(users.name)),
        db
          .select({
            id: users.id,
            name: users.name,
            mustChangePin: users.mustChangePin,
            isDemo: users.isDemo,
          })
          .from(users)
          .where(eq(users.role, 'dosen'))
          .orderBy(asc(users.name)),
      ]);

      const slotSummaries = await Promise.all(
        slotsList.map(async (sl) => {
          const detail = await buildSlotDetailAndRecap(sl.id);
          return {
            ...sl,
            counts: detail?.counts ?? { total: 0, sudah: 0, terlambat: 0, belum: 0 },
          };
        })
      );

      res.json({
        courses: coursesList,
        slotSummaries,
        students: studentsList.map((s) => ({
          ...s,
          nim: s.nim ?? '',
          mustChangePin: s.mustChangePin ? 1 : 0,
          isDemo: s.isDemo ? 1 : 0,
        })),
        lecturers: lecturersList.map((l) => ({
          ...l,
          mustChangePin: l.mustChangePin ? 1 : 0,
          isDemo: l.isDemo ? 1 : 0,
        })),
      });
    })
  );

  router.get(
    '/admin/slots/:slotId/recap',
    requireAuth,
    requireActivePin,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const slotId = Number(req.params.slotId);
      if (!Number.isInteger(slotId)) {
        res.status(400).json({ error: 'Slot tugas tidak valid.' });
        return;
      }
      const detail = await buildSlotDetailAndRecap(slotId);
      if (!detail) {
        res.status(404).json({ error: 'Folder tugas tidak ditemukan.' });
        return;
      }
      res.json(detail);
    })
  );

  router.post(
    '/admin/reset-pin',
    requireAuth,
    requireActivePin,
    requireRole('admin'),
    asyncHandler(async (req, res) => {
      const { targetRole, targetId, newPin } = req.body ?? {};
      const idNum = Number(targetId);
      if ((targetRole !== 'mahasiswa' && targetRole !== 'dosen') || !Number.isInteger(idNum)) {
        res.status(400).json({ error: 'Target pengguna tidak valid.' });
        return;
      }
      if (typeof newPin !== 'string' || newPin.trim().length < 6) {
        res.status(400).json({ error: 'PIN awal baru minimal 6 karakter.' });
        return;
      }

      const updated = await db
        .update(users)
        .set({ pinHash: hashPin(newPin.trim()), mustChangePin: true })
        .where(and(eq(users.id, idNum), eq(users.role, targetRole)))
        .returning({ id: users.id });

      if (updated.length === 0) {
        res.status(404).json({
          error: targetRole === 'mahasiswa' ? 'Mahasiswa tidak ditemukan.' : 'Dosen tidak ditemukan.',
        });
        return;
      }

      res.json({ message: 'PIN berhasil direset. Pengguna wajib mengganti PIN saat login berikutnya.' });
    })
  );

  router.delete(
    '/admin/demo-data',
    requireAuth,
    requireActivePin,
    requireRole('admin'),
    asyncHandler(async (_req, res) => {
      await db.transaction(async (tx) => {
        await tx.delete(courseNotes).where(eq(courseNotes.isDemo, true));
        await tx.delete(presentationSchedules).where(eq(presentationSchedules.isDemo, true));
        await tx.delete(courseGroups).where(eq(courseGroups.isDemo, true));
        await tx.delete(announcements).where(eq(announcements.isDemo, true));
        await tx.delete(schedules).where(eq(schedules.isDemo, true));
        await tx.delete(assignmentSlots).where(eq(assignmentSlots.isDemo, true));
        await tx.delete(courses).where(eq(courses.isDemo, true));
        await tx
          .delete(users)
          .where(and(eq(users.isDemo, true), sql`${users.role} IN ('mahasiswa', 'dosen')`));
      });

      res.json({ message: 'Seluruh data contoh uji coba berhasil dihapus.' });
    })
  );

  registerTahap2Routes(router);

  return router;
}
