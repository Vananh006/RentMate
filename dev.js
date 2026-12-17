// Chạy thử trên máy: node dev.js  (cần biến DATABASE_URL). Trên Vercel không dùng file này.
import http from 'http';
import fs from 'fs';

process.env.JWT_SECRET ||= 'dev-secret';
process.env.PAYMENT_MOCK ??= '1';

const port = process.env.PORT || 3000;
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const name = url.pathname.match(/^\/api\/([a-z]+)\/?$/)?.[1];
  const img = url.pathname.match(/^\/img\/([\w-]+\.webp)$/)?.[1];
  if (img && fs.existsSync(new URL(`./img/${img}`, import.meta.url))) {
    res.setHeader('Content-Type', 'image/webp');
    return res.end(fs.readFileSync(new URL(`./img/${img}`, import.meta.url)));
  }
  if (!name) {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.end(fs.readFileSync(new URL('./index.html', import.meta.url)));
  }
  const file = new URL(`./api/${name}.js`, import.meta.url);
  if (!fs.existsSync(file)) { res.statusCode = 404; return res.end(); }
  // Giả lập req.query / req.body như Vercel
  req.query = Object.fromEntries(url.searchParams);
  let body = '';
  for await (const chunk of req) body += chunk;
  try { req.body = body ? JSON.parse(body) : {}; }
  catch { res.statusCode = 400; return res.end('{"error":"JSON không hợp lệ"}'); }
  (await import(file)).default(req, res);
}).listen(port, () => console.log(`RentMate chạy tại http://localhost:${port}`));
