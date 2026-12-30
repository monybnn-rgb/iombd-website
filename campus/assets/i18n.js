// IOMBD Exam App — IN-APP Bengali/English toggle (logged-in pages).
//
// Why this exists (2026-12-05, live failure): the Google Translate
// switcher (exam/assets/translate.js) does NOT work on logged-in exam
// pages. Clicking "Switch to English" either does nothing or navigates to
// the Google Translate proxy (translate.goog), which cannot carry the
// iombd.com login session — the app bounces back to the Bengali
// login/student panel. The proxy can never work for authenticated pages.
// So the exam app now translates ITSELF: a built-in UI-string dictionary
// in this file. Switching is instant, on the same page, with no navigation
// and no session loss. Bengali is the default; English is the alternate.
// The timer always stays in Bengali digits (bn()), and dates stay in
// Bengali (fmtDT/fmtDay use bn-BD) — only the UI chrome translates.
// The public website pages keep using Google Translate (it works there);
// this file is only for the exam app. translate.js is no longer loaded
// by any exam page.
//
// How it works:
// - Static text in the .html files carries data-i18n="key" (and
//   data-i18n-ph="key" for input placeholders). applyExamLang() swaps
//   those in place — no re-render, no input loss.
// - Dynamic text built by the page scripts uses t('key'). When the
//   language changes, each page re-renders its lists via a listener
//   registered with onExamLangChange(fn) (forms are NOT re-rendered, so
//   typed input is never lost; their labels use data-i18n instead).
// - The choice is stored in localStorage ('exam-lang') and applied on
//   every exam page load. Works fully offline — no Google script needed.
(function () {
  'use strict';

  var DICT = {
    // ---------- header / footer (exam.js) ----------
    'common.brand': { bn: 'তলাবা ক্যাম্পাস — IOMBD', en: 'Talaba Campus — IOMBD' },
    'common.brandSub': { bn: 'ইসলামিক অনলাইন মাদ্রাসা বাংলাদেশ', en: 'Islamic Online Madrasa Bangladesh' },
    'common.navStudent': { bn: 'আমার পরীক্ষা', en: 'My Exams' },
    'common.navTeacher': { bn: 'খাতা দেখুন', en: 'Mark Scripts' },
    'common.navAdmin': { bn: 'অ্যাডমিন', en: 'Admin' },
    'common.navLogin': { bn: 'লগইন', en: 'Login' },
    'common.navLogout': { bn: 'লগআউট', en: 'Logout' },
    'common.footNote': { bn: 'পরীক্ষা সংক্রান্ত সমস্যা হলে অফিসে জানান।', en: 'For exam problems, contact the office.' },
    'common.sylTitle': { bn: '📖 সিলেবাস', en: '📖 Syllabus' },
    'common.sylChapters': { bn: 'অধ্যায়:', en: 'Chapters:' },
    'common.sylChapterNames': { bn: 'অধ্যায়ের নাম:', en: 'Chapter names:' },
    'common.sylPages': { bn: 'পৃষ্ঠা:', en: 'Pages:' },
    'common.sylAdvice': { bn: 'শিক্ষকের মতামত:', en: "Teacher's advice:" },
    'common.booksEmpty': { bn: 'এখনো কোনো বই দেওয়া হয়নি — অফিস বই দিলে এখানে আসবে।', en: 'No books yet — books will appear here once the office adds them.' },
    'common.booksMain': { bn: '📘 মূল বই', en: '📘 Main Books' },
    'common.booksSharah': { bn: '📖 শরাহ', en: '📖 Sharah (Commentaries)' },
    'common.recEmpty': { bn: 'এই কিতাবের কোনো রেকর্ড এখনো দেওয়া হয়নি — অফিস রেকর্ড দিলে এখানে আসবে।', en: 'No recordings for this book yet — recordings will appear here once the office adds them.' },
    'common.loading': { bn: 'লোড হচ্ছে…', en: 'Loading…' },

    // ---------- login page (index.html) ----------
    'login.title': { bn: 'তলাবা ক্যাম্পাসে লগইন করুন', en: 'Log in to Talaba Campus' },
    'login.lede': { bn: 'শিক্ষার্থীরা Edufy-র ছাত্র আইডি দিয়ে লগইন করবেন। প্রথমবার লগইনে নিজের পাসওয়ার্ড তৈরি করতে হবে — তারপর থেকে সেই পাসওয়ার্ডেই লগইন। শিক্ষক ও অফিসের আলাদা লগইন আছে।', en: 'Students log in with their Edufy student ID. On first login, create your own password — then log in with that password. Teachers and the office have separate logins.' },
    'login.idLabel': { bn: 'আইডি', en: 'ID' },
    'login.idPh': { bn: 'যেমন: S001', en: 'e.g. S001' },
    'login.next': { bn: 'পরের ধাপ', en: 'Next step' },
    'login.change': { bn: 'বদলান', en: 'Change' },
    'login.pwLabel': { bn: 'পাসওয়ার্ড', en: 'Password' },
    'login.pwPh': { bn: 'পাসওয়ার্ড লিখুন', en: 'Enter password' },
    'login.loginBtn': { bn: 'লগইন করুন', en: 'Log in' },
    'login.setupTitle': { bn: 'নতুন পাসওয়ার্ড তৈরি করুন', en: 'Create a new password' },
    'login.setupNote': { bn: 'এই পাসওয়ার্ড শুধু আপনার — কাউকে দেবেন না। পরে নিজেই বদলাতে পারবেন।', en: 'This password is only yours — do not share it. You can change it yourself later.' },
    'login.newPwLabel': { bn: 'নতুন পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)', en: 'New password (at least 6 characters)' },
    'login.newPwPh': { bn: 'নতুন পাসওয়ার্ড লিখুন', en: 'Enter new password' },
    'login.newPw2Label': { bn: 'নতুন পাসওয়ার্ড আবার লিখুন', en: 'Re-enter new password' },
    'login.newPw2Ph': { bn: 'আবার লিখুন', en: 'Re-enter' },
    'login.setupBtn': { bn: 'পাসওয়ার্ড তৈরি করে লগইন করুন', en: 'Create password and log in' },
    'login.demoTitle': { bn: 'ডেমো লগইন (শুধু পরীক্ষার জন্য)', en: 'Demo logins (for testing only)' },
    'login.demoNote': { bn: 'আসল ছাত্র-শিক্ষকের তালিকা অফিস দিলে এই ডেমো অ্যাকাউন্টগুলো মুছে দেওয়া হবে।', en: 'These demo accounts will be removed once the office gives the real student–teacher list.' },
    'login.demoAdmin': { bn: 'অ্যাডমিন (অফিস)', en: 'Admin (office)' },
    'login.demoTeacher': { bn: 'শিক্ষক', en: 'Teacher' },
    'login.demoStudent': { bn: 'শিক্ষার্থী', en: 'Student' },
    'login.forgot': { bn: 'পাসওয়ার্ড ভুলে গেলে অফিসে জানান (০১৬৪৭-৩৯৯৩০৩)।', en: 'Forgot your password? Tell the office (01647-399303).' },
    'login.errNotFound': { bn: 'এই ID পাওয়া যায়নি — অফিসে যোগাযোগ করুন।', en: 'This ID was not found — contact the office.' },
    'login.errPwShort': { bn: 'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।', en: 'Password must be at least 6 characters.' },
    'login.errPwMismatch': { bn: 'দুটো পাসওয়ার্ড মেলেনি।', en: 'The two passwords do not match.' },
    'login.errGeneric': { bn: 'হয়নি — আবার চেষ্টা করুন।', en: 'Failed — please try again.' },
    'login.errLogin': { bn: 'লগইন হয়নি।', en: 'Login failed.' },
    'login.errSetup': { bn: 'পাসওয়ার্ড তৈরি হয়নি।', en: 'Password was not created.' },

    // ---------- student page ----------
    'student.title': { bn: 'আমার পরীক্ষা', en: 'My Exams' },
    'student.lede': { bn: 'পরীক্ষার রুটিন আর প্রশ্ন — দুটো আলাদা বোতামে। “পরীক্ষার রুটিন”-এ কোন দিন কোন পরীক্ষা দেখুন; “পরীক্ষার প্রশ্ন”-এ পরীক্ষার সময় হলে প্রশ্ন পাবেন। প্রত্যেক পরীক্ষার “সিলেবাস” বোতাম চাপলে ওই বইয়ের সিলেবাস দেখা যাবে। “বই ডাউনলোড”-এ আপনার বর্ষের বইগুলো পাবেন, আর “ক্লাস রেকর্ড”-এ আপনার বর্ষের ক্লাসের রেকর্ড দেখতে পাবেন।', en: 'Exam routine and questions — two separate buttons. In “Exam Routine” see which exam is on which day; in “Exam Questions” you get the questions at exam time. Each exam’s “Syllabus” button shows that book’s syllabus. In “Book Downloads” you get your year’s books, and in “Class Recordings” you can watch your year’s class recordings.' },
    'student.tabRoutine': { bn: '📅 পরীক্ষার রুটিন', en: '📅 Exam Routine' },
    'student.tabQuestions': { bn: '❓ পরীক্ষার প্রশ্ন', en: '❓ Exam Questions' },
    'student.tabBooks': { bn: '📚 বই ডাউনলোড', en: '📚 Book Downloads' },
    'student.tabRecordings': { bn: '🎥 ক্লাস রেকর্ড', en: '🎥 Class Recordings' },
    'student.resultsTitle': { bn: 'আমার ফলাফল', en: 'My Results' },
    'student.todayTitle': { bn: 'আজকের পরীক্ষা', en: "Today's Exams" },
    'student.todayBadge': { bn: 'আজ', en: 'Today' },
    'student.upcomingTitle': { bn: 'আগামী পরীক্ষা', en: 'Upcoming Exams' },
    'student.finishedTitle': { bn: 'শেষ হওয়া পরীক্ষা', en: 'Finished Exams' },
    'student.noExamToday': { bn: 'আজ কোনো পরীক্ষা নেই।', en: 'No exam today.' },
    'student.noExams': { bn: 'এখন কোনো পরীক্ষা নেই।', en: 'No exams yet.' },
    'student.noResults': { bn: 'এখনো কোনো ফলাফল প্রকাশ হয়নি।', en: 'No results published yet.' },
    'student.badgeOpen': { bn: 'চলছে', en: 'Ongoing' },
    'student.badgeSoon': { bn: 'আসছে', en: 'Upcoming' },
    'student.badgeClosed': { bn: 'শেষ', en: 'Finished' },
    'student.badgeDone': { bn: 'জমা হয়েছে', en: 'Submitted' },
    'student.takeBtn': { bn: 'পরীক্ষা দিন', en: 'Take Exam' },
    'student.continueBtn': { bn: 'চালিয়ে যান', en: 'Continue' },
    'student.resultBtn': { bn: 'ফলাফল দেখুন', en: 'View Result' },
    'student.resultNotPub': { bn: 'ফলাফল এখনো প্রকাশ হয়নি', en: 'Result not published yet' },
    'student.locked': { bn: '🔒 লক করা — পরীক্ষা শুরু হবে: ', en: '🔒 Locked — exam starts: ' },
    'student.startsAt': { bn: 'পরীক্ষা শুরু হবে: ', en: 'Exam starts: ' },
    'student.timeUp': { bn: 'সময় শেষ', en: 'Time up' },
    'student.minutes': { bn: 'মিনিট', en: 'minutes' },
    'student.totalMarks': { bn: 'মোট', en: 'Total' },
    'student.marksWord': { bn: 'নম্বর', en: 'marks' },
    'student.teacher': { bn: 'শিক্ষক: ', en: 'Teacher: ' },
    'student.sylShow': { bn: '📖 সিলেবাস দেখুন', en: '📖 View Syllabus' },
    'student.sylHide': { bn: '📖 সিলেবাস লুকান', en: '📖 Hide Syllabus' },
    'student.sylNone': { bn: 'সিলেবাস এখনো দেওয়া হয়নি।', en: 'Syllabus not given yet.' },
    'student.booksTitle': { bn: 'আমার বর্ষের বই', en: "My year's books" },
    'student.booksTitleAll': { bn: 'বই ডাউনলোড', en: 'Book Downloads' },
    'student.booksNoYear': { bn: 'আপনার বর্ষ এখনো ঠিক করা হয়নি — অফিসকে জানান। আপাতত সব বর্ষের বই দেখানো হচ্ছে।', en: 'Your year is not set yet — tell the office. Showing all years’ books for now.' },
    'student.recTitle': { bn: 'আমার বর্ষের ক্লাস রেকর্ড', en: "My year's class recordings" },
    'student.recTitleAll': { bn: 'ক্লাস রেকর্ড', en: 'Class Recordings' },
    'student.recNoYear': { bn: 'আপনার বর্ষ এখনো ঠিক করা হয়নি — অফিসকে জানান। আপাতত সব বর্ষের রেকর্ড দেখানো হচ্ছে।', en: 'Your year is not set yet — tell the office. Showing all years’ recordings for now.' },
    'student.recPickBook': { bn: 'কিতাব বেছে নিন', en: 'Choose a book' },
    'student.recNone': { bn: 'এখনো কোনো রেকর্ড দেওয়া হয়নি — অফিস রেকর্ড দিলে এখানে আসবে।', en: 'No recordings yet — recordings will appear here once the office adds them.' },
    'student.recWatch': { bn: '▶️ রেকর্ড দেখুন', en: '▶️ Watch Recording' },
    'student.rateBtn': { bn: '⭐ রেটিং দিন', en: '⭐ Rate This Class' },

    // ---------- class rating (student form) ----------
    'rating.howWas': { bn: 'ক্লাসটি কেমন লেগেছে?', en: 'How was the class?' },
    'rating.commentPh': { bn: 'আপনার মন্তব্য লিখুন (ঐচ্ছিক)', en: 'Write your comment (optional)' },
    'rating.submit': { bn: 'রেটিং জমা দিন', en: 'Submit Rating' },
    'rating.onePerClass': { bn: 'একটি ক্লাসে একবারই রেটিং দেওয়া যায় — জমা দেওয়ার পর আর বদলানো যাবে না।', en: 'You can rate a class only once — it cannot be changed after submitting.' },
    'rating.w1': { bn: 'খুব খারাপ', en: 'Very bad' },
    'rating.w2': { bn: 'খারাপ', en: 'Bad' },
    'rating.w3': { bn: 'মোটামুটি', en: 'Average' },
    'rating.w4': { bn: 'খুব ভালো', en: 'Very good' },
    'rating.w5': { bn: 'অসাধারণ', en: 'Excellent' },
    'rating.pickFirst': { bn: 'আগে একটি রেটিং দিন — তারকাগুলোতে চাপ দিন।', en: 'Please give a rating first — tap the stars.' },
    'rating.thanks': { bn: 'জাযাকাল্লাহু খাইরান!', en: 'Jazakallahu Khairan!' },
    'rating.saved': { bn: 'আপনার রেটিং জমা হয়েছে।', en: 'Your rating has been submitted.' },
    'student.pwTitle': { bn: '🔒 পাসওয়ার্ড বদলান', en: '🔒 Change Password' },
    'student.pwNote': { bn: 'বর্তমান পাসওয়ার্ড দিয়ে নতুন পাসওয়ার্ড বদলাতে পারবেন। নতুন পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।', en: 'You can change your password with your current password. The new password must be at least 6 characters.' },
    'student.pwCurrent': { bn: 'বর্তমান পাসওয়ার্ড', en: 'Current password' },
    'student.pwNew': { bn: 'নতুন পাসওয়ার্ড', en: 'New password' },
    'student.pwConfirm': { bn: 'নতুন পাসওয়ার্ড আবার লিখুন', en: 'Re-enter new password' },
    'student.pwBtn': { bn: 'পাসওয়ার্ড বদলান', en: 'Change Password' },
    'student.pwMismatch': { bn: 'নতুন পাসওয়ার্ড দুটো মেলেনি।', en: 'The new passwords do not match.' },
    'student.pwChanged': { bn: 'পাসওয়ার্ড বদলানো হয়েছে।', en: 'Password changed.' },
    'student.liveTitle': { bn: '🔴 লাইভ ক্লাস', en: '🔴 Live Class' },
    'student.liveJoinBtn': { bn: '🔴 লাইভ ক্লাসে যোগ দিন', en: '🔴 Join Live Class' },
    'student.liveNoLink': { bn: 'এই বর্ষের লাইভ ক্লাসের লিংক এখনো দেওয়া হয়নি — অফিসে যোগাযোগ করুন।', en: 'This year’s live class link has not been given yet — contact the office.' },
    'student.liveNoYear': { bn: 'আপনার বর্ষ এখনো ঠিক করা হয়নি — অফিসে যোগাযোগ করুন।', en: 'Your year is not set yet — contact the office.' },
    'student.liveTime': { bn: 'লাইভ ক্লাসের সময়: রাত ৯টা থেকে ১০টা। এই সময়ের মধ্যে ঢুকলে লাইভ ক্লাস পাবেন।', en: 'Live class time: 9 PM to 10 PM. Join within this time to attend the live class.' },

    // ---------- teacher page ----------
    'teacher.title': { bn: 'খাতা দেখুন', en: 'Mark Scripts' },
    'teacher.lede': { bn: 'আপনার বিষয়গুলোর জমা দেওয়া খাতাগুলো পরীক্ষা অনুযায়ী সাজানো আছে — পরীক্ষা বেছে নিলে ওই পরীক্ষার শিক্ষার্থীরা দেখাবে। টিক-মার্কের নম্বর আপনা-আপনি হয়ে গেছে — লিখিত উত্তরে নম্বর আর মতামত দিন।', en: 'Submitted scripts for your subjects are grouped by exam — pick an exam to see only its students. MCQ marks are already done — give marks and comments for written answers.' },
    'teacher.mySubjects': { bn: 'আমার বিষয়সমূহ', en: 'My Subjects' },
    'teacher.noSubjects': { bn: 'আপনার কোনো বিষয় ঠিক করা হয়নি — অফিসকে জানান।', en: 'No subjects set for you — tell the office.' },
    'teacher.routineTitle': { bn: 'পরীক্ষার রুটিন', en: 'Exam Routine' },
    'teacher.routineNote': { bn: 'আপনার বিষয়গুলোর পরীক্ষা কোন দিন — আজকের পরীক্ষা, আগামী পরীক্ষা। সিলেবাস সবসময় দেখা যায়; প্রশ্ন পরীক্ষার সময় হলেই আসে।', en: 'Which day your subjects’ exams are — today, upcoming. Syllabus is always visible; questions come at exam time.' },
    'teacher.sylTitle': { bn: 'পরীক্ষার সিলেবাস', en: 'Exam Syllabus' },
    'teacher.sylNote': { bn: 'আপনার বিষয়গুলোর পরীক্ষাগুলোর সিলেবাস এখানে দিন — অধ্যায় (থেকে–পর্যন্ত + নাম), পৃষ্ঠা (থেকে–পর্যন্ত) আর পড়ার মতামত (ঐচ্ছিক)। শিক্ষার্থীরা পরীক্ষার আগেই সিলেবাস দেখতে পাবে; প্রশ্ন অফিস প্রকাশ করলেই পাবে।', en: 'Give the syllabus for your subjects’ exams here — chapters (from–to + names), pages (from–to), and study advice (optional). Students see the syllabus before the exam; questions come when the office publishes them.' },
    'teacher.qTitle': { bn: 'প্রশ্ন তৈরি করুন', en: 'Create Questions' },
    'teacher.qBankTitle': { bn: 'আমার প্রশ্ন (ব্যাংক)', en: 'My Questions (Bank)' },

    // ---------- teacher class ratings (own classes only) ----------
    'teacher.rateTitle': { bn: '⭐ ক্লাস রেটিং', en: '⭐ Class Ratings' },
    'teacher.rateNote': { bn: 'আপনার ক্লাসগুলোতে শিক্ষার্থীরা যে রেটিং ও মন্তব্য দিয়েছে, শুধু তা-ই এখানে দেখবেন।', en: 'Only the ratings and comments students gave on your classes appear here.' },
    'teacher.rateNone': { bn: 'আপনার ক্লাসে এখনো কোনো রেটিং আসেনি — শিক্ষার্থীরা ক্লাসের পর রেটিং দিলে এখানে দেখাবে।', en: 'No ratings on your classes yet — they will appear here once students rate after class.' },
    'teacher.rateAvg': { bn: 'গড় রেটিং', en: 'Average rating' },
    'teacher.rateCount': { bn: 'মোট রেটিং', en: 'Total ratings' },
    'teacher.rateClasses': { bn: 'ক্লাস', en: 'Classes' },
    'teacher.ratePerClass': { bn: 'প্রতিটি ক্লাসের রেটিং', en: 'Ratings per class' },
    'teacher.rateRatings': { bn: 'টি রেটিং', en: 'ratings' },
    'teacher.rateComments': { bn: 'শিক্ষার্থীদের মন্তব্য', en: 'Student comments' },
    'teacher.rateNoComments': { bn: 'এখনো কোনো মন্তব্য নেই।', en: 'No comments yet.' },

    // ---------- teacher salary (own salary only) ----------
    'teacher.salTitle': { bn: '💰 আমার বেতন', en: '💰 My Salary' },
    'teacher.salNote': { bn: 'আলেম ক্লাসের বেতন ক্লাস অনুযায়ী, কোরআন ক্লাসের বেতন শিক্ষার্থী ও মাস অনুযায়ী — দুটোই এখানে দেখা যাবে। বকেয়া (Due) ও আগের Memo নিচে আছে।', en: 'Alim salary is per class; Quran salary is per student per month — both are shown here, with Due and past memos below.' },
    'teacher.salThisMonth': { bn: 'চলতি মাসের বকেয়া', en: 'This month’s unpaid' },
    'teacher.salClasses': { bn: 'ক্লাস', en: 'Classes' },
    'teacher.salTotal': { bn: 'মোট টাকা', en: 'Total amount' },
    'teacher.salRate': { bn: 'প্রতি ক্লাস', en: 'Per class' },
    'teacher.salUnpaid': { bn: 'বকেয়া', en: 'Unpaid' },
    'teacher.salPaid': { bn: 'পরিশোধিত ✓', en: 'Paid ✓' },
    'teacher.salUnpaidTotal': { bn: 'মোট বকেয়া (সব মাস)', en: 'Total unpaid (all months)' },
    'teacher.salNoUnpaid': { bn: 'কোনো বকেয়া নেই — সব ক্লাসের টাকা পরিশোধ করা হয়েছে।', en: 'Nothing unpaid — all your classes have been paid.' },
    'teacher.salFrom': { bn: 'থেকে (তারিখ)', en: 'From (date)' },
    'teacher.salTo': { bn: 'পর্যন্ত (তারিখ)', en: 'To (date)' },
    'teacher.salShow': { bn: 'দেখুন', en: 'Show' },
    'teacher.salPeriod': { bn: 'এই সময়ের হিসাব', en: 'This period' },
    'teacher.salNoClasses': { bn: 'এই সময়ে কোনো ক্লাস হয়নি।', en: 'No classes in this period.' },
    'teacher.salHistory': { bn: 'আগের পেমেন্ট', en: 'Past payments' },
    'teacher.salNoHistory': { bn: 'এখনো কোনো পেমেন্ট হয়নি।', en: 'No payments yet.' },
    'teacher.salMonth': { bn: 'মাস', en: 'Month' },
    'teacher.noScripts': { bn: 'এখন কোনো জমা দেওয়া খাতা নেই। শিক্ষার্থীরা পরীক্ষা জমা দিলে এখানে আসবে।', en: 'No submitted scripts yet. They will appear here once students submit.' },
    'teacher.examListTitle': { bn: 'পরীক্ষা বেছে নিন', en: 'Choose an exam' },
    'teacher.backToExams': { bn: '← সব পরীক্ষা', en: '← All exams' },
    'teacher.submittedWord': { bn: 'জমা', en: 'Submitted' },
    'teacher.studentsUnit': { bn: 'জন', en: 'students' },
    'teacher.locked': { bn: '🔒 লক', en: '🔒 Locked' },
    'teacher.noRoutine': { bn: 'আপনার বিষয়গুলোর কোনো পরীক্ষা এখনো তৈরি হয়নি — অফিস পরীক্ষা বানালে এখানে আসবে।', en: 'No exam for your subjects yet — it will appear here once the office creates one.' },
    'teacher.noBank': { bn: 'আপনার বিষয়গুলোর ব্যাংকে এখনো কোনো প্রশ্ন নেই — উপরে প্রথম প্রশ্ন লিখুন।', en: 'No questions in your subjects’ bank yet — write the first one above.' },
    'teacher.sylNone2': { bn: 'সিলেবাস এখনো দেওয়া হয়নি — নিচে সিলেবাস দিন।', en: 'Syllabus not given yet — give it below.' },
    'teacher.examRunning': { bn: 'পরীক্ষা চলছে — শিক্ষার্থীরা এখন পরীক্ষা দিচ্ছে।', en: 'Exam ongoing — students are taking it now.' },
    'teacher.sylFrom': { bn: 'অধ্যায় (থেকে)', en: 'Chapter (from)' },
    'teacher.sylTo': { bn: 'অধ্যায় (পর্যন্ত)', en: 'Chapter (to)' },
    'teacher.sylNames': { bn: 'অধ্যায়ের নাম (ঐচ্ছিক)', en: 'Chapter names (optional)' },
    'teacher.sylPagesFrom': { bn: 'পৃষ্ঠা (থেকে, ঐচ্ছিক)', en: 'Pages (from, optional)' },
    'teacher.sylPagesTo': { bn: 'পৃষ্ঠা (পর্যন্ত, ঐচ্ছিক)', en: 'Pages (to, optional)' },
    'teacher.sylAdvice': { bn: 'শিক্ষকের মতামত — কীভাবে পড়তে হবে (ঐচ্ছিক)', en: "Teacher's advice — how to study (optional)" },
    'teacher.sylSubmit': { bn: 'সিলেবাস জমা দিন', en: 'Submit Syllabus' },
    'teacher.sylClear': { bn: 'সিলেবাস মুছুন', en: 'Clear Syllabus' },
    'teacher.sylSaved': { bn: 'সিলেবাস জমা হয়েছে — শিক্ষার্থীরা এখন দেখতে পাবে।', en: 'Syllabus submitted — students can now see it.' },
    'teacher.sylCleared': { bn: 'সিলেবাস মোছা হয়েছে।', en: 'Syllabus cleared.' },
    'teacher.sylConfirmClear': { bn: 'এই পরীক্ষার সিলেবাস মুছবেন তো?', en: "Clear this exam's syllabus?" },
    'teacher.qType': { bn: 'ধরণ', en: 'Type' },
    'teacher.qMcq': { bn: 'টিক-মার্ক', en: 'MCQ' },
    'teacher.qTyped': { bn: 'টাইপ', en: 'Typed' },
    'teacher.qKhata': { bn: 'খাতা (ছবি)', en: 'Khata (photo)' },
    'teacher.qLabel': { bn: 'প্রশ্ন', en: 'Question' },
    'teacher.qPh': { bn: 'প্রশ্ন লিখুন…', en: 'Write the question…' },
    'teacher.qOptA': { bn: 'অপশন ক', en: 'Option A' },
    'teacher.qOptB': { bn: 'অপশন খ', en: 'Option B' },
    'teacher.qOptC': { bn: 'অপশন গ', en: 'Option C' },
    'teacher.qOptD': { bn: 'অপশন ঘ', en: 'Option D' },
    'teacher.qCorrect': { bn: 'সঠিক উত্তর', en: 'Correct answer' },
    'teacher.qAdd': { bn: 'প্রশ্ন ব্যাংকে যোগ করুন', en: 'Add to Question Bank' },
    'teacher.qAdded': { bn: 'প্রশ্ন ব্যাংকে যোগ হয়েছে।', en: 'Question added to the bank.' },
    'teacher.published': { bn: 'প্রকাশিত', en: 'Published' },
    'teacher.unpublished': { bn: 'অপ্রকাশিত', en: 'Not published' },
    'teacher.markingDone': { bn: 'শেষ ✓', en: 'Done ✓' },
    'teacher.markingLeft': { bn: 'বাকি', en: 'Remaining' },
    'teacher.viewScript': { bn: 'খাতা দেখুন', en: 'View Script' },
    'teacher.studentCol': { bn: 'শিক্ষার্থী', en: 'Student' },
    'teacher.examCol': { bn: 'পরীক্ষা', en: 'Exam' },
    'teacher.submittedCol': { bn: 'জমা', en: 'Submitted' },
    'teacher.markedCol': { bn: 'খাতা দেখা', en: 'Marked' },
    'teacher.totalCol': { bn: 'মোট', en: 'Total' },
    'teacher.qSubjectNone': { bn: 'ঠিক করা হয়নি — অফিসকে জানান', en: 'Not set — tell the office' },
    'teacher.qSubject': { bn: 'বিষয়', en: 'Subject' },
    // ---------- full question paper (teacher -> office draft -> publish) ----------
    'teacher.paperTitle': { bn: 'পুরো প্রশ্নপত্র তৈরি করুন', en: 'Create a Full Question Paper' },
    'teacher.paperNote': { bn: 'পরীক্ষা, বর্ষ আর বিষয় বাছুন — ওই পরীক্ষার পুরো ফর্ম একসাথে খুলবে। প্রশ্নের সংখ্যা আর নম্বর ডিফল্টই থাকবে, বদলানো যাবে না। জমা দিলে প্রশ্নপত্র অফিসে যাবে — অফিস সময় ঠিক করে প্রকাশ করলে তবেই শিক্ষার্থীরা দেখবে।', en: 'Pick the exam, year and subject — the full form for that exam opens below. Question counts and marks stay as default and cannot be changed. On submit the paper goes to the office — students see it only once the office sets the time and publishes it.' },
    'teacher.paperExam': { bn: 'পরীক্ষা', en: 'Exam' },
    'teacher.paperYear': { bn: 'বর্ষ', en: 'Year' },
    'teacher.paperMonthly': { bn: 'মাসিক পরীক্ষা', en: 'Monthly exam' },
    'teacher.paperTerm1': { bn: 'প্রথম সাময়িক পরীক্ষা', en: 'First term exam' },
    'teacher.paperTerm2': { bn: 'দ্বিতীয় সাময়িক পরীক্ষা', en: 'Second term exam' },
    'teacher.paperAnnual': { bn: 'বার্ষিক পরীক্ষা', en: 'Annual exam' },
    'teacher.paperPickAll': { bn: 'পরীক্ষা, বর্ষ আর বিষয় — তিনটাই বাছুন, তারপর ফর্ম খুলবে।', en: 'Pick the exam, year and subject — then the form will open.' },
    'teacher.paperSend': { bn: 'অফিসে পাঠান', en: 'Send to Office' },
    'teacher.paperSent': { bn: 'অফিসে পাঠানো হয়েছে — অফিস সময় ঠিক করে প্রকাশ করলে শিক্ষার্থীরা দেখবে।', en: 'Sent to the office — students will see it once the office sets the time and publishes it.' },
    'teacher.paperMyTitle': { bn: 'আমার পাঠানো প্রশ্নপত্র', en: 'My Submitted Papers' },
    'teacher.paperDraft': { bn: 'খসড়া', en: 'Draft' },
    'teacher.paperNoPapers': { bn: 'এখনো কোনো প্রশ্নপত্র পাঠাননি।', en: 'No papers submitted yet.' },
    'teacher.paperCountSuffix': { bn: 'টি', en: '' },
    'teacher.paperMarksWord': { bn: 'নম্বর', en: 'marks' },
    'teacher.paperAnswer': { bn: 'উত্তর দিতে হবে', en: 'Answer' },
    'teacher.paperQuestionsWord': { bn: 'প্রশ্ন', en: 'Questions' },
    'teacher.qBankSingleTitle': { bn: 'একটা করে প্রশ্ন ব্যাংকে যোগ করুন', en: 'Add One Question to the Bank' },
    'teacher.liveTitle': { bn: '🔴 লাইভ ক্লাস', en: '🔴 Live Class' },
    'teacher.liveNote': { bn: 'আপনি যে বর্ষগুলোতে ক্লাস করেন, সেই বর্ষগুলোর লাইভ ক্লাসের লিংক এখানে পাবেন।', en: 'Here are the live class links for the years you teach.' },
    'teacher.liveJoinBtn': { bn: 'লাইভ ক্লাসে যোগ দিন', en: 'Join Live Class' },
    'teacher.liveNoLink': { bn: 'আপনার কোনো বর্ষের ক্লাস লিংক সেট করা হয়নি — অফিসে যোগাযোগ করুন।', en: 'No class link has been set for any of your years — contact the office.' },

    // ---------- admin page ----------
    'admin.title': { bn: 'অ্যাডমিন — পরীক্ষা পরিচালনা', en: 'Admin — Exam Management' },
    'admin.lede': { bn: 'পরীক্ষা তৈরি, Excel দিয়ে প্রশ্ন বসানো, ছাত্র-শিক্ষকের অ্যাকাউন্ট, ফলাফল প্রকাশ — সব এখানে।', en: 'Create exams, add questions via Excel, student–teacher accounts, publish results — all here.' },
    // left menu + সারসংক্ষেপ (admin-menu.js)
    'admin.menuBrand': { bn: 'তলাবা ক্যাম্পাস', en: 'Talaba Campus' },
    'admin.menuPanel': { bn: 'অ্যাডমিন প্যানেল', en: 'Admin Panel' },
    'admin.menuFind': { bn: 'মেনু খুঁজুন…', en: 'Search menu…' },
    'admin.menuNone': { bn: 'এই নামে কোনো মেনু নেই।', en: 'No menu with this name.' },
    'admin.menuHome': { bn: 'সারসংক্ষেপ', en: 'Summary' },
    'admin.menuSupport': { bn: 'সাপোর্ট চ্যাট', en: 'Support Chat' },
    'admin.menuPeople': { bn: 'ব্যবহারকারী ও ভর্তি', en: 'Users & Admission' },
    'admin.menuExams': { bn: 'পরীক্ষা ও ফলাফল', en: 'Exams & Results' },
    'admin.menuClass': { bn: 'ক্লাস', en: 'Classes' },
    'admin.menuLive': { bn: 'লাইভ ক্লাস লিংক', en: 'Live Class Link' },
    'admin.menuRatings': { bn: 'ক্লাস রেটিং', en: 'Class Ratings' },
    'admin.menuBooks': { bn: 'বই', en: 'Books' },
    'admin.menuOrders': { bn: 'বই অর্ডার', en: 'Book Orders' },
    'admin.menuSalary': { bn: 'শিক্ষকের বেতন', en: 'Teacher Salary' },
    'admin.menuQuran': { bn: 'কোরআন ক্লাসের শিক্ষক', en: 'Quran Class Teachers' },
    'admin.menuAlim': { bn: 'আলেম ক্লাসের শিক্ষক', en: 'Alim Class Teachers' },
    'admin.menuSettings': { bn: 'সেটিংস', en: 'Settings' },
    'admin.menuPassword': { bn: 'পাসওয়ার্ড', en: 'Password' },
    'admin.sumTeachers': { bn: 'Active শিক্ষক', en: 'Active teachers' },
    'admin.sumTeachersAll': { bn: 'মোট শিক্ষক', en: 'All teachers:' },
    'admin.sumTotal': { bn: 'মোট বেতন', en: 'Total salary' },
    'admin.sumTotalNote': { bn: 'শুরু থেকে আজ পর্যন্ত', en: 'From the start until today' },
    'admin.sumPaid': { bn: 'দেওয়া হয়েছে', en: 'Paid out' },
    'admin.sumDue': { bn: 'বাকি আছে', en: 'Still to pay' },
    'admin.sumLeft': { bn: 'বাকি', en: 'Left' },
    'admin.sumMore': { bn: 'বিস্তারিত', en: 'Details' },
    'admin.sumList': { bn: 'সবার তালিকা', en: 'Full list' },
    'admin.sumUsersTitle': { bn: 'তলাবা ক্যাম্পাসের ব্যবহারকারী', en: 'Talaba Campus users' },
    'admin.sumUsers': { bn: 'মোট ব্যবহারকারী', en: 'All users' },
    'admin.sumUsersNote': { bn: 'শিক্ষার্থী ও শিক্ষক', en: 'Students and teachers' },
    'admin.sumStudents': { bn: 'মোট শিক্ষার্থী', en: 'Students' },
    'admin.sumTeacherUsers': { bn: 'মোট শিক্ষক', en: 'Teachers' },
    'admin.sumOnline': { bn: 'এখন login করা আছে', en: 'Logged in now' },
    'admin.sumStudent': { bn: 'শিক্ষার্থী', en: 'Students' },
    'admin.sumTeacher': { bn: 'শিক্ষক', en: 'Teachers' },
    'admin.sumOnlineNote': { bn: 'login করা আছে মানে: গত ৭ দিনের মধ্যে login করেছেন এবং logout করেননি।', en: 'Logged in means: logged in within the last 7 days and has not logged out.' },
    'admin.sumFail': { bn: 'হিসাব আনা যায়নি।', en: 'Could not load the figures.' },
    'admin.sumRetry': { bn: 'আবার চেষ্টা করুন', en: 'Try again' },
    'admin.tabExams': { bn: 'পরীক্ষা', en: 'Exams' },
    'admin.tabBank': { bn: 'প্রশ্ন ব্যাংক', en: 'Question Bank' },
    'admin.tabUsers': { bn: 'ব্যবহারকারী', en: 'Users' },
    'admin.tabImport': { bn: 'শিক্ষার্থী আমদানি', en: 'Student Import' },
    'admin.tabResults': { bn: 'ফলাফল', en: 'Results' },
    'admin.tabSheet': { bn: 'শ্রেণির ফলাফল', en: 'Class Results' },
    'admin.tabBooks': { bn: 'বই ডাউনলোড', en: 'Book Downloads' },
    'admin.tabRecordings': { bn: 'ক্লাস রেকর্ড', en: 'Class Recordings' },
    'admin.tabRatings': { bn: '⭐ ক্লাস রেটিং', en: '⭐ Class Ratings' },
    'admin.tabOrders': { bn: '🛒 বই অর্ডার', en: '🛒 Book Orders' },
    'admin.tabLive': { bn: '🔴 লাইভ ক্লাস লিংক', en: '🔴 Live Class Link' },
    'admin.liveTitle': { bn: 'লাইভ ক্লাসের লিংক (Google Meet)', en: 'Live Class Links (Google Meet)' },
    'admin.liveNote': { bn: 'প্রত্যেক বর্ষের Google Meet-এর লিংক এখানে দিন। ওই বর্ষের শিক্ষার্থীরা তাদের প্যানেলে “লাইভ ক্লাসে যোগ দিন” বোতাম পাবে, আর যে শিক্ষক ওই বর্ষে ক্লাস করেন তিনি তাঁর প্যানেলে লিংকটা পাবেন। লিংক বদলাতে চাইলে নতুন লিংক দিয়ে সেভ করুন; মুছতে চাইলে “মুছুন” চাপুন।', en: 'Give each year’s Google Meet link here. That year’s students get a “Join Live Class” button in their panel, and a teacher who teaches that year sees the link in their panel. To change a link, save a new one; to remove it, press “Clear”.' },
    'admin.liveLinkLabel': { bn: 'Google Meet লিংক', en: 'Google Meet link' },
    'admin.liveLinkPh': { bn: 'যেমন: https://meet.google.com/abc-defg-hij', en: 'e.g. https://meet.google.com/abc-defg-hij' },
    'admin.liveSave': { bn: 'সেভ করুন', en: 'Save' },
    'admin.liveSaved': { bn: 'লিংক সেভ হয়েছে।', en: 'Link saved.' },
    'admin.liveCleared': { bn: 'লিংক মোছা হয়েছে।', en: 'Link cleared.' },
    'admin.liveNotSet': { bn: 'সেট করা হয়নি', en: 'Not set' },
    'admin.liveClear': { bn: 'মুছুন', en: 'Clear' },
    'admin.teachYearsLabel': { bn: 'পড়ানোর বর্ষ', en: 'Teaching years' },
    'admin.teachYearsSaved': { bn: 'পড়ানোর বর্ষ সেভ হয়েছে।', en: 'Teaching years saved.' },
    'admin.teacherSubjects': { bn: 'বিষয়সমূহ', en: 'Subjects' },
    'admin.subjectsSaved': { bn: 'বিষয় সেভ হয়েছে।', en: 'Subjects saved.' },
    'admin.emailLabel': { bn: 'ইমেইল', en: 'Email' },
    'admin.emailInvalid': { bn: 'সঠিক ইমেইল দিন (যেমন: name@example.com)।', en: 'Enter a valid email (e.g. name@example.com).' },
    'admin.emailSaved': { bn: 'ইমেইল সেভ হয়েছে।', en: 'Email saved.' },
    // ---------- teacher drafts (full question papers awaiting publish) ----------
    'admin.draftTitle': { bn: 'খসড়া পরীক্ষা — হুজুরদের পাঠানো প্রশ্নপত্র', en: 'Draft Exams — Papers Sent by Teachers' },
    'admin.draftNote': { bn: 'হুজুররা পুরো প্রশ্নপত্র লিখে এখানে পাঠান। প্রতিটা খসড়া দেখে সময় ঠিক করে প্রকাশ করুন — প্রকাশের আগে শিক্ষার্থীরা কিছু দেখবে না।', en: 'Teachers write full question papers and send them here. Review each draft, set the time, and publish — students see nothing before publishing.' },
    'admin.draftBadge': { bn: 'খসড়া', en: 'Draft' },
    'admin.draftTimeNotSet': { bn: 'সময় ঠিক হয়নি', en: 'Time not set' },
    'admin.draftReview': { bn: 'পর্যালোচনা ও প্রকাশ করুন', en: 'Review & Publish' },
    'admin.draftReviewNote': { bn: 'প্রশ্নগুলো শুধু দেখা যাবে — বদলানো যাবে না। নাম, বর্ষ, তারিখ-সময় আর নম্বর বদলে “প্রকাশ করুন” চাপুন; প্রকাশ করলেই শিক্ষার্থীরা পরীক্ষা দেখবে।', en: 'Questions are read-only here. Change the name, year, date–time and marks, then press “Publish” — students see the exam only after publishing.' },
    'admin.draftMarksNote': { bn: 'অফিস চাইলে নম্বর বদলাতে পারে।', en: 'The office can change marks if needed.' },
    'admin.draftPublish': { bn: 'প্রকাশ করুন', en: 'Publish' },
    'admin.draftPublished': { bn: 'পরীক্ষা প্রকাশ হয়েছে — শিক্ষার্থীরা এখন দেখবে।', en: 'Exam published — students can now see it.' },
    'admin.draftDelete': { bn: 'খসড়া মুছুন', en: 'Delete Draft' },
    'admin.draftDeleteConfirm': { bn: 'এই খসড়া আর তার সব প্রশ্ন মুছে যাবে — নিশ্চিত তো?', en: 'This draft and all its questions will be deleted — are you sure?' },
    'admin.draftDeleted': { bn: 'খসড়া মোছা হয়েছে।', en: 'Draft deleted.' },
    'admin.draftBadTime': { bn: 'পরীক্ষার শুরু ও শেষ সময় ঠিক করে দিন — শেষ সময় শুরুর পরে হতে হবে।', en: 'Set the exam start and end times — the end must be after the start.' },
    'admin.draftBadDuration': { bn: 'পরীক্ষার সময় (মিনিট) ঠিক করে দিন।', en: 'Set the exam duration (minutes).' },
    'admin.subjectAdd': { bn: 'যোগ করুন', en: 'Add' },
    'admin.subjectAddPh': { bn: 'নতুন বিষয় লিখুন…', en: 'Write a new subject…' },
    'admin.noExamSubjects': { bn: 'এখনো কোনো পরীক্ষা তৈরি হয়নি — নিচে নতুন বিষয় লিখে যোগ করুন।', en: 'No exam created yet — add a new subject below.' },
    'admin.importSingleTitle': { bn: 'একজন শিক্ষার্থী হাতে তৈরি করুন', en: 'Create One Student Manually' },
    'admin.importSingleNote': { bn: 'মাঝ-বছরে একজন শিক্ষার্থী ভর্তি হলে এখান থেকে সরাসরি তৈরি করুন — Excel ফাইলের দরকার নেই।', en: 'When one student enrols mid-year, create them directly here — no Excel file needed.' },
    'admin.importId': { bn: 'Edufy আইডি', en: 'Edufy ID' },
    'admin.importIdPh': { bn: 'যেমন: S101', en: 'e.g. S101' },
    'admin.importName': { bn: 'নাম', en: 'Name' },
    'admin.importYear': { bn: 'বর্ষ', en: 'Year' },
    'admin.importPw': { bn: 'পাসওয়ার্ড', en: 'Password' },
    'admin.importPwNote': { bn: 'পাসওয়ার্ড আইডির মতোই থাকবে — বদলাতে চাইলে এখানে লিখুন।', en: 'The password stays the same as the ID — type a different one here to change it.' },
    'admin.importCreateBtn': { bn: 'শিক্ষার্থী তৈরি করুন', en: 'Create Student' },
    'admin.importCreated': { bn: 'শিক্ষার্থী তৈরি হয়েছে।', en: 'Student created.' },
    'admin.importCreatedNote': { bn: 'প্রথম লগইনের পর শিক্ষার্থীকে পাসওয়ার্ড বদলাতে বলুন।', en: 'Ask the student to change the password after first login.' },
    'admin.importInitialPw': { bn: 'শুরুর পাসওয়ার্ড', en: 'Initial password' },
    'admin.importDup': { bn: 'এই ID আগেই আছে — নতুন করে তৈরি করা হয়নি।', en: 'This ID already exists — not created again.' },
    'admin.importNeedId': { bn: 'Edufy আইডি লিখুন।', en: 'Enter the Edufy ID.' },
    'admin.importNeedName': { bn: 'শিক্ষার্থীর নাম লিখুন।', en: 'Enter the student’s name.' },
    'admin.newExam': { bn: 'নতুন পরীক্ষা তৈরি করুন', en: 'Create a New Exam' },
    'admin.examName': { bn: 'পরীক্ষার নাম', en: 'Exam name' },
    'admin.examType': { bn: 'পরীক্ষার ধরণ', en: 'Exam type' },
    'admin.examSubject': { bn: 'বিষয় (বই)', en: 'Subject (book)' },
    'admin.start': { bn: 'শুরু (তারিখ ও সময়)', en: 'Start (date & time)' },
    'admin.end': { bn: 'শেষ (তারিখ ও সময়)', en: 'End (date & time)' },
    'admin.duration': { bn: 'সময় (মিনিট)', en: 'Duration (minutes)' },
    'admin.reqLabel': { bn: 'উত্তর দিতে হবে — টিক / টাইপ / খাতা', en: 'Answers required — MCQ / Typed / Khata' },
    'admin.marksLabel': { bn: 'প্রতি প্রশ্নের নম্বর — টিক / টাইপ / খাতা', en: 'Marks per question — MCQ / Typed / Khata' },
    'admin.createExam': { bn: 'পরীক্ষা তৈরি করুন', en: 'Create Exam' },
    'admin.purgePhotos': { bn: 'খাতার ছবি — পুরোনো ছবি মোছা', en: 'Khata photos — delete old photos' },
    'admin.purgeData': { bn: 'পরীক্ষার তথ্য — ১ বছরের পুরোনো তথ্য মোছা', en: 'Exam data — delete data older than 1 year' },
    'admin.purgePhotosBtn': { bn: 'পুরোনো খাতার ছবি মুছুন (১ মাসের বেশি পুরোনো)', en: 'Delete old khata photos (older than 1 month)' },
    'admin.purgeDataBtn': { bn: '১ বছরের পুরোনো পরীক্ষার তথ্য মুছুন', en: 'Delete exam data older than 1 year' },
    'admin.booksTitle': { bn: 'নতুন বই যোগ করুন', en: 'Add a New Book' },
    'admin.booksImportTitle': { bn: 'Excel দিয়ে অনেক বই একসাথে বসান', en: 'Add many books at once via Excel' },
    'admin.bookAdd': { bn: 'বই যোগ করুন', en: 'Add Book' },
    'admin.bookEdit': { bn: 'বই বদলান', en: 'Save Changes' },
    'admin.bookAdded': { bn: 'বই যোগ হয়েছে।', en: 'Book added.' },
    'admin.bookEdited': { bn: 'বই বদলানো হয়েছে।', en: 'Book updated.' },
    'admin.bookDeleted': { bn: 'বই মোছা হয়েছে।', en: 'Book deleted.' },
    'admin.recTitle': { bn: 'নতুন রেকর্ড যোগ করুন', en: 'Add a New Recording' },
    'admin.recImportTitle': { bn: 'Excel দিয়ে অনেক রেকর্ড একসাথে বসান', en: 'Add many recordings at once via Excel' },
    'admin.recBook': { bn: 'কিতাব', en: 'Book' },
    'admin.recDate': { bn: 'ক্লাসের তারিখ', en: 'Class date' },
    'admin.recLink': { bn: 'YouTube লিংক', en: 'YouTube link' },
    'admin.recTeacher': { bn: 'শিক্ষক (ঐচ্ছিক)', en: 'Teacher (optional)' },
    'admin.recNoTeacher': { bn: 'শিক্ষক ঠিক করা হয়নি', en: 'No teacher set' },
    'admin.recTeacherHint': { bn: 'ক্লাসটি যে শিক্ষক পড়িয়েছেন, তাঁকে বসান — তাঁর ক্লাসের রেটিং শুধু তিনিই দেখতে পাবেন।', en: 'Set the teacher who taught this class — only they will see this class’s ratings.' },

    // ---------- admin class ratings (all ratings) ----------
    'admin.rateTitle': { bn: '⭐ ক্লাস রেটিং', en: '⭐ Class Ratings' },
    'admin.rateNone': { bn: 'এখনো কোনো রেটিং আসেনি — শিক্ষার্থীরা ক্লাসের পর রেটিং দিলে এখানে দেখাবে।', en: 'No ratings yet — they will appear here once students rate after class.' },
    'admin.rateTotal': { bn: 'মোট রেটিং', en: 'Total ratings' },
    'admin.rateAvg': { bn: 'সামগ্রিক গড়', en: 'Overall average' },
    'admin.rateBest': { bn: 'সেরা রেটিং', en: 'Best rated' },
    'admin.ratePerTeacher': { bn: 'প্রতি শিক্ষকের রেটিং', en: 'Ratings per teacher' },
    'admin.rateTeacherCol': { bn: 'শিক্ষক', en: 'Teacher' },
    'admin.rateClassesCol': { bn: 'ক্লাস', en: 'Classes' },
    'admin.rateAvgCol': { bn: 'গড়', en: 'Average' },
    'admin.rateCountCol': { bn: 'রেটিং', en: 'Ratings' },
    'admin.rateRecent': { bn: 'সাম্প্রতিক মন্তব্য', en: 'Recent comments' },

    // ---------- teacher salary (admin tab) ----------
    'admin.tabSalary': { bn: '💰 শিক্ষকের বেতন পরিচালনা', en: '💰 Teacher Salary Management' },
    'admin.salTitle': { bn: '💰 শিক্ষকের বেতন পরিচালনা', en: '💰 Teacher Salary Management' },
    'salary.quranTeacher': { bn: 'কোরআন ক্লাসের শিক্ষক', en: 'Quran Class Teacher' },
    'salary.alimTeacher': { bn: 'আলেম ক্লাসের শিক্ষক', en: 'Alim Class Teacher' },
    'salary.totalPaid': { bn: 'মোট পরিশোধিত', en: 'Total Paid' },
    'salary.totalDue': { bn: 'মোট বকেয়া (Due)', en: 'Total Due' },
    'salary.quranDue': { bn: 'কোরআন ক্লাস Due', en: 'Quran Class Due' },
    'salary.alimDue': { bn: 'আলেম ক্লাস Due', en: 'Alim Class Due' },
    'salary.addStudent': { bn: 'শিক্ষার্থী যোগ করুন', en: 'Add Student' },
    'salary.startDate': { bn: 'ক্লাস শুরুর তারিখ', en: 'Class Start Date' },
    'salary.monthlyPay': { bn: 'মাসিক বেতন', en: 'Monthly Salary' },
    'salary.routineSave': { bn: 'রুটিন সেভ করুন', en: 'Save Routine' },
    'salary.bookDownload': { bn: 'বই ডাউনলোড', en: 'Book Download' },
    'salary.myRoutine': { bn: 'আমার ক্লাসের রুটিন', en: 'My Class Routine' },
    'salary.memoDownload': { bn: 'Memo Download / Print', en: 'Memo Download / Print' },
    'salary.thisMonth': { bn: 'এই মাসে পাবেন', en: 'This Month Payable' },
    'salary.due': { bn: 'বকেয়া (Due)', en: 'Due' },
    'salary.quranClass': { bn: 'কোরআন ক্লাস', en: 'Quran Class' },
    'admin.salNote': { bn: 'শিক্ষকের বেতন ক্লাসের সংখ্যা দিয়ে হিসাব হয় — প্রতি ক্লাসে তাঁর নির্ধারিত হার। তারিখ বেছে ক্লাস দেখুন, মোট টাকা দেখুন, আর Paid করলে সেই সময়ের ক্লাসগুলো পরিশোধিত হয়ে যাবে।', en: 'A teacher’s pay is counted from their classes — their set rate per class. Pick dates to see the classes and the total; marking Paid settles the classes in that period.' },
    'admin.salTeacher': { bn: 'শিক্ষক', en: 'Teacher' },
    'admin.salPickTeacher': { bn: 'শিক্ষক বেছে নিন…', en: 'Choose a teacher…' },
    'admin.salFrom': { bn: 'থেকে (তারিখ)', en: 'From (date)' },
    'admin.salTo': { bn: 'পর্যন্ত (তারিখ)', en: 'To (date)' },
    'admin.salRate': { bn: 'প্রতি ক্লাস বেতন (টাকা)', en: 'Pay per class (BDT)' },
    'admin.salRateHint': { bn: 'এই পেমেন্টের হার — শিক্ষকের স্থায়ী হার বদলাতে ব্যবহারকারী ট্যাবে যান।', en: 'Rate for this payment — change the teacher’s set rate in the Users tab.' },
    'admin.salShow': { bn: 'দেখুন', en: 'Show' },
    'admin.salClasses': { bn: 'এই সময়ের ক্লাস', en: 'Classes in this period' },
    'admin.salClassCount': { bn: 'মোট ক্লাস', en: 'Total classes' },
    'admin.salTotal': { bn: 'মোট টাকা', en: 'Total amount' },
    'admin.salUnpaid': { bn: 'বকেয়া', en: 'Unpaid' },
    'admin.salPaid': { bn: 'পরিশোধিত', en: 'Paid' },
    'admin.salPayBtn': { bn: '✅ Paid করুন — টাকা দেওয়া হয়েছে', en: '✅ Mark as Paid' },
    'admin.salPayConfirm': { bn: 'এই শিক্ষকের এই সময়ের ক্লাসের টাকা দেওয়া হয়েছে — নিশ্চিত?', en: 'Confirm this teacher’s classes for this period have been paid?' },
    'admin.salPaidOk': { bn: 'পরিশোধ করা হয়েছে।', en: 'Marked as paid.' },
    'admin.salEmailSent': { bn: 'পেমেন্ট হয়েছে — ইমেইল পাঠানো হয়েছে।', en: 'Payment recorded — email sent.' },
    'admin.salEmailFailed': { bn: 'পেমেন্ট হয়েছে — ইমেইল পাঠানো যায়নি, পরে আবার চেষ্টা করুন।', en: 'Payment recorded — the email could not be sent.' },
    'admin.salEmailMissing': { bn: 'পেমেন্ট হয়েছে — শিক্ষকের ইমেইল দেওয়া হয়নি, ইমেইল পাঠানো হয়নি।', en: 'Payment recorded — no email set for this teacher, so no email was sent.' },
    'admin.salUnpaidSummary': { bn: 'বকেয়া হিসাব (সব মাস)', en: 'Unpaid summary (all months)' },
    'admin.salNoUnpaid': { bn: 'এই শিক্ষকের কোনো বকেয়া ক্লাস নেই।', en: 'This teacher has no unpaid classes.' },
    'admin.salNoClasses': { bn: 'এই সময়ে এই শিক্ষকের কোনো ক্লাস নেই।', en: 'This teacher has no classes in this period.' },
    'admin.salHistory': { bn: 'আগের পেমেন্ট', en: 'Payment history' },
    'admin.salNoHistory': { bn: 'এখনো কোনো পেমেন্ট হয়নি।', en: 'No payments yet.' },
    'admin.salPeriodCol': { bn: 'সময়', en: 'Period' },
    'admin.salRateCol': { bn: 'হার', en: 'Rate' },
    'admin.salTotalCol': { bn: 'মোট', en: 'Total' },
    'admin.salPaidAtCol': { bn: 'পরিশোধের তারিখ', en: 'Paid on' },
    'admin.salMonth': { bn: 'মাস', en: 'Month' },
    'admin.salDateCol': { bn: 'তারিখ', en: 'Date' },
    'admin.salBookCol': { bn: 'বই', en: 'Book' },
    'admin.salRateSaved': { bn: 'হার সেভ হয়েছে।', en: 'Rate saved.' },
    'admin.rateLabel': { bn: 'প্রতি ক্লাস বেতন (টাকা)', en: 'Pay per class (BDT)' },
    'admin.rateCol': { bn: 'বেতন/ক্লাস', en: 'Pay/class' },
    'admin.rateInvalid': { bn: 'প্রতি ক্লাসের বেতন সঠিক টাকার অংকে দিন।', en: 'Enter the per-class pay as a whole number of taka.' },
    'admin.recAdd': { bn: 'রেকর্ড যোগ করুন', en: 'Add Recording' },
    'admin.recEdit': { bn: 'রেকর্ড বদলান', en: 'Save Changes' },
    'admin.recAdded': { bn: 'রেকর্ড যোগ হয়েছে।', en: 'Recording added.' },
    'admin.recEdited': { bn: 'রেকর্ড বদলানো হয়েছে।', en: 'Recording updated.' },
    'admin.recDeleted': { bn: 'রেকর্ড মোছা হয়েছে।', en: 'Recording deleted.' },
    'admin.cancel': { bn: 'বাতিল', en: 'Cancel' },
    'admin.upload': { bn: 'আপলোড করুন', en: 'Upload' },
    'admin.importDone': { bn: 'আমদানি শেষ', en: 'Import finished' },
    'admin.noErrors': { bn: 'কোনো ভুল নেই।', en: 'No errors.' },
    'admin.noBooks': { bn: 'এখনো কোনো বই দেওয়া হয়নি।', en: 'No books yet.' },
    'admin.noRecs': { bn: 'এখনো কোনো রেকর্ড দেওয়া হয়নি।', en: 'No recordings yet.' },
    'admin.chooseFile': { bn: 'প্রথমে Excel ফাইল বেছে নিন।', en: 'Choose an Excel file first.' },
    'admin.uploading': { bn: 'আপলোড হচ্ছে…', en: 'Uploading…' },
    'admin.delete': { bn: 'মুছুন', en: 'Delete' },
    'admin.deleteConfirm': { bn: 'নিশ্চিত মুছুন?', en: 'Delete for sure?' },
    'admin.clearPwConfirm': { bn: 'নিশ্চিত পাসওয়ার্ড মুছুন?', en: 'Clear password for sure?' },
    'admin.edit': { bn: 'বদলান', en: 'Edit' },
    'admin.view': { bn: 'বিস্তারিত', en: 'Details' },
    'admin.close': { bn: 'বন্ধ করুন', en: 'Close' },
    'admin.importTitle': { bn: 'শিক্ষার্থী আমদানি (Excel)', en: 'Student Import (Excel)' },
    'admin.resultsTitle': { bn: 'ফলাফল দেখুন', en: 'View Results' },
    'admin.sheetTitle': { bn: 'শ্রেণির ফলাফল — একসাথে সব বিষয়', en: 'Class Results — all subjects together' },
    'admin.usersTitle': { bn: 'নতুন ব্যবহারকারী বানান', en: 'Create a New User' },
    'admin.bankTitle': { bn: 'প্রশ্ন ব্যাংক', en: 'Question Bank' },

    // ---------- take page ----------
    'take.loading': { bn: 'পরীক্ষা লোড হচ্ছে…', en: 'Loading exam…' },
    'take.backBtn': { bn: 'আমার পরীক্ষায় ফিরুন', en: 'Back to My Exams' },
    'take.mcqSection': { bn: 'টিক-মার্ক — সঠিক উত্তরে টিক দিন', en: 'MCQ — tick the correct answer' },
    'take.typedSection': { bn: 'টাইপ করে উত্তর লিখুন', en: 'Type your answers' },
    'take.khataSection': { bn: 'খাতায় লিখে ছবি জমা দিন', en: 'Write in your khata and submit a photo' },
    'take.timeLeft': { bn: 'বাকি সময়', en: 'Time left' },
    'take.typeHint': { bn: 'উত্তর লিখলেই আপনা-আপনি জমা হবে।', en: 'Your answer saves automatically as you type.' },
    'take.khataNote': { bn: 'খাতায় উত্তর লিখে পরিষ্কার ছবি তুলে জমা দিন। একটাই ছবি দেওয়া যাবে — নতুন ছবি দিলে আগেরটা বদলে যাবে।', en: 'Write the answer in your khata and submit a clear photo. Only one photo — a new photo replaces the old one.' },
    'take.camBtn': { bn: '📷 ক্যামেরা দিয়ে তুলুন', en: '📷 Take with Camera' },
    'take.galleryBtn': { bn: '🖼️ গ্যালারি থেকে নিন', en: '🖼️ Choose from Gallery' },
    'take.photoDone': { bn: 'ছবি জমা হয়েছে ✓', en: 'Photo submitted ✓' },
    'take.photoRetry': { bn: 'আবার চেষ্টা করুন', en: 'Try again' },
    'take.photoRetake': { bn: 'আবার তুলুন', en: 'Retake' },
    'take.submitBtn': { bn: 'পরীক্ষা জমা দিন', en: 'Submit Exam' },
    'take.submitNote': { bn: 'সব উত্তর আপনা-আপনি জমা হচ্ছে। সময় শেষ হলে পরীক্ষা আপনা-আপনি জমা হয়ে যাবে।', en: 'All answers save automatically. When time ends, the exam submits itself.' },
    'take.submitConfirm': { bn: 'পরীক্ষা জমা দেবেন তো? জমা দেওয়ার পর আর বদলানো যাবে না।', en: 'Submit the exam? You cannot change it after submitting.' },
    'take.timeUpToast': { bn: 'সময় শেষ — পরীক্ষা আপনা-আপনি জমা হচ্ছে…', en: "Time's up — the exam is submitting itself…" },
    'take.notSet': { bn: 'পরীক্ষা ঠিক করা হয়নি।', en: 'Exam not specified.' },
    'take.compressing': { bn: 'ছবি ছোট করা হচ্ছে…', en: 'Compressing photo…' },
    'take.uploading': { bn: 'আপলোড হচ্ছে… ', en: 'Uploading… ' },
    'take.networkRetry': { bn: 'নেটওয়ার্ক সমস্যা — আবার চেষ্টা করা হচ্ছে…', en: 'Network problem — retrying…' },

    // ---------- mark page ----------
    'mark.loading': { bn: 'খাতা লোড হচ্ছে…', en: 'Loading script…' },
    'mark.notSet': { bn: 'খাতা ঠিক করা হয়নি।', en: 'Script not specified.' },
    'mark.mcqSection': { bn: 'টিক-মার্ক (আপনা-আপনি নম্বর হয়েছে)', en: 'MCQ (auto-marked)' },
    'mark.typedSection': { bn: 'টাইপ করা উত্তর', en: 'Typed answers' },
    'mark.khataSection': { bn: 'খাতার ছবি', en: 'Khata photos' },
    'mark.mcqNote': { bn: 'টিক-মার্কের নম্বর আপনা-আপনি হয়েছে।', en: 'MCQ marks are automatic.' },
    'mark.noAnswer': { bn: '(উত্তর দেয়নি)', en: '(No answer)' },
    'mark.marksLabel': { bn: 'নম্বর', en: 'Marks' },
    'mark.commentLabel': { bn: 'মতামত (ঐচ্ছিক)', en: 'Comment (optional)' },
    'mark.commentPh': { bn: 'যেমন: বানান ঠিক করুন', en: 'e.g. Fix the spelling' },
    'mark.currentTotal': { bn: 'বর্তমান মোট: ', en: 'Current total: ' },
    'mark.allMarked': { bn: 'সব চিহ্নিত ✓', en: 'All marked ✓' },
    'mark.markingLeft': { bn: 'চিহ্নিত করা বাকি', en: 'Marking remaining' },
    'mark.saveBtn': { bn: 'নম্বর ও মতামত জমা দিন', en: 'Submit Marks & Comments' },
    'mark.partialNote': { bn: 'আংশিক জমা দেওয়া যাবে — বাকিটা পরে শেষ করতে পারবেন।', en: 'You can submit partially — finish the rest later.' },
    'mark.backBtn': { bn: 'খাতার তালিকায় ফিরুন', en: 'Back to script list' },
    'mark.saved': { bn: 'নম্বর জমা হয়েছে।', en: 'Marks submitted.' },
    'mark.allDone': { bn: 'সব চিহ্নিত হয়েছে ✓', en: 'All marked ✓' },
    'mark.photoAlt': { bn: 'খাতার ছবি', en: 'Khata photo' },
    'mark.photoNone': { bn: 'ছবি জমা দেওয়া হয়নি।', en: 'No photo submitted.' },
    'mark.lockedNote': { bn: '🔒 এই পরীক্ষার নম্বর লক করা আছে — আপনি শুধু দেখতে পারবেন, বদলাতে পারবেন না। নম্বর বদলাতে হলে অফিসকে জানান।', en: '🔒 Marks for this exam are locked — you can view only, not change. Tell the office if a mark needs changing.' },

    // ---------- result page ----------
    'result.loading': { bn: 'ফলাফল লোড হচ্ছে…', en: 'Loading result…' },
    'result.notSet': { bn: 'ফলাফল ঠিক করা হয়নি।', en: 'Result not specified.' },
    'result.totalLabel': { bn: 'মোট নম্বর', en: 'Total marks' },
    'result.allMarked': { bn: 'সব খাতা দেখা হয়েছে', en: 'All scripts marked' },
    'result.partial': { bn: 'কিছু খাতা এখনো দেখা বাকি — নম্বর পরে বাড়তে পারে', en: 'Some scripts still being marked — marks may increase later' },
    'result.mcqSection': { bn: 'টিক-মার্ক', en: 'MCQ' },
    'result.typedSection': { bn: 'টাইপ করা উত্তর', en: 'Typed answers' },
    'result.khataSection': { bn: 'খাতার ছবি', en: 'Khata photos' },
    'result.yourAnswer': { bn: 'আপনার উত্তর: ', en: 'Your answer: ' },
    'result.correct': { bn: 'সঠিক ✓', en: 'Correct ✓' },
    'result.wrong': { bn: 'ভুল', en: 'Wrong' },
    'result.correctAnswer': { bn: 'সঠিক উত্তর: ', en: 'Correct answer: ' },
    'result.noAnswer': { bn: '(উত্তর দেয়নি)', en: '(No answer)' },
    'result.checking': { bn: 'শিক্ষক দেখছেন', en: 'Teacher is marking' },
    'result.teacherComment': { bn: 'শিক্ষকের মতামত: ', en: "Teacher's comment: " },
    'result.backBtn': { bn: 'আমার পরীক্ষায় ফিরুন', en: 'Back to My Exams' },

    // ---------- AI সহকারী (assistant.js) ----------
    'asst.title': { bn: 'AI সহকারী', en: 'AI Assistant' },
    'asst.subtitleStudent': { bn: 'শুধু আপনার তথ্য দেখতে পারে', en: 'Can only see your own information' },
    'asst.subtitleTeacher': { bn: 'শুধু আপনার বিষয় ও খাতা', en: 'Only your subjects and scripts' },
    'asst.subtitleAdmin': { bn: 'সব তথ্য দেখতে পারে', en: 'Can see all information' },
    'asst.placeholder': { bn: 'প্রশ্ন লিখুন…', en: 'Type your question…' },
    'asst.send': { bn: 'পাঠান', en: 'Send' },
    'asst.typing': { bn: 'লিখছে…', en: 'Typing…' },
    'asst.close': { bn: 'বন্ধ করুন', en: 'Close' },
    'asst.error': { bn: 'দুঃখিত, এখন উত্তর দেওয়া যাচ্ছে না — অফিসে যোগাযোগ করুন (০১৬৪৭-৩৯৯৩০৩)।', en: 'Sorry, I cannot answer right now — please contact the office (01647399303).' },
    'asst.welcomeStudent': { bn: 'আসসালামু আলাইকুম! আপনার পরীক্ষা, ফলাফল, বই আর রেকর্ডের ব্যাপারে জিজ্ঞেস করতে পারেন।', en: 'Assalamu Alaikum! You can ask about your exams, results, books and recordings.' },
    'asst.welcomeTeacher': { bn: 'আসসালামু আলাইকুম! আপনার খাতা, বেতন আর বিষয়ের ব্যাপারে জিজ্ঞেস করতে পারেন।', en: 'Assalamu Alaikum! You can ask about your scripts, salary and subjects.' },
    'asst.welcomeAdmin': { bn: 'আসসালামু আলাইকুম! শিক্ষার্থী, পরীক্ষা, ফলাফল আর বেতনের ব্যাপারে জিজ্ঞেস করতে পারেন।', en: 'Assalamu Alaikum! You can ask about students, exams, results and salaries.' },
    'asst.chipMyResult': { bn: 'আমার রেজাল্ট', en: 'My results' },
    'asst.chipNextExam': { bn: 'আগামী পরীক্ষা', en: 'Next exam' },
    'asst.chipMyBooks': { bn: 'আমার বই', en: 'My books' },
    'asst.chipMyScripts': { bn: 'আমার খাতা', en: 'My scripts' },
    'asst.chipMySalary': { bn: 'আমার বেতন', en: 'My salary' },
    'asst.chipHowMark': { bn: 'খাতা কিভাবে দেখবো', en: 'How do I mark scripts?' },
    'asst.chipStudents': { bn: 'কতজন শিক্ষার্থী', en: 'How many students?' },
    'asst.chipTodayExams': { bn: 'আজকের পরীক্ষা', en: "Today's exams" },
    'asst.chipHowExam': { bn: 'পরীক্ষা কিভাবে বানাবো', en: 'How do I create an exam?' },
  };

  var listeners = [];

  function storeGet() {
    try { return window.localStorage.getItem('exam-lang'); } catch (e) { return null; }
  }
  function storeSet(v) {
    try { window.localStorage.setItem('exam-lang', v); } catch (e) { /* ignore */ }
  }

  // Current language: 'bn' (default) or 'en'. Persisted per browser.
  window.examLang = function () {
    var l = storeGet();
    return l === 'en' ? 'en' : 'bn';
  };

  // Look up a UI string. Falls back to Bengali, then to the key itself
  // (so a missing key never breaks the page — it just shows the key).
  window.t = function (key) {
    var e = DICT[key];
    if (!e) return key;
    return e[window.examLang()] || e.bn || key;
  };

  // Swap every static [data-i18n] text and [data-i18n-ph] placeholder on
  // the page, in place. Called on load and on every language change.
  // Exposed so the mock harness can drive it.
  window.applyExamLang = function () {
    var lang = window.examLang();
    document.documentElement.lang = lang;
    document.querySelectorAll('[data-i18n]').forEach(function (el) {
      var k = el.getAttribute('data-i18n');
      if (k) el.textContent = window.t(k);
    });
    document.querySelectorAll('[data-i18n-ph]').forEach(function (el) {
      var k = el.getAttribute('data-i18n-ph');
      if (k) el.setAttribute('placeholder', window.t(k));
    });
    var btn = document.getElementById('langToggle');
    if (btn) btn.textContent = lang === 'bn' ? 'EN' : 'বাংলা';
  };

  // Register a re-render callback (a page's list renderer). Called after
  // the static swap, so dynamic content re-renders in the new language.
  // Listeners run in registration order; a throwing listener never blocks
  // the others or the toggle itself.
  window.onExamLangChange = function (fn) {
    if (typeof fn === 'function') listeners.push(fn);
  };

  // Switch language instantly, on the same page, with no navigation and
  // no session loss. Exposed so the mock harness can drive it.
  window.setExamLang = function (lang) {
    if (lang !== 'en' && lang !== 'bn') return;
    storeSet(lang);
    window.applyExamLang();
    listeners.slice().forEach(function (fn) {
      try { fn(); } catch (e) { /* ignore */ }
    });
  };

  // Wire the header toggle button (rendered by exam.js renderHeader()).
  // The button is a fresh element on each render, so look it up live.
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('#langToggle') : null;
    if (!b) return;
    e.preventDefault();
    window.setExamLang(window.examLang() === 'bn' ? 'en' : 'bn');
  });

  // Apply the stored language as soon as the DOM is ready.
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { window.applyExamLang(); });
  } else {
    window.applyExamLang();
  }
})();
