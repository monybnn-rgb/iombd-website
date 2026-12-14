// IOMBD Exam App — minimal .xlsx reader (no dependencies).
// An .xlsx file is a ZIP of XML parts. This reader:
//  1. reads the ZIP central directory, 2. inflates the parts it needs
//     (DecompressionStream, built into Workers/Node), 3. parses the small
//     XML pieces with targeted regexes (the template files are simple and
//     regular — no rich text, no formulas, no merged cells).
// It reads ONLY the 'প্রশ্ন' sheet (first sheet as fallback) and validates
// every row against the template format. Returns { questions, errors }.
// questions: [{ subject, type: 'mcq'|'typed'|'khata', question,
//               options: {ক,খ[,গ,ঘ]} (2–4 keys — গ/ঘ খালি থাকলে সত্য/মিথ্যা
//               ধরনের প্রশ্ন) | null, correct_answer, marks }]

const TYPE_MAP = {
  'টিক-মার্ক': 'mcq',
  'টিক মার্ক': 'mcq',
  'টাইপ': 'typed',
  'খাতা (ছবি)': 'khata',
  'খাতা': 'khata',
};
const HEADERS = {
  'বিষয়': 'subject',
  'ধরণ': 'type',
  'প্রশ্ন': 'question',
  'অপশন ক': 'ok',
  'অপশন খ': 'okh',
  'অপশন গ': 'og',
  'অপশন ঘ': 'ogh',
  'সঠিক উত্তর': 'correct',
  'নম্বর': 'marks',
};

function unescapeXml(s) {
  return s
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, n) => String.fromCodePoint(parseInt(n, 16)));
}

