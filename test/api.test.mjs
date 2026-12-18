// Kiểm thử API end-to-end: PGlite qua socket Postgres + dev.js thật
import { PGlite } from '@electric-sql/pglite';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { spawn } from 'child_process';
import fs from 'fs';
const R = new URL('..', import.meta.url).pathname.replace(/^\/(\w:)/, '$1');
const db = new PGlite({ extensions: { btree_gist } });
await db.exec(fs.readFileSync(R + '/database/schema.sql', 'utf8'));
await db.exec(fs.readFileSync(R + '/database/seed.sql', 'utf8'));
const sock = new PGLiteSocketServer({ db, port: 5499 }); await sock.start();
const app = spawn('node', ['dev.js'], { cwd: R, env: { ...process.env, PORT: '3999', DATABASE_URL: 'postgres://postgres@127.0.0.1:5499/postgres' }, stdio: 'inherit' });
await new Promise(r => setTimeout(r, 1500));

const call = async (method, path, body, token) => {
  const r = await fetch('http://localhost:3999/api/' + path, { method, headers: { 'content-type': 'application/json', ...(token && { authorization: 'Bearer ' + token }) }, body: body && JSON.stringify(body) });
  return { s: r.status, j: await r.json() };
};
let n = 0; const ok = (c, m, x) => { if (!c) { console.log('FAIL -', m, JSON.stringify(x)); process.exitCode = 1; } else { n++; console.log('ok -', m); } };
try {
  let r = await call('POST', 'auth', { action: 'login', email: 'khach@rentmate.vn', password: 'sai' });
  ok(r.s === 401, 'sai mật khẩu bị từ chối', r);
  const cus = (await call('POST', 'auth', { action: 'login', email: 'khach@rentmate.vn', password: '123456' })).j.token;
  const staff = (await call('POST', 'auth', { action: 'login', email: 'staff@rentmate.vn', password: '123456' })).j.token;
  ok(cus && staff, 'đăng nhập khách và nhân viên');
  r = await call('POST', 'auth', { action: 'register', fullName: 'Khách Mới', email: 'moi@example.com', password: '123456' });
  ok(r.s === 200 && r.j.user.role === 'CUSTOMER', 'đăng ký tài khoản khách', r);
  const other = r.j.token;
  r = await call('POST', 'auth', { action: 'register', fullName: 'X', email: 'MOI@example.com', password: '123456' });
  ok(r.s === 409, 'chặn email trùng', r);

  r = await call('GET', 'products?q=sony');
  ok(r.s === 200 && r.j.length === 2, 'tìm "sony" ra 2 sản phẩm', r);
  r = await call('GET', 'products?id=1&start=2027-01-10&end=2027-01-15');
  ok(r.j.available === 4 && r.j.units === undefined && r.j.days === 5 && r.j.rentalFee === 1750000, 'A7 IV: còn 4 máy, 5 ngày, 1.750.000đ', r.j);

  r = await call('POST', 'orders', { items: [{ productId: 1, qty: 5, start: '2027-01-10', end: '2027-01-15' }] }, cus);
  ok(r.s === 409, 'không cho đặt quá số máy trống', r);
  r = await call('POST', 'orders', { items: [{ productId: 1, qty: 1, start: '2027-01-10', end: '2027-01-15' }] });
  ok(r.s === 401, 'chưa đăng nhập không đặt được', r);
  r = await call('POST', 'orders', { items: [{ productId: 1, qty: 4, start: '2027-01-10', end: '2027-01-15' }, { productId: 5, qty: 1, start: '2027-01-10', end: '2027-01-13' }], deliveryMethod: 'DELIVERY', deliveryAddress: '1 Lê Lợi' }, cus);
  ok(r.s === 200 && Number(r.j.total_amount) === 4 * 1750000 + 3 * 260000 + 50000 && Number(r.j.deposit_amount) === 4 * 22750000 + 23900000, 'tạo đơn: thuê 7.780.000 + ship 50.000, cọc 114.900.000', r.j);
  const oid = r.j.rental_order_id;
  r = await call('GET', 'products?id=1&start=2027-01-12&end=2027-01-20');
  ok(r.j.available === 0, 'đặt xong thì A7 IV hết máy trong khoảng trùng', r.j);
  r = await call('GET', 'products?id=1&month=2027-01');
  ok(r.j.length === 31 && r.j.find(x => x.day === '2027-01-12').n === 0 && r.j.find(x => x.day === '2027-01-20').n === 4, 'lịch tháng: ngày 12 hết máy, ngày 20 còn 4', r.j);
  r = await call('GET', 'products');
  ok(r.j.find(p => p.product_id === 1).units === 4, 'danh sách có số máy khai thác', r.j);
  r = await call('GET', 'orders', null, cus);
  ok(r.j.length === 1 && r.j[0].details.length === 5 && r.j[0].email === 'khach@rentmate.vn', 'danh sách đơn kèm chi tiết và email khách', r.j);

  r = await call('PATCH', 'orders?id=' + oid, { status: 'CONFIRMED' }, cus);
  ok(r.s === 409 || r.s === 403, 'khách không tự xác nhận đơn', r);
  // CCCD bắt buộc trước khi thanh toán
  const JPG = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  r = await call('POST', 'payments', { orderId: oid, method: 'VNPAY' }, cus);
  ok(r.s === 409, 'chưa có CCCD thì chưa thanh toán được', r);
  r = await call('PATCH', 'orders?id=' + oid, { idCard: { front: 'data:image/png;base64,AAAA', back: JPG } }, cus);
  ok(r.s === 400, 'chặn ảnh CCCD không phải JPEG', r);
  r = await call('PATCH', 'orders?id=' + oid, { idCard: { front: JPG, back: JPG } }, other);
  ok(r.s === 404, 'khách khác không gửi CCCD vào đơn người khác được', r);
  r = await call('PATCH', 'orders?id=' + oid, { idCard: { front: JPG, back: JPG } }, cus);
  ok(r.s === 200, 'khách gửi ảnh CCCD hai mặt', r);
  r = await call('GET', 'orders?id=' + oid + '&idcard=1', null, other);
  ok(r.s === 404, 'khách khác không xem được CCCD', r);
  r = await call('GET', 'orders?id=' + oid + '&idcard=1', null, staff);
  ok(r.s === 200 && r.j.front_image === JPG && r.j.back_image === JPG, 'nhân viên xem được CCCD', r);
  r = await call('POST', 'payments', { orderId: oid, method: 'VNPAY' }, cus);
  ok(r.s === 200 && Number(r.j.amount) === 7830000 + 114900000, 'tạo thanh toán 122.730.000', r.j);
  const pid = r.j.payment_id;
  r = await call('PATCH', 'payments?id=' + pid, { status: 'SUCCESS' }, cus);
  ok(r.s === 200 && r.j.paid_at && r.j.transaction_code, 'thanh toán thành công (mock)', r.j);
  r = await call('PATCH', 'payments?id=' + pid, { status: 'SUCCESS' }, cus);
  ok(r.s === 409, 'không xử lý thanh toán hai lần', r);

  r = await call('GET', 'orders?id=' + oid, null, cus);
  ok(r.j.status === 'PAID' && r.j.details.length === 5, 'đơn PAID, 5 dòng thiết bị', r.j);
  const d = r.j.details.filter(x => x.product_id === 1);
  r = await call('GET', 'products?id=1&start=2027-01-10&end=2027-01-15&assets=1', null, cus);
  ok(r.s === 403, 'khách không xem được danh sách máy', r);
  r = await call('GET', 'products?id=1&start=2027-01-10&end=2027-01-15&assets=1', null, staff);
  ok(r.j.length === 4, 'nhân viên thấy 4 máy A7 IV trống', r.j);
  r = await call('PATCH', 'orders?id=' + oid, { status: 'CONFIRMED' }, staff);
  ok(r.j.status === 'CONFIRMED', 'nhân viên xác nhận đơn', r);
  r = await call('PATCH', 'orders?id=' + oid, { status: 'PREPARING' }, staff);
  ok(r.s === 409, 'chưa gán đủ máy thì chưa chuẩn bị được', r);
  await call('PATCH', 'orders?id=' + oid, { detailId: d[0].rental_detail_id, assetId: 1 }, staff);
  r = await call('PATCH', 'orders?id=' + oid, { detailId: d[1].rental_detail_id, assetId: 1 }, staff);
  ok(r.s === 409, 'chặn gán một máy cho hai dòng trùng lịch', r);
  r = await call('PATCH', 'orders?id=' + oid, { detailId: d[1].rental_detail_id, assetId: 6 }, staff);
  ok(r.s === 400, 'chặn gán máy khác sản phẩm', r);
  for (const [k, a] of [[1, 2], [2, 3], [3, 4]]) await call('PATCH', 'orders?id=' + oid, { detailId: d[k].rental_detail_id, assetId: a }, staff);
  const rode = (await call('GET', 'orders?id=' + oid, null, staff)).j.details.find(x => x.product_id === 5);
  await call('PATCH', 'orders?id=' + oid, { detailId: rode.rental_detail_id, assetId: 13 }, staff);
  await call('PATCH', 'orders?id=' + oid, { status: 'PREPARING' }, staff);
  r = await call('PATCH', 'orders?id=' + oid, { status: 'COMPLETED' }, staff);
  ok(r.s === 409, 'không nhảy cóc trạng thái', r);
  r = await call('PATCH', 'orders?id=' + oid, { status: 'RENTING' }, staff);
  ok(r.j.status === 'RENTING', 'đơn chuyển sang Đã bàn giao', r);
  ok((await db.query(`SELECT availability_status s FROM assets WHERE asset_id=1`)).rows[0].s === 'RENTED', 'máy chuyển sang RENTED');
  // đối soát & hoàn cọc
  r = await call('PATCH', 'orders?id=' + oid, { status: 'COMPLETED' }, staff);
  ok(r.s === 409, 'chưa hoàn cọc thì chưa hoàn thành đơn được', r);
  r = await call('PATCH', 'orders?id=' + oid, { settlement: { lateMinutes: 0 } }, cus);
  ok(r.s === 403, 'khách không tự đối soát', r);
  r = await call('PATCH', 'orders?id=' + oid, { settlement: { lateMinutes: 0, damageFee: 1000000 } }, staff);
  ok(r.s === 400, 'phí hư hỏng phải có lý do', r);
  r = await call('PATCH', 'orders?id=' + oid, { settlement: { lateMinutes: 150, damageFee: 1000000, reason: 'Trầy thân máy' } }, staff);
  // trễ 150 phút = 50% giá ngày mỗi máy: 4 × 175.000 + 130.000 = 830.000
  ok(r.s === 200 && Number(r.j.late_fee) === 830000 && Number(r.j.refund_amount) === 114900000 - 830000 - 1000000 && r.j.status === 'REFUND_PENDING',
    'đối soát: phí trễ 830.000, hoàn 113.070.000, chờ hoàn tiền', r.j);
  r = await call('PATCH', 'orders?id=' + oid, { settlement: { lateMinutes: 0 } }, staff);
  ok(r.s === 409, 'không đối soát một đơn hai lần', r);
  r = await call('PATCH', 'orders?id=' + oid, { refundStatus: 'AWAITING_PAYMENT' }, staff);
  ok(r.s === 409, 'chặn chuyển trạng thái hoàn cọc sai', r);
  r = await call('PATCH', 'orders?id=' + oid, { refundStatus: 'COMPLETED' }, staff);
  ok(r.s === 200 && r.j.status === 'COMPLETED' && r.j.completed_at, 'hoàn tiền xong', r.j);
  r = await call('GET', 'orders', null, cus);
  ok(Number(r.j[0].refund?.refund_amount) === 113070000, 'khách thấy số tiền hoàn cọc trong đơn', r.j[0].refund);
  r = await call('PATCH', 'orders?id=' + oid, { status: 'COMPLETED' }, staff);
  ok(r.j.status === 'COMPLETED', 'nhận lại máy: đơn Hoàn thành', r);
  ok((await db.query(`SELECT availability_status s FROM assets WHERE asset_id=1`)).rows[0].s === 'AVAILABLE', 'máy trống lại sau khi hoàn thành');

  // giữ chỗ hết hạn
  r = await call('POST', 'orders', { items: [{ productId: 4, qty: 1, start: '2027-02-01', end: '2027-02-03' }] }, cus);
  await call('PATCH', 'orders?id=' + r.j.rental_order_id, { idCard: { front: JPG, back: JPG } }, cus);
  await db.query(`UPDATE rental_orders SET created_at = now() - interval '20 minutes' WHERE rental_order_id = $1`, [r.j.rental_order_id]);
  const r2 = await call('POST', 'payments', { orderId: r.j.rental_order_id, method: 'MOMO' }, cus);
  ok(r2.s === 409, 'quá 15 phút không thanh toán được', r2);
  r = await call('GET', 'products?id=4&start=2027-02-01&end=2027-02-03');
  ok(r.j.available === 3, 'hết giữ chỗ thì máy được trả lại', r.j);
  r = await call('GET', 'orders', null, 'abc.def');
  ok(r.s === 401, 'token giả bị từ chối', r);
} finally {
  console.log(`${n} passed`); app.kill(); await sock.stop(); process.exit();
}
