-- IOMBD Exam App — demo seed data (DEMO ONLY, not real students/teachers)
-- Apply after schema.sql: wrangler d1 execute EXAM_DB --file=exam/seed.sql
-- Demo logins (passwords are documented in exam/README.md):
--   admin / admin123   | T001 (teacher, এসো আরবী শিখি) / teacher123
--   S001 / student123  | S002 / student123  (1st year demo students)
-- The demo monthly exam uses the 5 sample questions for এসো আরবী শিখি;
-- the other 5 template questions are seeded into the question bank only.
-- Demo exam total is 29 (3 MCQ x 3 + 1 typed x 6 + 1 khata x 14) because the
-- template has only 3 MCQ for this subject; a real monthly exam has 10 MCQ (=50).

-- Demo users (password = sha256_hex(salt + password))
INSERT OR REPLACE INTO users (id,name,role,year,subject,password_hash,salt) VALUES ('admin','অফিস (ডেমো)','admin',NULL,NULL,'e6af7a5174a92823b17ee9051cc2dabb0c3e03975db27c5fb9dae1f519a9e882','demo-admin-salt-0001');
INSERT OR REPLACE INTO users (id,name,role,year,subject,password_hash,salt) VALUES ('T001','ডেমো শিক্ষক','teacher',NULL,'এসো আরবী শিখি','ad212d692dd854750b4e110fe7949241d21af9adac17e4b4f7fdaf3bbba37b14','demo-teacher-salt-0001');
INSERT OR REPLACE INTO users (id,name,role,year,subject,password_hash,salt) VALUES ('S001','ডেমো শিক্ষার্থী ১','student','১ম বর্ষ',NULL,'fa6d1d467d672cc0d02e9236dcb87299333b541364c65d8840c1775d96b38e24','demo-student-salt-0001');
INSERT OR REPLACE INTO users (id,name,role,year,subject,password_hash,salt) VALUES ('S002','ডেমো শিক্ষার্থী ২','student','১ম বর্ষ',NULL,'97060f72612ebd8da09fff5a068eca2d70001ca216214faaef98c0e457d38f79','demo-student-salt-0002');

-- Demo monthly exam: এসো আরবী শিখি (wide window so it is always open for testing)
-- Syllabus: ১ম–৩য় অধ্যায়, পৃষ্ঠা ১–১০, with a short study advice.
INSERT OR REPLACE INTO exams (id,title,type,subject,year,start_at,end_at,duration_min,marks_mcq,marks_typed,marks_khata,req_mcq,req_typed,req_khata,published,syllabus,created_by) VALUES
('demo-exam-001','মাসিক পরীক্ষা — এসো আরবী শিখি (ডেমো)','মাসিক','এসো আরবী শিখি','১ম বর্ষ','2026-01-01T00:00:00Z','2027-12-31T23:59:59Z',60,3,6,14,8,2,1,0,'{"from_chapter":"১ম অধ্যায়","to_chapter":"৩য় অধ্যায়","chapter_names":"আলিফ-বা ও হারাকাত, তানবীন, জযম","pages_from":1,"pages_to":10,"advice":"প্রতিদিন ১০ মিনিট করে পড়ুন — নতুন শব্দ মুখস্থ করে খাতায় লিখে অভ্যাস করুন।"}','admin');

-- Sample questions from the Excel template (all 10 go to the question bank;
-- the 5 for এসো আরবী শিখি are also linked to the demo exam)
INSERT OR REPLACE INTO questions (id,exam_id,subject,type,question,options_json,correct_answer,marks,bank) VALUES ('demo-q01','demo-exam-001','এসো আরবী শিখি','mcq','‘كِتَابٌ’ শব্দের অর্থ কী?','{"ক": "বই", "খ": "কলম", "গ": "খাতা", "ঘ": "চেয়ার"}','ক',4,1);
INSERT OR REPLACE INTO questions (id,exam_id,subject,type,question,options_json,correct_answer,marks,bank) VALUES ('demo-q02','demo-exam-001','এসো আরবী শিখি','mcq','‘قَلَمٌ’ শব্দের অর্থ কী?','{"ক": "খাতা", "খ": "কলম", "গ": "বই", "ঘ": "চেয়ার"}','খ',4,1);
INSERT OR REPLACE INTO questions (id,exam_id,subject,type,question,options_json,correct_answer,marks,bank) VALUES ('demo-q03','demo-exam-001','এসো আরবী শিখি','mcq','‘مَدْرَسَةٌ’ শব্দের অর্থ কী?','{"ক": "মসজিদ", "খ": "বাজার", "গ": "মাদ্রাসা", "ঘ": "বাড়ি"}','গ',4,1);
INSERT OR REPLACE INTO questions (id,exam_id,subject,type,question,options_json,correct_answer,marks,bank) VALUES ('demo-q04',NULL,'আল ফিকহুল মুয়াস্সার','mcq','ওযুর ফরয কয়টি?','{"ক": "৩টি", "খ": "৪টি", "গ": "৫টি", "ঘ": "৬টি"}','খ',4,1);
INSERT OR REPLACE INTO questions (id,exam_id,subject,type,question,options_json,correct_answer,marks,bank) VALUES ('demo-q05',NULL,'আল ফিকহুল মুয়াস্সার','mcq','গোসলের ফরয কয়টি?','{"ক": "২টি", "খ": "৩টি", "গ": "৪টি", "ঘ": "৫টি"}','খ',4,1);
INSERT OR REPLACE INTO questions (id,exam_id,subject,type,question,options_json,correct_answer,marks,bank) VALUES ('demo-q06','demo-exam-001','এসো আরবী শিখি','typed','‘আসসালামু আলাইকুম’ — এর জবাবে কী বলতে হয়? মোবাইলে টাইপ করে লিখুন।',NULL,'শিক্ষক দেখবেন',5,1);
INSERT OR REPLACE INTO questions (id,exam_id,subject,type,question,options_json,correct_answer,marks,bank) VALUES ('demo-q07',NULL,'আল ফিকহুল মুয়াস্সার','typed','ওযুর চারটি ফরযের নাম মোবাইলে টাইপ করে লিখুন।',NULL,'শিক্ষক দেখবেন',5,1);
INSERT OR REPLACE INTO questions (id,exam_id,subject,type,question,options_json,correct_answer,marks,bank) VALUES ('demo-q08',NULL,'এসো ফিক্বহ শিখি','typed','তায়াম্মুম কখন করা যায়? মোবাইলে টাইপ করে লিখুন।',NULL,'শিক্ষক দেখবেন',5,1);
INSERT OR REPLACE INTO questions (id,exam_id,subject,type,question,options_json,correct_answer,marks,bank) VALUES ('demo-q09',NULL,'আল ফিকহুল মুয়াস্সার','khata','নামাজের ফরযগুলো খাতায় লিখুন ও ছবি তুলে জমা দিন।',NULL,'শিক্ষক দেখবেন',10,1);
INSERT OR REPLACE INTO questions (id,exam_id,subject,type,question,options_json,correct_answer,marks,bank) VALUES ('demo-q10','demo-exam-001','এসো আরবী শিখি','khata','সূরা ফাতিহা খাতায় লিখুন ও ছবি তুলে জমা দিন।',NULL,'শিক্ষক দেখবেন',10,1);
