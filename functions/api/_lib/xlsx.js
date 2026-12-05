// IOMBD Exam App — minimal .xlsx reader (no dependencies).
// An .xlsx file is a ZIP of XML parts. This reader:
//  1. reads the ZIP central directory, 2. inflates the parts it needs
//     (DecompressionStream, built into Workers/Node), 3. parses the small
//     XML pieces with targeted regexes (the template files are simple and
//     regular — no rich text, no formulas, no merged cells).
// It reads ONLY the 'প্রশ্ন' sheet (first sheet as fallback) and validates
// every row against the template format. Returns { questions, errors }.
// questions: [{ subject, type: 'mcq'|'typed'|'khata', question,
//               options: {ক,খ,গ,ঘ} | null, correct_answer, marks }]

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
    rows.push(cells.map((c) => c.value));
  }
  return rows;
}

// ---------- main entry ----------
export async function parseXlsx(arrayBuffer) {
  const errors = [];
  const questions = [];
  let entries;
  try {
    entries = await readZip(new Uint8Array(arrayBuffer));
  } catch (e) {
    return { questions, errors: ['ফাইলটি খোলা যায়নি: ' + e.message] };
  }
  const wbXml = await readPart(entries, 'xl/workbook.xml');
  if (!wbXml) return { questions, errors: ['workbook.xml পাওয়া যায়নি — এটি কি Excel (.xlsx) ফাইল?'] };
  const relsXml = await readPart(entries, 'xl/_rels/workbook.xml.rels');
  const rels = parseRels(relsXml || '');
  const sheets = parseWorkbook(wbXml);
  if (!sheets.length) return { questions, errors: ['ফাইলে কোনো শিট পাওয়া যায়নি'] };
  let target = sheets.find((s) => s.name === 'প্রশ্ন') || sheets[0];
  const sheetFile = rels[target.rid];
  if (!sheetFile) return { questions, errors: ['প্রশ্নের শিট খুঁজে পাওয়া যায়নি'] };
  const shared = parseSharedStrings(await readPart(entries, 'xl/sharedStrings.xml'));
  const sheetXml = await readPart(entries, sheetFile);
  if (!sheetXml) return { questions, errors: ['শিটের ফাইল পড়া যায়নি'] };
  const rows = parseSheet(sheetXml, shared);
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
      options = {
        'ক': norm(get('ok')), 'খ': norm(get('okh')),
        'গ': norm(get('og')), 'ঘ': norm(get('ogh')),
      };
      if (Object.values(options).some((v) => !v)) {
        errors.push(`সারি ${line}: টিক-মার্ক প্রশ্নে চারটা অপশনই (ক, খ, গ, ঘ) লিখতে হবে`);
        return;
      }
      if (!['ক', 'খ', 'গ', 'ঘ'].includes(correct)) {
        errors.push(`সারি ${line}: সঠিক উত্তরে শুধু ক / খ / গ / ঘ লিখুন`);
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
