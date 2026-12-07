-- IOMBD Exam App — Cloudflare D1 schema (SQLite)
-- Database binding name: EXAM_DB
-- Apply: wrangler d1 execute EXAM_DB --file=exam/schema.sql
-- All timestamps are ISO-8601 UTC strings. Marks are REAL so half-marks are possible.

PRAGMA foreign_keys = ON;

-- Users: admin (office), teacher, student.
-- id is the login ID (Edufy student ID for students, e.g. S001; teacher code, e.g. T001).
-- subject: for teachers, the subject they teach (must match an exam subject exactly).
-- subjects: for teachers, a JSON array of ALL the subject strings they
-- teach, e.g. '["এসো নাহব শিখি ও শরহে মিয়াতে আমেল","আত-তামরীনুল কিতাবী"]'.
-- subject is always kept as subjects[0] (or NULL when the list is empty),
-- so old single-subject code keeps working. A teacher sees/marks/creates
-- for every subject in this list (scripts, bank questions, syllabus).
-- NULL / '' / invalid JSON = no subjects (falls back to [subject]).
-- Set ONLY by the admin (PUT /api/admin/users/:id/subjects); a teacher
-- can never set their own. Live migration:
--   ALTER TABLE users ADD COLUMN subjects TEXT;
-- year: for students, e.g. '১ম বর্ষ'. Pilot is 1st year only.
-- teaching_years: for teachers, a JSON array of the year ints they teach,
-- e.g. '[2,3]'. NULL / '' / invalid JSON = the teacher teaches no year =
-- they see no live-class links. Set ONLY by the admin (PUT
-- /api/admin/users/:id/teaching-years); a teacher can never set their own.
-- per_class_rate: for teachers, the pay per class in BDT (e.g. 200, 1500,
-- 2500). The teacher's salary = (number of their class recordings) x
-- per_class_rate. Set ONLY by the admin (teacher create form / the users
-- tab rate field, PUT /api/admin/users/:id). A payment record stores the
-- rate used AT THE TIME of payment, so a later rate change never rewrites
-- an old payment. Live migration:
--   ALTER TABLE users ADD COLUMN per_class_rate INTEGER NOT NULL DEFAULT 200;
-- password_hash = '' (empty) means NO password set yet — an imported student
-- (Excel import) or an account whose password the office cleared. The student
-- sets their own password on first login (POST /api/auth/setup-password);
-- login refuses such accounts with 409 (code password_not_set). No schema
-- change was needed for this: '' fits the existing NOT NULL column, so the
-- live database needs no migration. A set password is SHA-256(salt + password).
CREATE TABLE IF NOT EXISTS users (
  id             TEXT PRIMARY KEY,
  name           TEXT NOT NULL,
  role           TEXT NOT NULL CHECK (role IN ('admin','teacher','student')),
  year           TEXT,
  subject        TEXT,
  subjects       TEXT,
  teaching_years TEXT,
  per_class_rate INTEGER NOT NULL DEFAULT 200,
  email         TEXT,
  password_hash  TEXT NOT NULL,
  salt           TEXT NOT NULL,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

-- Sessions (cookie token -> user). Token is a random hex string.
CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

-- Exams. Marks are per question type for THIS exam (configurable per exam).
-- req_* = how many answers the student must give (capped to available questions).
-- type: মাসিক | প্রথম সাময়িক | দ্বিতীয় সাময়িক | বার্ষিক পরীক্ষা
-- publish_at: if set, results become visible at that time even if published=0.
CREATE TABLE IF NOT EXISTS exams (
  id           TEXT PRIMARY KEY,
  title        TEXT NOT NULL,
  type         TEXT NOT NULL CHECK (type IN ('মাসিক','প্রথম সাময়িক','দ্বিতীয় সাময়িক','বার্ষিক পরীক্ষা')),
  subject      TEXT NOT NULL,
  year         TEXT NOT NULL DEFAULT '১ম বর্ষ',
  start_at     TEXT NOT NULL,
  end_at       TEXT NOT NULL,
  duration_min INTEGER NOT NULL DEFAULT 60,
  marks_mcq    INTEGER NOT NULL DEFAULT 4,
  marks_typed  INTEGER NOT NULL DEFAULT 5,
  marks_khata  INTEGER NOT NULL DEFAULT 10,
  req_mcq      INTEGER NOT NULL DEFAULT 10,
  req_typed    INTEGER NOT NULL DEFAULT 4,
  req_khata    INTEGER NOT NULL DEFAULT 4,
  published    INTEGER NOT NULL DEFAULT 0,
  publish_at   TEXT,
  status       TEXT NOT NULL DEFAULT 'published',
  syllabus     TEXT,
  marks_locked INTEGER NOT NULL DEFAULT 0,
  created_by   TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
-- status: 'published' (default — visible to students) or 'draft' (a teacher's
-- submitted question paper, awaiting the office: the office sets the time,
-- may change the marks, then publishes it; students never see a draft).
-- Drafts carry placeholder start_at/end_at 2099-01-01 (see util.js
-- DRAFT_START_AT / DRAFT_END_AT) — the publish step must replace them.
-- Live migration (run BEFORE deploying code that reads status):
--   ALTER TABLE exams ADD COLUMN status TEXT NOT NULL DEFAULT 'published';
-- marks_locked: 1 = teachers can no longer change marks for this exam (they
-- can still see the scripts and the marks). Only the admin can change marks
-- on a locked exam (POST /api/admin/results/:attemptId/mark), and only the
-- admin can lock/unlock (POST /api/admin/exams/:id/lock). The admin locks an
-- exam (or a whole term, from the class-results sheet) after all marking is
-- done and the result is published — like Edufy's editing lock.
-- Live migration:
--   ALTER TABLE exams ADD COLUMN marks_locked INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_exams_subject ON exams(subject);

-- Questions. exam_id NULL + bank=1 means "question bank only" (not in any exam).
-- A question imported into an exam is ALSO saved to the bank (bank=1) so it can
-- be reused in a later exam. Reuse = copy the row with a new exam_id.
-- options_json: {"ক":"...","খ":"...","গ":"...","ঘ":"..."} for MCQ, NULL otherwise.
-- correct_answer: ক/খ/গ/ঘ for MCQ, 'শিক্ষক দেখবেন' for typed/khata.
-- marks: the marks written in the Excel file (reference). Scoring always uses the
-- EXAM's marks_* for that type, so marks stay configurable per exam.
CREATE TABLE IF NOT EXISTS questions (
  id             TEXT PRIMARY KEY,
  exam_id        TEXT REFERENCES exams(id),
  subject        TEXT NOT NULL,
  type           TEXT NOT NULL CHECK (type IN ('mcq','typed','khata')),
  question       TEXT NOT NULL,
  options_json   TEXT,
  correct_answer TEXT,
  marks          REAL NOT NULL DEFAULT 0,
  bank           INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_questions_exam ON questions(exam_id);
CREATE INDEX IF NOT EXISTS idx_questions_bank ON questions(bank, subject, type);

-- Attempts: one row per student per exam (one attempt only).
-- order_json: the shuffled questions + shuffled MCQ option order for this student,
-- e.g. {"mcq":[{"qid":"...","options":["গ","ক","খ","ঘ"]}],"typed":["..."],"khata":["..."]}
-- status: in_progress | submitted | marked
-- total_marks: running total (MCQ auto-marks at submit; typed/khata added by teacher).
CREATE TABLE IF NOT EXISTS attempts (
  id           TEXT PRIMARY KEY,
  exam_id      TEXT NOT NULL REFERENCES exams(id),
  student_id   TEXT NOT NULL REFERENCES users(id),
  status       TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress','submitted','marked')),
  started_at   TEXT NOT NULL,
  submitted_at TEXT,
  order_json   TEXT NOT NULL,
  total_marks  REAL NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  UNIQUE (exam_id, student_id)
);
CREATE INDEX IF NOT EXISTS idx_attempts_exam ON attempts(exam_id);
CREATE INDEX IF NOT EXISTS idx_attempts_student ON attempts(student_id);

-- Answers: one row per question in the attempt's shuffled set.
-- answer_text: MCQ = original option key (ক/খ/গ/ঘ); typed = the typed text.
-- photo_key: R2 object key for a khata photo (NULL otherwise).
-- auto_marks: MCQ marks given automatically at submit (NULL until submitted).
-- marks: teacher-given marks for typed/khata (NULL until marked).
-- comment: teacher's comment (মতামত) for this answer.
CREATE TABLE IF NOT EXISTS answers (
  id           TEXT PRIMARY KEY,
  attempt_id   TEXT NOT NULL REFERENCES attempts(id),
  question_id  TEXT NOT NULL REFERENCES questions(id),
  answer_text  TEXT,
  photo_key    TEXT,
  auto_marks   REAL,
  marks        REAL,
  comment      TEXT,
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  UNIQUE (attempt_id, question_id)
);
CREATE INDEX IF NOT EXISTS idx_answers_attempt ON answers(attempt_id);

-- Books (PDF downloads, Google Drive links only — no file is stored here).
-- The app stores only the Drive link, normalised to the direct-download form
-- (https://drive.google.com/uc?export=download&id=<ID>) so clicking
-- "ডাউনলোড" starts the download at once. No cover image, no description —
-- book name + download link only. year is 1–5 (users.year is the Bengali
-- text '১ম বর্ষ' … '৫ম বর্ষ' — see yearTextToInt in functions/api/_lib/util.js).
-- Books are NOT exam data: the 1-year data purge (purgeOldExamData) never
-- touches them — a book stays until the office deletes it.
CREATE TABLE IF NOT EXISTS books (
  id         TEXT PRIMARY KEY,
  title      TEXT NOT NULL,
  year       INTEGER NOT NULL CHECK (year BETWEEN 1 AND 5),
  drive_link TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_books_year ON books(year, sort_order, title);

-- Class recordings (YouTube links only — no video file is stored here).
-- The app stores only the YouTube link (watch URL, as-is); clicking
-- "রেকর্ড দেখুন" opens it in a new tab. No thumbnail, no image.
-- Recordings are for STUDENTS (own year only) and ADMIN only — teachers
-- must never see them (GET /api/recordings returns 403 for teachers;
-- Nazrin, 2026-12-05 — same rule as books). class_date is ISO
-- YYYY-MM-DD (the date of the class, from the routine). A recording is
-- identified by (book, year, class_date) for import upserts.
-- teacher_id: the teacher who taught this class (users.id, e.g. 'E0008'),
-- set by the office when adding/importing a recording (optional — a
-- recording with no teacher simply belongs to no teacher). It is what
-- lets a teacher see ONLY their own classes' ratings (GET
-- /api/teacher/ratings filters recordings by teacher_id). Live migration:
--   ALTER TABLE recordings ADD COLUMN teacher_id TEXT;
--   (then backfill the 1st-year rows by book — see the migration notes).
-- Recordings are NOT exam data: the 1-year data purge never touches
-- them — a recording stays until the office deletes it.
CREATE TABLE IF NOT EXISTS recordings (
  id           TEXT PRIMARY KEY,
  book         TEXT NOT NULL,
  year         INTEGER NOT NULL CHECK (year BETWEEN 1 AND 5),
  class_date   TEXT NOT NULL,
  youtube_link TEXT NOT NULL,
  teacher_id   TEXT,
  sort_order   INTEGER NOT NULL DEFAULT 0,
  created_by   TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_recordings_year ON recordings(year, book, class_date);
CREATE INDEX IF NOT EXISTS idx_recordings_teacher ON recordings(teacher_id);

-- Class ratings (students rate a class after attending it).
-- One rating per student per class (UNIQUE(recording_id, student_id)) —
-- a rating can never be edited or re-submitted. stars is 1–5; comment is
-- optional. The teacher sees ONLY their own classes' ratings (via
-- recordings.teacher_id); the admin sees all. Ratings are NOT exam data:
-- the 1-year data purge never touches them — a rating stays until its
-- recording is deleted (ON DELETE CASCADE). Live migration:
--   CREATE TABLE IF NOT EXISTS class_ratings (...);
CREATE TABLE IF NOT EXISTS class_ratings (
  id           TEXT PRIMARY KEY,
  recording_id TEXT NOT NULL REFERENCES recordings(id) ON DELETE CASCADE,
  student_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  stars        INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
  comment      TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  UNIQUE (recording_id, student_id)
);
CREATE INDEX IF NOT EXISTS idx_ratings_recording ON class_ratings(recording_id);
CREATE INDEX IF NOT EXISTS idx_ratings_student ON class_ratings(student_id);

-- Teacher payments (salary: pay per class, counted from class recordings).
-- A teacher's pay for a period = (their recordings in that period) x
-- (their per_class_rate). A recording is "paid" for a teacher when its
-- class_date falls inside one of that teacher's payment periods; it is
-- "unpaid" when it falls in NO payment period for that teacher. There is
-- NO paid flag on recordings — the payment periods decide it, so a payment
-- can never be recorded twice for the same classes: the pay endpoint
-- rejects a period that overlaps an existing payment for that teacher
-- (400). A payment stores class_count, rate and total AT THE TIME of
-- payment, so a later rate change never rewrites an old payment. paid_by
-- is the admin user id who marked it paid. Live migration:
--   CREATE TABLE IF NOT EXISTS teacher_payments (...);
CREATE TABLE IF NOT EXISTS teacher_payments (
  id           TEXT PRIMARY KEY,
  teacher_id   TEXT NOT NULL REFERENCES users(id),
  period_start TEXT NOT NULL,
  period_end   TEXT NOT NULL,
  class_count  INTEGER NOT NULL,
  rate         INTEGER NOT NULL,
  total        INTEGER NOT NULL,
  paid_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  paid_by      TEXT,
  note         TEXT
);
CREATE INDEX IF NOT EXISTS idx_payments_teacher ON teacher_payments(teacher_id);

-- Live class links (Google Meet, one link per year, 1–5).
-- The office sets one Meet link per year from the admin panel; students see
-- ONLY their own year's link (a "লাইভ ক্লাসে যোগ দিন" button that opens
-- the Meet link in a new tab), teachers see ONLY the links for the years
-- they teach (users.teaching_years), and the admin sees/manages all five.
-- A year with no row has no link yet. The link is stored as-is (any https
-- URL; the admin UI labels it a Google Meet link). Live class links are
-- NOT exam data: the 1-year data purge never touches them — a link stays
-- until the office changes or clears it.
CREATE TABLE IF NOT EXISTS live_class_links (
  year       INTEGER PRIMARY KEY CHECK (year BETWEEN 1 AND 5),
  meet_link  TEXT NOT NULL,
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
