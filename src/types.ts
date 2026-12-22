export type UserRole = 'mahasiswa' | 'dosen' | 'admin';

export type SubmissionStatus = 'sudah' | 'terlambat' | 'belum';

export interface ThemeConfig {
  preset: string;
  accent: string;
  accentSoft: string;
  accentText: string;
  bg: string;
  surfaceMuted: string;
  cardStyle: string;
}

export interface SessionUser {
  id: number;
  role: UserRole;
  name: string;
  nim?: string;
  groupName?: string | null;
  isPjMatkul?: boolean;
  selectedCourseId?: number | null;
  mustChangePin: boolean;
}

export interface PublicConfig {
  adminConfigured: boolean;
  hasDemoData: boolean;
  appName: string;
  appSubtitle: string;
  theme: ThemeConfig;
}

export interface DemoInfo {
  hasDemoData: boolean;
  initialPinHint: string;
  students: {
    nim: string;
    name: string;
    group_name: string | null;
    must_change_pin: number;
  }[];
  lecturers: {
    lecturerName: string;
    courseCode: string;
    courseName: string;
  }[];
}

export interface DosenOptions {
  lecturers: { id: number; name: string }[];
  courses: { id: number; code: string; name: string; lecturerId: number }[];
}

export interface MahasiswaCourse {
  id: number;
  code: string;
  name: string;
  lecturerName: string;
  pjStudentId?: number | null;
  pjStudentName?: string | null;
  hasRps?: boolean;
  rpsOriginalName?: string | null;
}

export interface MahasiswaSlot {
  id: number;
  courseId: number;
  category: 'Tugas' | 'UTS' | 'UAS';
  meetingNumber: number | null;
  title: string;
  description: string;
  deadline: string;
  allowGroup: boolean;
  myGroupForSlot: string | null;
  sessionNumber: 1 | 2;
  isPastDeadline: boolean;
  status: SubmissionStatus;
  canReplace: boolean;
  submission: {
    id: number;
    submissionType: 'individu' | 'kelompok';
    groupName: string | null;
    uploaderName: string;
    originalFilename: string;
    fileSize: number;
    uploadedAt: string;
    updatedAt: string;
  } | null;
}

export interface AnnouncementItem {
  id: number;
  title: string;
  content: string;
  authorLabel: string;
  isPinned: boolean;
  createdAt: string;
}

export interface ScheduleItem {
  id: number;
  dayOfWeek: string;
  startTime: string;
  endTime: string;
  courseId: number;
  courseCode: string;
  courseName: string;
  lecturerName?: string;
  room: string;
  note: string;
}

export interface RosterStudent {
  id: number;
  nim: string;
  name: string;
  groupName: string | null;
}

export interface MahasiswaCourseGroupSummary {
  courseId: number;
  courseCode: string;
  courseName: string;
  session1Group: string | null;
  session2Group: string | null;
  session1Members: GroupMemberItem[];
  session2Members: GroupMemberItem[];
}

export interface PresentationReminder {
  id: number;
  courseId: number;
  meetingNumber: number;
  sessionNumber: 1 | 2;
  groupName: string;
  topic: string;
  presentationDate: string;
  courseCode: string;
  courseName: string;
  lecturerName: string;
}

export interface MahasiswaDashboardData {
  student: RosterStudent;
  courses: MahasiswaCourse[];
  pjCourses: {
    id: number;
    code: string;
    name: string;
    hasRps: boolean;
    rpsOriginalName: string | null;
  }[];
  announcements: AnnouncementItem[];
  schedules: ScheduleItem[];
  myCourseGroups: MahasiswaCourseGroupSummary[];
  presentationReminders: PresentationReminder[];
}

export interface GroupMemberItem {
  studentId: number;
  nim: string;
  name: string;
  groupName: string | null;
}

