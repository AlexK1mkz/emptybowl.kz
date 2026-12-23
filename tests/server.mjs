// Локальный сервер для проверок: отдаёт сайт со сжатием, как на проде. Запуск: node tests/server.mjs [порт]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPE = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css', svg: 'image/svg+xml', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', woff2: 'font/woff2', ics: 'text/calendar; charset=utf-8', xml: 'application/xml', txt: 'text/plain; charset=utf-8' };
export function serve(port = 0) {
  const srv = http.createServer((q, r) => {
    let p; try { p = decodeURIComponent(new URL(q.url, 'http://x').pathname); } catch { r.writeHead(400).end(); return; }
    if (p.endsWith('/')) p += 'index.html';
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT + path.sep) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { r.writeHead(404).end('404'); return; }
    const ext = path.extname(f).slice(1); let b = fs.readFileSync(f);
    const h = { 'Content-Type': TYPE[ext] || 'application/octet-stream', 'Cache-Control': 'max-age=600' };
    if (/html|js|css|svg|xml|txt/.test(ext) && /gzip/.test(q.headers['accept-encoding'] || '')) { b = zlib.gzipSync(b); h['Content-Encoding'] = 'gzip'; }
    r.writeHead(200, h).end(b);
  });
  return new Promise(ok => srv.listen(port, '127.0.0.1', () => ok({ srv, url: `http://127.0.0.1:${srv.address().port}/` })));
}
if (import.meta.url === pathToFileURL(process.argv[1]).href) serve(+process.argv[2] || 8790).then(s => console.log(s.url));