// ---------- ZIP ----------
async function inflateMaybe(buf, method) {
  if (method === 0) return buf; // stored
  if (method === 8) {
    // deflate (raw). DecompressionStream is built into Workers and Node 18+.
    const stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  throw new Error('ZIP ফাইলের সংকোচন পদ্ধতি সমর্থিত নয়');
}

async function readZip(buf) {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  // Find End Of Central Directory (scan the last 64 KiB + 22 bytes).
  let eocd = -1;
  const start = Math.max(0, buf.byteLength - 65557);
  for (let i = buf.byteLength - 22; i >= start; i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('ZIP ফাইল চেনা যায়নি');
  const total = view.getUint16(eocd + 10, true);
  let cdOff = view.getUint32(eocd + 16, true);
  const entries = {};
  for (let n = 0; n < total; n++) {
    if (view.getUint32(cdOff, true) !== 0x02014b50) throw new Error('ZIP ডিরেক্টরি ভাঙা');
    const method = view.getUint16(cdOff + 10, true);
    const compSize = view.getUint32(cdOff + 20, true);
    const nameLen = view.getUint16(cdOff + 28, true);
    const extraLen = view.getUint16(cdOff + 30, true);
    const commentLen = view.getUint16(cdOff + 32, true);
    const localOff = view.getUint32(cdOff + 42, true);
    const name = new TextDecoder().decode(buf.subarray(cdOff + 46, cdOff + 46 + nameLen));
    // Local header: 30 bytes + name + extra -> data starts there.
    const lhNameLen = view.getUint16(localOff + 26, true);
    const lhExtraLen = view.getUint16(localOff + 28, true);
    const dataStart = localOff + 30 + lhNameLen + lhExtraLen;
    entries[name] = { method, data: buf.subarray(dataStart, dataStart + compSize) };
    cdOff += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function readPart(entries, name) {
  const e = entries[name];
  if (!e) return null;
  const raw = await inflateMaybe(e.data, e.method);
  return new TextDecoder().decode(raw);
}

// ---------- tiny XML helpers ----------
function attr(tag, name) {
  const m = tag.match(new RegExp(name + '\\s*=\\s*"([^"]*)"'));
  return m ? unescapeXml(m[1]) : null;
}
function allText(xml, tag) {
  // Concatenate the text of every <tag>...</tag> inside xml.
  const out = [];
  const re = new RegExp('<' + tag + '[^>]*>([\\s\\S]*?)</' + tag + '>', 'g');
  let m;
  while ((m = re.exec(xml))) out.push(unescapeXml(m[1]));
  return out.join('');
}

// ---------- workbook / shared strings / sheet ----------
function parseWorkbook(xml) {
  const sheets = [];
  const re = /<sheet\b([^>]*?)\/>/g;
  let m;
  while ((m = re.exec(xml))) {
    sheets.push({ name: attr(m[1], 'name'), rid: attr(m[1], 'r:id') });
  }
  return sheets;
}
function parseRels(xml) {
  const map = {};
  const re = /<Relationship\b([^>]*?)\/>/g;
  let m;
  while ((m = re.exec(xml))) {
    const id = attr(m[1], 'Id');
    let target = attr(m[1], 'Target') || '';
    if (target.startsWith('/')) target = target.slice(1);
    else if (target.startsWith('xl/')) { /* already rooted */ }
    else target = 'xl/' + target;
    map[id] = target;
  }
  return map;
}
function parseSharedStrings(xml) {
  if (!xml) return [];
  const out = [];
  const re = /<si>([\s\S]*?)<\/si>/g;
  let m;
  while ((m = re.exec(xml))) out.push(allText(m[1], 't'));
  return out;
}
function colIndex(ref) {
  const letters = (ref.match(/^[A-Z]+/) || ['A'])[0];
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}
function parseSheet(xml, shared) {
  const rows = [];
  const rowRe = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rm;
  while ((rm = rowRe.exec(xml))) {
    const cells = [];
    const cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cm;
    while ((cm = cellRe.exec(rm[1]))) {
      const attrs = cm[1] || '';
      const inner = cm[2] || '';
      const ref = attr(attrs, 'r') || '';
      const t = attr(attrs, 't');
      let value = null;
      const vMatch = inner.match(/<v>([\s\S]*?)<\/v>/);
      if (t === 's' && vMatch) {
        value = shared[Number(vMatch[1])] ?? '';
      } else if (t === 'inlineStr') {
        value = allText(inner, 't');
      } else if (t === 'str' && vMatch) {
        value = unescapeXml(vMatch[1]);
      } else if (vMatch) {
        const raw = unescapeXml(vMatch[1]);
        const num = Number(raw);
        value = raw !== '' && !Number.isNaN(num) ? num : raw;
      } else if (t === 'b' && vMatch) {
        value = vMatch[1] === '1';
      }
      cells.push({ col: colIndex(ref), value });
    }
    cells.sort((a, b) => a.col - b.col);
    // Sparse rows: a file may omit empty cells entirely (openpyxl does —
    // e.g. a 2-option MCQ row has no গ/ঘ cells, a khata row has no option
    // cells at all). Keep column positions so later columns (correct
    // answer, marks) do not shift left — missing columns become holes.
    const dense = [];
    for (const c of cells) dense[c.col] = c.value;
    rows.push(dense);
  }
  return rows;
}

// ---------- main entries ----------
// Read the first sheet (or the preferred sheet) as rows of cell values.
// Shared by the question parser and the student parser below.
async function readSheetRows(arrayBuffer, preferredName) {
  let entries;
  try {
    entries = await readZip(new Uint8Array(arrayBuffer));
  } catch (e) {
    return { rows: [], errors: ['ফাইলটি খোলা যায়নি: ' + e.message] };
  }
  const wbXml = await readPart(entries, 'xl/workbook.xml');
  if (!wbXml) return { rows: [], errors: ['workbook.xml পাওয়া যায়নি — এটি কি Excel (.xlsx) ফাইল?'] };
  const relsXml = await readPart(entries, 'xl/_rels/workbook.xml.rels');
  const rels = parseRels(relsXml || '');
  const sheets = parseWorkbook(wbXml);
  if (!sheets.length) return { rows: [], errors: ['ফাইলে কোনো শিট পাওয়া যায়নি'] };
  const target = sheets.find((s) => s.name === preferredName) || sheets[0];
  const sheetFile = rels[target.rid];
  if (!sheetFile) return { rows: [], errors: [`‘${preferredName}’-এর শিট খুঁজে পাওয়া যায়নি`] };
  const shared = parseSharedStrings(await readPart(entries, 'xl/sharedStrings.xml'));
  const sheetXml = await readPart(entries, sheetFile);
  if (!sheetXml) return { rows: [], errors: ['শিটের ফাইল পড়া যায়নি'] };
  return { rows: parseSheet(sheetXml, shared), errors: [] };
}

export async function parseXlsx(arrayBuffer) {
  const errors = [];
  const questions = [];
  const { rows, errors: readErrors } = await readSheetRows(arrayBuffer, 'প্রশ্ন');
  if (readErrors.length) return { questions, errors: readErrors };
  if (rows.length < 2) return { questions, errors: ['শিটে কোনো প্রশ্নের সারি নেই'] };

  // Header row -> column map.
  const colMap = {};
  rows[0].forEach((h, i) => {
    const key = HEADERS[String(h || '').trim()];
    if (key) colMap[key] = i;
  });
  for (const need of ['subject', 'type', 'question']) {
    if (colMap[need] === undefined) {
      return { questions, errors: [`শিরোনামের সারিতে ‘${Object.keys(HEADERS).find((k) => HEADERS[k] === need)}’ কলাম পাওয়া যায়নি — নমুনা ফাইলের শিরোনাম বদলাবেন না।`] };
    }
  }

  const norm = (v) => (v === null || v === undefined ? '' : String(v).trim());
  rows.slice(1).forEach((row, idx) => {
    const line = idx + 2; // 1-based row number in the sheet
    const get = (k) => (colMap[k] === undefined ? '' : row[colMap[k]]);
    if (!norm(get('question')) && !norm(get('subject'))) return; // empty row
    const subject = norm(get('subject'));
    const typeRaw = norm(get('type'));
    const type = TYPE_MAP[typeRaw];
    const question = norm(get('question'));
    const correct = norm(get('correct'));
    const marksRaw = get('marks');
    const marks = typeof marksRaw === 'number' ? marksRaw : Number(String(marksRaw || '').replace(/[^\d.]/g, ''));
    if (!subject) { errors.push(`সারি ${line}: বিষয় লেখা নেই`); return; }
    if (!type) { errors.push(`সারি ${line}: ধরণ ঠিক নয় (‘${typeRaw}’) — টিক-মার্ক / টাইপ / খাতা (ছবি) লিখুন`); return; }
    if (!question) { errors.push(`সারি ${line}: প্রশ্ন লেখা নেই`); return; }
    if (!Number.isFinite(marks) || marks <= 0) { errors.push(`সারি ${line}: নম্বর ঠিক নয়`); return; }
    let options = null;
    if (type === 'mcq') {
      // টিক-মার্ক: কমপক্ষে ২টা অপশন (ক, খ) লাগবে; গ/ঘ খালি থাকলে সেটা
      // সত্য/মিথ্যা ধরনের প্রশ্ন। খালি অপশন জমা হয় না, যাতে পরীক্ষার
      // পাতায় ঠিক ততগুলোই অপশন দেখায়।
      options = {};
      for (const [letter, key] of [['ক', 'ok'], ['খ', 'okh'], ['গ', 'og'], ['ঘ', 'ogh']]) {
        const v = norm(get(key));
        if (v) options[letter] = v;
      }
      if (!options['ক'] || !options['খ']) {
        errors.push(`সারি ${line}: টিক-মার্ক প্রশ্নে কমপক্ষে দুইটা অপশন (ক, খ) লিখতে হবে`);
        return;
      }
      if (!options[correct]) {
        errors.push(`সারি ${line}: সঠিক উত্তরে শুধু দেওয়া অপশনগুলোর একটা লিখুন — খালি অপশন সঠিক উত্তর হতে পারে না`);
        return;
      }
    } else if (correct && correct !== 'শিক্ষক দেখবেন') {
      errors.push(`সারি ${line}: টাইপ/খাতা প্রশ্নের সঠিক উত্তরে ‘শিক্ষক দেখবেন’ লিখুন`);
      return;
    }
    questions.push({
      subject, type, question, options,
      correct_answer: type === 'mcq' ? correct : 'শিক্ষক দেখবেন',
      marks,
    });
  });
  return { questions, errors };
}

// ---------- book import ----------
// অফিসের বইয়ের তালিকা (.xlsx) পড়ে:
//   বইয়ের নাম | বর্ষ | Drive লিংক
// Header names are flexible (Bengali or English, any of the variants below).
// The Drive link may be a share link, an open?id= link, a uc link or a bare
// file ID — it is normalised to the direct-download form. Non-Drive links
// are kept as-is. Returns { books: [{ title, year (1–5), drive_link }], errors }.
import { normalizeDriveLink, yearTextToInt } from './util.js';
import { validateEmail } from './email.js';

const BOOK_HEADERS = {
  'বইয়ের নাম': 'title', 'বই': 'title', 'কিতাবের নাম': 'title',
  'কিতাব': 'title', 'title': 'title', 'book': 'title', 'book name': 'title',
  'নাম': 'title', 'name': 'title',
  'বর্ষ': 'year', 'শ্রেণি': 'year', 'শ্রেণী': 'year', 'class': 'year',
  'year': 'year', 'ক্লাস': 'year', 'বর্ষ/শ্রেণি': 'year', 'year/class': 'year',
  'drive লিংক': 'link', 'ড্রাইভ লিংক': 'link', 'drive link': 'link',
  'লিংক': 'link', 'link': 'link', 'google drive লিংক': 'link',
  'drive': 'link', 'ডাউনলোড লিংক': 'link', 'download link': 'link',
};

export async function parseBookXlsx(arrayBuffer) {
  const books = [];
  const errors = [];
  const { rows, errors: readErrors } = await readSheetRows(arrayBuffer, 'বই');
  if (readErrors.length) return { books, errors: readErrors };
  if (rows.length < 2) return { books, errors: ['শিটে কোনো বইয়ের সারি নেই'] };
  if (rows.length > 2001) return { books, errors: ['ফাইলে ২০০০-এর বেশি সারি আছে — ফাইলটি ছোট করে আবার দিন।'] };

  const colMap = {};
  rows[0].forEach((h, i) => {
    const key = BOOK_HEADERS[String(h || '').trim().toLowerCase()];
    if (key && colMap[key] === undefined) colMap[key] = i;
  });
  for (const need of ['title', 'year', 'link']) {
    if (colMap[need] === undefined) {
      const label = need === 'title' ? 'বইয়ের নাম' : need === 'year' ? 'বর্ষ' : 'Drive লিংক';
      return { books, errors: [`শিরোনামের সারিতে ‘${label}’ কলাম পাওয়া যায়নি — নমুনা ফাইলের শিরোনাম ব্যবহার করুন।`] };
    }
  }

  const norm = (v) => (v === null || v === undefined ? '' : String(v).trim());
  const seen = new Set();
  rows.slice(1).forEach((row, idx) => {
    const line = idx + 2; // 1-based row number in the sheet
    const get = (k) => (colMap[k] === undefined ? '' : row[colMap[k]]);
    if (!norm(get('title')) && !norm(get('link'))) return; // empty row
    const title = norm(get('title')).slice(0, 200);
    const yearRaw = norm(get('year'));
    const linkRaw = norm(get('link'));
    if (!title) { errors.push(`সারি ${line}: বইয়ের নাম লেখা নেই`); return; }
    const year = normalizeYear(yearRaw);
    if (!year) { errors.push(`সারি ${line}: বর্ষ ঠিক নয় (‘${yearRaw}’) — ১ম–৫ম বর্ষের মধ্যে লিখুন`); return; }
    const yearNum = yearTextToInt(year);
    if (!yearNum) { errors.push(`সারি ${line}: কোরআন ক্লাসের বই এখানে নয় — বেতন পরিচালনা → কোরআন ক্লাসের বই থেকে যোগ করুন`); return; }
    if (!linkRaw) { errors.push(`সারি ${line}: Drive লিংক লেখা নেই`); return; }
    const drive_link = normalizeDriveLink(linkRaw);
    const key = `${yearNum}|${title}`;
    if (seen.has(key)) { errors.push(`সারি ${line}: ‘${title}’ (${year}) ফাইলে দুবার আছে — প্রথম সারিটাই নেওয়া হয়েছে`); return; }
    seen.add(key);
    books.push({ title, year: yearNum, drive_link });
  });
  return { books, errors };
}

// Edufy থেকে ডাউনলোড করা শিক্ষার্থীর তালিকা (.xlsx) পড়ে:
//   Edufy ID | নাম | বর্ষ | ইমেইল (ঐচ্ছিক)
// Header names are flexible (Bengali or English, any of the variants below).
// The email column is optional; an empty cell gives email: '' (the import
// then keeps any email already saved). A badly written email is reported
// as a warning (not an error: the row is not skipped), and the student is
// still imported without it.
// The password column is optional too (used for NEW students, or students
// who have no password yet — see admin/users/import.js).
// Returns { students: [{ id, name, year, email, password }], errors, warnings } — one error per bad row;
// bad rows are skipped, good rows are still returned.
const STUDENT_HEADERS = {
  'edufy id': 'id', 'edufy আইডি': 'id', 'আইডি': 'id', 'id': 'id',
  'student id': 'id', 'ছাত্র আইডি': 'id', 'শিক্ষার্থী আইডি': 'id',
  'user id': 'id', 'ইউজার আইডি': 'id', 'student code': 'id',
  'নাম': 'name', 'name': 'name', 'শিক্ষার্থীর নাম': 'name',
  'student name': 'name', 'ছাত্রের নাম': 'name',
  'বর্ষ': 'year', 'শ্রেণি': 'year', 'শ্রেণী': 'year', 'class': 'year',
  'year': 'year', 'ক্লাস': 'year', 'বর্ষ/শ্রেণি': 'year', 'year/class': 'year',
  'ইমেইল': 'email', 'ই-মেইল': 'email', 'ইমেল': 'email', 'email': 'email', 'e-mail': 'email',
  'email address': 'email', 'mail': 'email', 'gmail': 'email', 'ইমেইল ঠিকানা': 'email',
  'পাসওয়ার্ড': 'password', 'পাসওয়ার্ড': 'password', 'password': 'password', 'pass': 'password',
  'পাসওয়ার্ড (ঐচ্ছিক)': 'password', 'পাসওয়ার্ড (ঐচ্ছিক)': 'password',
};
const STUDENT_HEADERS_NFC = Object.fromEntries(Object.entries(STUDENT_HEADERS).map(([k, v]) => [k.normalize('NFC'), v]));
const YEAR_NAMES = { 1: '১ম বর্ষ', 2: '২য় বর্ষ', 3: '৩য় বর্ষ', 4: '৪র্থ বর্ষ', 5: '৫ম বর্ষ' };
const BN_TO_LATIN_DIGIT = { '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4', '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9' };
const YEAR_WORDS = { 'প্রথম': 1, 'দ্বিতীয়': 2, 'তৃতীয়': 3, 'চতুর্থ': 4, 'পঞ্চম': 5 };

// '১ম বর্ষ' / '1' / '2nd year' / 'প্রথম বর্ষ' -> '১ম বর্ষ'. Anything else -> null.
export function normalizeYear(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  if (s.includes('কোরআন') || /quran/i.test(s)) return 'কোরআন ক্লাস';
  if (YEAR_NAMES[1] === s || YEAR_NAMES[2] === s || YEAR_NAMES[3] === s || YEAR_NAMES[4] === s || YEAR_NAMES[5] === s) return s;
  for (const [w, n] of Object.entries(YEAR_WORDS)) {
    if (s.normalize('NFC').includes(w.normalize('NFC'))) return YEAR_NAMES[n];
  }
  const latin = s.replace(/[০-৯]/g, (d) => BN_TO_LATIN_DIGIT[d]);
  const m = latin.match(/(\d+)/);
  if (m) {
    const n = Number(m[1]);
    if (n >= 1 && n <= 5) return YEAR_NAMES[n];
  }
  return null;
}

export async function parseStudentXlsx(arrayBuffer) {
  const students = [];
  const errors = [];
  const warnings = [];
  const { rows, errors: readErrors } = await readSheetRows(arrayBuffer, 'শিক্ষার্থী');
  if (readErrors.length) return { students, errors: readErrors };
  if (rows.length < 2) return { students, errors: ['শিটে কোনো শিক্ষার্থীর সারি নেই'] };
  if (rows.length > 2001) return { students, errors: ['ফাইলে ২০০০-এর বেশি সারি আছে — ফাইলটি ছোট করে আবার দিন।'] };

  const colMap = {};
  rows[0].forEach((h, i) => {
    // NFC: "য়" can be typed as one character or two — compare one form.
    const key = STUDENT_HEADERS_NFC[String(h || '').normalize('NFC').trim().toLowerCase()];
    if (key && colMap[key] === undefined) colMap[key] = i;
  });
  for (const need of ['id', 'name', 'year']) {
    if (colMap[need] === undefined) {
      const label = need === 'id' ? 'Edufy ID' : need === 'name' ? 'নাম' : 'বর্ষ';
      return { students, errors: [`শিরোনামের সারিতে ‘${label}’ কলাম পাওয়া যায়নি — নমুনা ফাইলের শিরোনাম ব্যবহার করুন।`] };
    }
  }

  const norm = (v) => (v === null || v === undefined ? '' : String(v).trim());
  const seen = new Set();
  rows.slice(1).forEach((row, idx) => {
    const line = idx + 2; // 1-based row number in the sheet
    const get = (k) => (colMap[k] === undefined ? '' : row[colMap[k]]);
    if (!norm(get('id')) && !norm(get('name'))) return; // empty row
    const id = norm(get('id')).slice(0, 50);
    const name = norm(get('name')).slice(0, 100);
    const yearRaw = norm(get('year'));
    if (!id) { errors.push(`সারি ${line}: Edufy ID লেখা নেই`); return; }
    if (!name) { errors.push(`সারি ${line}: নাম লেখা নেই`); return; }
    const year = normalizeYear(yearRaw);
    if (!year) { errors.push(`সারি ${line}: বর্ষ ঠিক নয় (‘${yearRaw}’) — ১ম–৫ম বর্ষ অথবা কোরআন ক্লাস লিখুন`); return; }
    if (seen.has(id)) { errors.push(`সারি ${line}: আইডি ‘${id}’ ফাইলে দুবার আছে — প্রথম সারিটাই নেওয়া হয়েছে`); return; }
    seen.add(id);
    let email = norm(get('email'));
    if (email) {
      const v = validateEmail(email);
      if (v.ok) email = v.value;
      else { warnings.push(`সারি ${line}: ইমেইল ঠিক নয় (‘${email}’) — শিক্ষার্থী যোগ হয়েছে, কিন্তু ইমেইল ছাড়া`); email = ''; }
    }
    const password = norm(get('password')).slice(0, 100);
    students.push({ id, name, year, email, password });
  });
  return { students, errors, warnings };
}

// ---------- class recordings import ----------
// অফিসের ক্লাস রেকর্ডের তালিকা (.xlsx) পড়ে:
//   কিতাব | বর্ষ | তারিখ | YouTube লিংক
// Header names are flexible (Bengali or English, any of the variants below).
// The YouTube link is stored as-is (a watch URL). Returns
// { recordings: [{ book, year (1–5), class_date (YYYY-MM-DD), youtube_link }],
//   errors } — one error per bad row; bad rows are skipped, good rows are
// still returned.
const RECORDING_HEADERS = {
  'কিতাব': 'book', 'কিতাবের নাম': 'book', 'বই': 'book', 'বইয়ের নাম': 'book',
  'book': 'book', 'book name': 'book', 'subject': 'book', 'বিষয়': 'book',
  'নাম': 'book', 'name': 'book',
  'বর্ষ': 'year', 'শ্রেণি': 'year', 'শ্রেণী': 'year', 'class': 'year',
  'year': 'year', 'ক্লাস': 'year', 'বর্ষ/শ্রেণি': 'year', 'year/class': 'year',
  'তারিখ': 'date', 'ক্লাসের তারিখ': 'date', 'date': 'date', 'class date': 'date',
  'দিন': 'date', 'day': 'date',
  'youtube লিংক': 'link', 'ইউটিউব লিংক': 'link', 'youtube link': 'link',
  'লিংক': 'link', 'link': 'link', 'ইউটিউব': 'link', 'youtube': 'link',
  'ভিডিও লিংক': 'link', 'video link': 'link', 'রেকর্ড লিংক': 'link',
  // Optional: the teacher who taught the class (their Edufy ID, e.g.
  // E0008). When given and valid, the recording is linked to that teacher
  // (so the teacher sees its ratings); when absent or invalid, the
  // recording simply belongs to no teacher.
  'শিক্ষক': 'teacher', 'শিক্ষকের আইডি': 'teacher', 'teacher': 'teacher',
  'teacher id': 'teacher', 'শিক্ষক আইডি': 'teacher',
};

// A class date as ISO YYYY-MM-DD. Accepts: an ISO string (Bengali digits
// are normalised), an Excel date serial number (days since 1899-12-30),
// or DD/MM/YYYY / DD-MM-YYYY. Anything else -> null. The two known page
// typos in the 1st-year seed (2025-11-25, 2016-02-15) are real ISO dates,
// so they pass through as written — the office corrects them, the app
// does not silently "fix" them.
export function normalizeRecordingDate(raw) {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    // Excel serial: day 1 = 1900-01-01 (with the 1900 leap-year bug, so
    // the epoch is 1899-12-30). Plausible class dates only.
    if (raw < 40000 || raw > 60000) return null;
    const ms = Math.round((raw - 25569) * 86400000);
    const d = new Date(ms);
    if (Number.isNaN(d.getTime())) return null;
    return d.toISOString().slice(0, 10);
  }
  const latin = String(raw).trim().replace(/[০-৯]/g, (d) => BN_TO_LATIN_DIGIT[d]);
  if (!latin) return null;
  let m = latin.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    const y = Number(m[1]), mo = Number(m[2]), da = Number(m[3]);
    if (mo < 1 || mo > 12 || da < 1 || da > 31) return null;
    const d = new Date(Date.UTC(y, mo - 1, da));
    if (d.getUTCFullYear() !== y || d.getUTCMonth() !== mo - 1 || d.getUTCDate() !== da) return null;
    return `${m[1]}-${m[2]}-${m[3]}`;
  }
  m = latin.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (m) {
    const da = Number(m[1]), mo = Number(m[2]), y = Number(m[3]);
    if (mo < 1 || mo > 12 || da < 1 || da > 31) return null;
    const d = new Date(Date.UTC(y, mo - 1, da));
    if (d.getUTCFullYear() !== y || d.getUTCMonth() !== mo - 1 || d.getUTCDate() !== da) return null;
    return `${y}-${String(mo).padStart(2, '0')}-${String(da).padStart(2, '0')}`;
  }
  return null;
}

export async function parseRecordingXlsx(arrayBuffer) {
  const recordings = [];
  const errors = [];
  const { rows, errors: readErrors } = await readSheetRows(arrayBuffer, 'রেকর্ড');
  if (readErrors.length) return { recordings, errors: readErrors };
  if (rows.length < 2) return { recordings, errors: ['শিটে কোনো রেকর্ডের সারি নেই'] };
  if (rows.length > 2001) return { recordings, errors: ['ফাইলে ২০০০-এর বেশি সারি আছে — ফাইলটি ছোট করে আবার দিন।'] };

  const colMap = {};
  rows[0].forEach((h, i) => {
    const key = RECORDING_HEADERS[String(h || '').trim().toLowerCase()];
    if (key && colMap[key] === undefined) colMap[key] = i;
  });
  for (const need of ['book', 'year', 'date', 'link']) {
    if (colMap[need] === undefined) {
      const label = need === 'book' ? 'কিতাব' : need === 'year' ? 'বর্ষ' : need === 'date' ? 'তারিখ' : 'YouTube লিংক';
      return { recordings, errors: [`শিরোনামের সারিতে ‘${label}’ কলাম পাওয়া যায়নি — নমুনা ফাইলের শিরোনাম ব্যবহার করুন।`] };
    }
  }

  const norm = (v) => (v === null || v === undefined ? '' : String(v).trim());
  const seen = new Set();
  rows.slice(1).forEach((row, idx) => {
    const line = idx + 2; // 1-based row number in the sheet
    const get = (k) => (colMap[k] === undefined ? '' : row[colMap[k]]);
    if (!norm(get('book')) && !norm(get('link'))) return; // empty row
    const book = norm(get('book')).slice(0, 200);
    const yearRaw = norm(get('year'));
    const linkRaw = norm(get('link'));
    if (!book) { errors.push(`সারি ${line}: কিতাবের নাম লেখা নেই`); return; }
    const year = normalizeYear(yearRaw);
    if (!year) { errors.push(`সারি ${line}: বর্ষ ঠিক নয় (‘${yearRaw}’) — ১ম–৫ম বর্ষের মধ্যে লিখুন`); return; }
    const yearNum = yearTextToInt(year);
    if (!yearNum) { errors.push(`সারি ${line}: কোরআন ক্লাসের বই এখানে নয় — বেতন পরিচালনা → কোরআন ক্লাসের বই থেকে যোগ করুন`); return; }
    const classDate = normalizeRecordingDate(get('date'));
    if (!classDate) { errors.push(`সারি ${line}: তারিখ ঠিক নয় (‘${norm(get('date'))}’) — YYYY-MM-DD আকারে দিন`); return; }
    if (!linkRaw) { errors.push(`সারি ${line}: YouTube লিংক লেখা নেই`); return; }
    if (!/youtube\.com\/|youtu\.be\//i.test(linkRaw)) { errors.push(`সারি ${line}: YouTube-এর লিংক দিন (youtube.com বা youtu.be)`); return; }
    const key = `${yearNum}|${book}|${classDate}`;
    if (seen.has(key)) { errors.push(`সারি ${line}: ‘${book}’ (${classDate}) ফাইলে দুবার আছে — প্রথম সারিটাই নেওয়া হয়েছে`); return; }
    seen.add(key);
    const teacher = norm(get('teacher'));
    recordings.push({ book, year: yearNum, class_date: classDate, youtube_link: linkRaw.slice(0, 2000), teacher_id: teacher || null });
  });
  return { recordings, errors };
}
