import crypto from 'crypto';

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const fail = (status, message) => { throw new HttpError(status, message); };

const send = (res, status, data) => {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
};

// Lỗi ràng buộc của Postgres → thông báo dễ hiểu
const PG_ERR = {
  '23P01': [409, 'Thiết bị đã được gán cho đơn khác trùng lịch'],
  '23505': [409, 'Dữ liệu bị trùng'],
  '23503': [400, 'Dữ liệu tham chiếu không tồn tại'],
  '23514': [400, 'Dữ liệu không hợp lệ'],
  '22P02': [400, 'Dữ liệu không hợp lệ'],
  '22007': [400, 'Ngày giờ không hợp lệ'],
  '22008': [400, 'Ngày giờ không hợp lệ'],
};

// Mỗi file trong /api export default handler({ GET, POST, ... })
export const handler = methods => async (req, res) => {
  const fn = methods[req.method];
  if (!fn) return send(res, 405, { error: 'Phương thức không được hỗ trợ' });
  try {
    send(res, 200, await fn(req));
  } catch (e) {
    if (e instanceof HttpError) return send(res, e.status, { error: e.message });
    if (PG_ERR[e.code]) return send(res, PG_ERR[e.code][0], { error: PG_ERR[e.code][1] });
    console.error(e);
    send(res, 500, { error: 'Lỗi máy chủ' });
  }
};

// ---------- Mật khẩu & token (chỉ dùng thư viện chuẩn của Node) ----------
export function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `scrypt$${salt}$${crypto.scryptSync(pw, salt, 32).toString('hex')}`;
}
export function checkPassword(pw, stored) {
  const [kind, salt, hash] = String(stored).split('$');
  if (kind !== 'scrypt' || !hash) return false;
  return crypto.timingSafeEqual(crypto.scryptSync(pw, salt, 32), Buffer.from(hash, 'hex'));
}

function secret() {
  const s = process.env.JWT_SECRET;
  if (!s) fail(500, 'Máy chủ chưa cấu hình JWT_SECRET');
  return s;
}
const sign = data => crypto.createHmac('sha256', secret()).update(data).digest('base64url');

export function makeToken(user) {
  const body = Buffer.from(JSON.stringify({ id: user.user_id, role: user.role, exp: Date.now() + 7 * 864e5 })).toString('base64url');
  return `${body}.${sign(body)}`;
}

// Lấy người dùng từ header Authorization; roles = danh sách vai trò được phép (bỏ trống = ai đăng nhập cũng được)
export function auth(req, roles) {
  const [body, sig] = String(req.headers.authorization || '').replace(/^Bearer /, '').split('.');
  const ok = body && sig && sig.length === 43 &&
    crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(sign(body)));
  const u = ok && JSON.parse(Buffer.from(body, 'base64url').toString());
  if (!u || u.exp < Date.now()) fail(401, 'Vui lòng đăng nhập');
  if (roles && !roles.includes(u.role)) fail(403, 'Bạn không có quyền thực hiện thao tác này');
  return u;
}
export const isStaff = u => u.role === 'STAFF' || u.role === 'ADMIN';
