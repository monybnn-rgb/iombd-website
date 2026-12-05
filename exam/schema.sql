-- IOMBD Exam App — Cloudflare D1 schema (SQLite)
-- Database binding name: EXAM_DB
-- Apply: wrangler d1 execute EXAM_DB --file=exam/schema.sql
-- All timestamps are ISO-8601 UTC strings. Marks are REAL so half-marks are possible.

PRAGMA foreign_keys = ON;

-- Users: admin (office), teacher, student.
-- id is the login ID (Edufy student ID for students, e.g. S001; teacher code, e.g. T001).
-- subject: for teachers, the subject they teach (must match an exam subject exactly).
-- year: for students, e.g. '১ম বর্ষ'. Pilot is 1st year only.
CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL,
  role          TEXT NOT NULL CHECK (role IN ('admin','teacher','student')),
  year          TEXT,
  subject       TEXT,
  password_hash TEXT NOT NULL,
  salt          TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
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
-- type: মাসিক | প্রথম সাময়িক | দ্বিতীয় সাময়িক | তৃতীয় সাময়িক
-- publish_at: if set, results become visible at that time even if published=0.
CREATE TABLE IF NOT EXISTS exams (
  id           TEXT PRIMARY KEY,
  title        TEXT NOT NULL,
  type         TEXT NOT NULL CHECK (type IN ('মাসিক','প্রথম সাময়িক','দ্বিতীয় সাময়িক','তৃতীয় সাময়িক')),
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
  syllabus     TEXT,
  created_by   TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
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