export interface GroupOverviewCourseEntry {
  courseId: number;
  courseCode: string;
  courseName: string;
  lecturerName: string;
  pjStudentName: string | null;
  isPj: boolean;
  canSpin: boolean;
  canViewAll: boolean;
  mySessions: {
    1: string | null;
    2: string | null;
  };
  sessions: {
    1: GroupMemberItem[];
    2: GroupMemberItem[];
  };
}

export interface GroupOverviewResponse {
  role: UserRole;
  selfStudent: { id: number; nim: string; name: string } | null;
  entries: GroupOverviewCourseEntry[];
}

export interface PjUnsubmittedSlot {
  slotId: number;
  category: 'Tugas' | 'UTS' | 'UAS';
  meetingNumber: number | null;
  title: string;
  deadline: string;
  allowGroup: boolean;
  counts: FolderCounts;
  unsubmittedStudents: {
    studentId: number;
    nim: string;
    name: string;
    groupName: string | null;
  }[];
}

export interface PjScheduleItem {
  id: number;
  dayOfWeek: string;
  startTime: string;
  endTime: string;
  room: string;
  note: string;
}

export interface CourseNoteItem {
  id: number;
  courseId: number;
  noteType: 'absensi' | 'catatan';
  meetingNumber: number | null;
  absentStudentNames: string;
  content: string;
  createdAt: string;
}

export interface PresentationScheduleItem {
  id: number;
  courseId: number;
  meetingNumber: number;
  sessionNumber: 1 | 2;
  groupName: string;
  topic: string;
  presentationDate: string;
}

export interface PjCourseDetail {
  id: number;
  code: string;
  name: string;
  lecturerName: string;
  hasRps: boolean;
  rpsOriginalName: string | null;
  slots: {
    id: number;
    courseId: number;
    category: 'Tugas' | 'UTS' | 'UAS';
    meetingNumber: number | null;
    title: string;
    description?: string;
    deadline: string;
    allowGroup: number;
  }[];
  unsubmittedBySlot: PjUnsubmittedSlot[];
  schedules: PjScheduleItem[];
  notes: CourseNoteItem[];
  presentations: PresentationScheduleItem[];
}

export interface PjCoursesResponse {
  courses: PjCourseDetail[];
  allStudents: { id: number; nim: string; name: string }[];
}

export interface FolderCounts {
  total: number;
  sudah: number;
  terlambat: number;
  belum: number;
}

export interface DosenFolderSlot {
  id: number;
  category: 'Tugas' | 'UTS' | 'UAS';
  meetingNumber: number | null;
  title: string;
  description: string;
  deadline: string;
  allowGroup: boolean;
  counts: FolderCounts;
  submittedCount: number;
}

export interface DosenCourseStructure {
  course: { id: number; code: string; name: string };
  tugasMeetings: DosenFolderSlot[];
  utsSlot: DosenFolderSlot | null;
  uasSlot: DosenFolderSlot | null;
}

export interface SubmittedFileItem {
  submissionId: number;
  studentId: number;
  studentName: string;
  studentNim: string;
  submissionType: 'individu' | 'kelompok';
  groupName: string | null;
  groupMembers: string[];
  originalFilename: string;
  fileSize: number;
  uploadedAt: string;
  updatedAt: string;
  status: 'sudah' | 'terlambat';
}

export interface RecapRow {
  studentId: number;
  nim: string;
  name: string;
  groupName: string | null;
  status: SubmissionStatus;
  submissionId: number | null;
  submissionType: 'individu' | 'kelompok' | null;
  submittedByGroup: string | null;
  submittedByName: string | null;
  originalFilename: string | null;
  fileSize: number | null;
  uploadedAt: string | null;
}

export interface SlotDetailAndRecap {
  slot: {
    id: number;
    courseId: number;
    courseCode: string;
    courseName: string;
    lecturerName: string;
    category: 'Tugas' | 'UTS' | 'UAS';
    meetingNumber: number | null;
    title: string;
    description: string;
    deadline: string;
    allowGroup: boolean;
  };
  submittedFiles: SubmittedFileItem[];
  recapRows: RecapRow[];
  counts: FolderCounts;
}
