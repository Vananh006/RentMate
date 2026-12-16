// POST /api/auth  { action: 'register' | 'login', ... }
import { q } from '../lib/db.js';
import { handler, fail, hashPassword, checkPassword, makeToken } from '../lib/http.js';

const pub = u => ({ id: u.user_id, fullName: u.full_name, email: u.email, phone: u.phone, role: u.role });

export default handler({
  async POST(req) {
    const { action, fullName, email, phone, password } = req.body || {};
    const mail = String(email || '').trim().toLowerCase();
    if (typeof password !== 'string') fail(400, 'Vui lòng nhập mật khẩu');

    if (action === 'register') {
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) fail(400, 'Email không hợp lệ');
      if (password.length < 6) fail(400, 'Mật khẩu tối thiểu 6 ký tự');
      if (!String(fullName || '').trim()) fail(400, 'Vui lòng nhập họ tên');
      if ((await q('SELECT 1 FROM users WHERE email = $1', [mail])).length) fail(409, 'Email đã được đăng ký');
      const [u] = await q(
        `INSERT INTO users (full_name, email, phone, password_hash) VALUES ($1, $2, $3, $4) RETURNING *`,
        [fullName.trim(), mail, phone || null, hashPassword(password)]);
      return { token: makeToken(u), user: pub(u) };
    }

    if (action === 'login') {
      const [u] = await q('SELECT * FROM users WHERE email = $1', [mail]);
      if (!u || !checkPassword(password, u.password_hash)) fail(401, 'Email hoặc mật khẩu không đúng');
      if (u.status !== 'ACTIVE') fail(403, 'Tài khoản đang bị khoá');
      return { token: makeToken(u), user: pub(u) };
    }

    fail(400, 'action phải là register hoặc login');
  },
});
