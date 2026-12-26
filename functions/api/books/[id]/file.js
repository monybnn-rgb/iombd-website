// GET /api/books/:id/file — download a book PDF that lives in the private R2
// bucket iombd-books (binding: BOOKS). The bucket has no public address, so
// this is the only way to a file and the same rules as GET /api/books apply:
// a student gets only their own year's books, admin gets all, everyone else
// is refused. Range requests work, so a phone can resume a broken download.
import { error, auth, yearTextToInt, isQuranClass, r2BookKey } from '../../_lib/util.js';

export async function onRequestGet(context) {
  const { env, request, params } = context;
  const a = await auth(env, request, ['student', 'admin']);
  if (a.response) return a.response;
  const book = await env.EXAM_DB.prepare('SELECT title, year, drive_link FROM books WHERE id = ?').bind(params.id).first();
  if (!book) return error('বই পাওয়া যায়নি।', 404);
  if (a.user.role === 'student') {
    const year = yearTextToInt(a.user.year); // no year set: all years, as in the list
    if (isQuranClass(a.user.year) || (year && year !== book.year)) return error('এই বই আপনার বর্ষের নয়।', 403);
  }
  const key = r2BookKey(book.drive_link);
  if (!key) return error('এই বইয়ের ফাইল এখানে নেই।', 404);
  if (!env.BOOKS) return error('বই রাখার জায়গা (R2) বাঁধা হয়নি।', 500);

  const headers = new Headers({
    'content-type': 'application/pdf',
    'content-disposition': `attachment; filename="IOMBD-book.pdf"; filename*=UTF-8''${encodeURIComponent(key.split('/').pop()).replace(/['()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase())}`,
    'accept-ranges': 'bytes',
    'cache-control': 'private, no-store',
    'x-content-type-options': 'nosniff',
  });
  const m = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') || '');
  if (m && (m[1] || m[2])) {
    const head = await env.BOOKS.head(key);
    if (!head) return error('বইয়ের ফাইল পাওয়া যায়নি — অফিসে জানান।', 404);
    const ifRange = request.headers.get('if-range');
    if (!ifRange || ifRange === head.httpEtag) {
      const size = head.size;
      const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
      const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
      if (start > end || start >= size) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } });
      const part = await env.BOOKS.get(key, { range: { offset: start, length: end - start + 1 } });
      if (!part) return error('বইয়ের ফাইল পাওয়া যায়নি — অফিসে জানান।', 404);
      headers.set('etag', head.httpEtag);
      headers.set('content-range', `bytes ${start}-${end}/${size}`);
      headers.set('content-length', String(end - start + 1));
      return new Response(part.body, { status: 206, headers });
    }
  }
  const obj = await env.BOOKS.get(key);
  if (!obj) return error('বইয়ের ফাইল পাওয়া যায়নি — অফিসে জানান।', 404);
  headers.set('etag', obj.httpEtag);
  headers.set('content-length', String(obj.size));
  return new Response(obj.body, { headers });
}
