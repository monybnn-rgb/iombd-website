-- IOMBD Exam App — real 1st-year book list (SEED, not demo)
-- Source: 1st-year Google Sites page (আলেম ১ম বর্ষ), read 2026-12-05.
-- 19 books, all year 1. Apply AFTER schema.sql (books table):
--   wrangler d1 execute exam-db --file=exam/seed-books-1st-year.sql
-- IDs are stable (book-1st-01 … book-1st-19) so re-running replaces,
-- never duplicates. Drive links are stored in the direct-download
-- form (uc?export=download&id=...) — exactly what the app stores
-- when the office imports the matching file
-- exam/assets/IOMBD_Books_1st_Year.xlsx. The one non-Drive link
-- (আল-ফিকহুল মুয়াসসার (শরাহ) — e-library PDF) is stored as-is.
-- "উর্দু কায়দা" is NOT here: the page names it but has no link.
-- 2nd/3rd/4th-year books are added later by the office (admin/import).

INSERT OR REPLACE INTO books (id, title, year, drive_link, sort_order, created_by) VALUES ('book-1st-01', 'এসো আরবী শিখি - ১ম খণ্ড', 1, 'https://drive.google.com/uc?export=download&id=1i40QjchNrVFcc9uy9Ds1KmWpfEstPDQY', 1, 'seed');
INSERT OR REPLACE INTO books (id, title, year, drive_link, sort_order, created_by) VALUES ('book-1st-02', 'এসো আরবী শিখি - ২য় খণ্ড', 1, 'https://drive.google.com/uc?export=download&id=1ONAfH5vj7H3FNNaX7AXpgpHzJtan38Fu', 2, 'seed');
INSERT OR REPLACE INTO books (id, title, year, drive_link, sort_order, created_by) VALUES ('book-1st-03', 'মীযানুসসরফ ও মুনশায়িব', 1, 'https://drive.google.com/uc?export=download&id=1V6G-r0kN7QC10p1NK46rRZGLPYuf228E', 3, 'seed');
INSERT OR REPLACE INTO books (id, title, year, drive_link, sort_order, created_by) VALUES ('book-1st-04', 'এসো আরবী শিখি ২য় খণ্ড (২য় ও ৩য় অধায়)', 1, 'https://drive.google.com/uc?export=download&id=1_CYJ5NlHhs4MS1PCbI3Ltz06ekPxeUM5', 4, 'seed');
INSERT OR REPLACE INTO books (id, title, year, drive_link, sort_order, created_by) VALUES ('book-1st-05', 'আল_তামরীন_আল_কিতাবী', 1, 'https://drive.google.com/uc?export=download&id=1Ayyx0_Uti3ogMTfeYmi7Vi10k2Zat82U', 5, 'seed');
INSERT OR REPLACE INTO books (id, title, year, drive_link, sort_order, created_by) VALUES ('book-1st-06', 'শরহে মিয়াতে আমেল', 1, 'https://drive.google.com/uc?export=download&id=1fpYKK63xJF1KBHHJHY6XoUn0dNCm-Kwr', 6, 'seed');
INSERT OR REPLACE INTO books (id, title, year, drive_link, sort_order, created_by) VALUES ('book-1st-07', 'এসো উর্দু শিখি', 1, 'https://drive.google.com/uc?export=download&id=1F-w7bIWtjH2pEvoSPfuZs3fNASQEht8w', 7, 'seed');
INSERT OR REPLACE INTO books (id, title, year, drive_link, sort_order, created_by) VALUES ('book-1st-08', 'এসো ফিকহ শিখি', 1, 'https://drive.google.com/uc?export=download&id=1fbqjMd1lic8UOUytsM8_ePCMS8hNWsA4', 8, 'seed');
INSERT OR REPLACE INTO books (id, title, year, drive_link, sort_order, created_by) VALUES ('book-1st-09', 'ছফওয়াতুল মাছাদির', 1, 'https://drive.google.com/uc?export=download&id=1Lm1hTUre9rjjgrWm_snVre4yHwoQh3dJ', 9, 'seed');
INSERT OR REPLACE INTO books (id, title, year, drive_link, sort_order, created_by) VALUES ('book-1st-10', 'এসো নাহ্ব শিখি', 1, 'https://drive.google.com/uc?export=download&id=1zw1nP15jKQyoDu_iMg_gzyd54FyPjuK7', 10, 'seed');
INSERT OR REPLACE INTO books (id, title, year, drive_link, sort_order, created_by) VALUES ('book-1st-11', 'মুনশাইব বাংলা', 1, 'https://drive.google.com/uc?export=download&id=1KIw9hIk3K5mzGZQLs7UKOiUmQKbq7FWI', 11, 'seed');
INSERT OR REPLACE INTO books (id, title, year, drive_link, sort_order, created_by) VALUES ('book-1st-12', 'আল-ফিকহুল মুয়াসসার -১ (১-১০০ পৃষ্ঠা)', 1, 'https://drive.google.com/uc?export=download&id=1mjlmANEqKTHdOXuJYqt6WXmhxI9ejI-o', 12, 'seed');
INSERT OR REPLACE INTO books (id, title, year, drive_link, sort_order, created_by) VALUES ('book-1st-13', 'আদাবুল মুতাল্লিমিন - উর্দু', 1, 'https://drive.google.com/uc?export=download&id=1z6KxEMuIqjh8pVuQEnJKWSolsU729Emd', 13, 'seed');
INSERT OR REPLACE INTO books (id, title, year, drive_link, sort_order, created_by) VALUES ('book-1st-14', 'তালীমুল ইসলাম - উর্দু', 1, 'https://drive.google.com/uc?export=download&id=1L3kZh094vU5y4czCM81UvWGEVFHwdbrw', 14, 'seed');
INSERT OR REPLACE INTO books (id, title, year, drive_link, sort_order, created_by) VALUES ('book-1st-15', 'আল-ফিকহুল মুয়াসসার (শরাহ)', 1, 'https://elibrary.iom.edu.bd/wp-content/uploads/2020/01/N-Al-fiqahul-mooassar.pdf', 15, 'seed');
INSERT OR REPLACE INTO books (id, title, year, drive_link, sort_order, created_by) VALUES ('book-1st-16', 'তালীমুল ইসলাম-বাংলা ১ম খণ্ড', 1, 'https://drive.google.com/uc?export=download&id=11jNcM-huTp3Pz3h3LBAaiaWCeQcOs06y', 16, 'seed');
INSERT OR REPLACE INTO books (id, title, year, drive_link, sort_order, created_by) VALUES ('book-1st-17', 'নুরানি কাইদা (আমাদের নিজস্ব প্রকাশিত)', 1, 'https://drive.google.com/uc?export=download&id=1JxTBCpX05zg_3jC4bGs2-akeuvny-uY5', 17, 'seed');
INSERT OR REPLACE INTO books (id, title, year, drive_link, sort_order, created_by) VALUES ('book-1st-18', 'আমপারা - ৩০ তম পারা (আমাদের নিজস্ব প্রকাশিত)', 1, 'https://drive.google.com/uc?export=download&id=1in1MmZh3SGcqiDjMn9gYKJ1NbRUQ1FaM', 18, 'seed');
INSERT OR REPLACE INTO books (id, title, year, drive_link, sort_order, created_by) VALUES ('book-1st-19', 'নুরানী পদ্ধতিতে কুরআন শিক্ষা', 1, 'https://drive.google.com/uc?export=download&id=1MzoePkXvTLiehwv37o8GwBBMxQE9NmPI', 19, 'seed');
