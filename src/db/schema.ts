import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  customType,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return 'bytea';
  },
});

export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

// Unified custom users table (NO Google/email/third-party auth)
// Stores name, NIM, role ('mahasiswa' | 'dosen' | 'admin'), and scrypt-hashed PIN
export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    name: text('name').notNull(),
    nim: text('nim').unique(),
    role: text('role').notNull(),
    pinHash: text('pin_hash').notNull(),
    mustChangePin: boolean('must_change_pin').notNull().default(true),
    groupName: text('group_name'),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check('users_role_check', sql`${table.role} IN ('mahasiswa', 'dosen', 'admin')`),
  ]
);

export const courses = pgTable('courses', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  lecturerId: integer('lecturer_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  pjStudentId: integer('pj_student_id').references(() => users.id, { onDelete: 'set null' }),
  rpsOriginalName: text('rps_original_name'),
  rpsData: bytea('rps_data'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const assignmentSlots = pgTable(
  'assignment_slots',
  {
    id: serial('id').primaryKey(),
    courseId: integer('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    category: text('category').notNull(),
    meetingNumber: integer('meeting_number'),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    deadline: text('deadline').notNull(),
    allowGroup: boolean('allow_group').notNull().default(true),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check('assignment_slots_category_check', sql`${table.category} IN ('Tugas', 'UTS', 'UAS')`),
  ]
);

export const submissions = pgTable(
  'submissions',
  {
    id: serial('id').primaryKey(),
    slotId: integer('slot_id')
      .notNull()
      .references(() => assignmentSlots.id, { onDelete: 'cascade' }),
    studentId: integer('student_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    submissionType: text('submission_type').notNull(),
    groupName: text('group_name'),
    originalFilename: text('original_filename').notNull(),
    fileSize: integer('file_size').notNull(),
    fileData: bytea('file_data').notNull(),
    uploadedAt: text('uploaded_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    uniqueIndex('submissions_slot_student_uidx').on(table.slotId, table.studentId),
    check('submissions_type_check', sql`${table.submissionType} IN ('individu', 'kelompok')`),
  ]
);

export const announcements = pgTable('announcements', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  content: text('content').notNull(),
  authorLabel: text('author_label').notNull().default('Admin MPI 3B'),
  isPinned: boolean('is_pinned').notNull().default(false),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const schedules = pgTable('schedules', {
  id: serial('id').primaryKey(),
  dayOfWeek: text('day_of_week').notNull(),
  startTime: text('start_time').notNull(),
  endTime: text('end_time').notNull(),
  courseId: integer('course_id')
    .notNull()
    .references(() => courses.id, { onDelete: 'cascade' }),
  room: text('room').notNull().default(''),
  note: text('note').notNull().default(''),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const courseGroups = pgTable(
  'course_groups',
  {
    id: serial('id').primaryKey(),
    courseId: integer('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    sessionNumber: integer('session_number').notNull(),
    studentId: integer('student_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    groupName: text('group_name').notNull(),
    isDemo: boolean('is_demo').notNull().default(false),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('course_groups_course_session_student_uidx').on(
      table.courseId,
      table.sessionNumber,
      table.studentId
    ),
    check('course_groups_session_check', sql`${table.sessionNumber} IN (1, 2)`),
  ]
);

export const presentationSchedules = pgTable(
  'presentation_schedules',
  {
    id: serial('id').primaryKey(),
    courseId: integer('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    meetingNumber: integer('meeting_number').notNull(),
    sessionNumber: integer('session_number').notNull(),
    groupName: text('group_name').notNull(),
    topic: text('topic').notNull().default(''),
    presentationDate: text('presentation_date').notNull(),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    check('presentation_schedules_session_check', sql`${table.sessionNumber} IN (1, 2)`),
  ]
);

export const courseNotes = pgTable('course_notes', {
  id: serial('id').primaryKey(),
  courseId: integer('course_id')
    .notNull()
    .references(() => courses.id, { onDelete: 'cascade' }),
  authorStudentId: integer('author_student_id').references(() => users.id, { onDelete: 'set null' }),
  noteType: text('note_type').notNull().default('catatan'),
  meetingNumber: integer('meeting_number'),
  absentStudentNames: text('absent_student_names').notNull().default(''),
  content: text('content').notNull(),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});
