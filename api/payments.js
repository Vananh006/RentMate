// POST  /api/payments         → tạo phiên thanh toán { orderId, method }
// GET   /api/payments?id=     → xem thanh toán
// PATCH /api/payments?id=     → cập nhật kết quả { status: SUCCESS|FAILED|CANCELLED, transactionCode }
import { q, tx } from '../lib/db.js';
import { handler, fail, auth, isStaff } from '../lib/http.js';

const HOLD = "o.created_at > now() - interval '15 minutes'";

async function loadPayment(run, id, user) {
  const [p] = await run(`SELECT p.*, o.customer_id, o.status AS order_status, ${HOLD} AS in_hold
                         FROM payments p JOIN rental_orders o USING (rental_order_id) WHERE p.payment_id = $1`, [id]);
  if (!p || (!isStaff(user) && p.customer_id !== user.id)) fail(404, 'Không tìm thấy thanh toán');
  return p;
}

export default handler({
  async GET(req) {
    return loadPayment(q, req.query.id, auth(req));
  },

  async POST(req) {
    const user = auth(req);
    const { orderId, method } = req.body || {};
    const [o] = await q(`SELECT o.*, ${HOLD} AS in_hold FROM rental_orders o WHERE rental_order_id = $1`, [orderId]);
    if (!o || o.customer_id !== user.id) fail(404, 'Không tìm thấy đơn thuê');
    if (o.status !== 'PENDING_PAYMENT') fail(409, 'Đơn không ở trạng thái chờ thanh toán');
    if (!o.in_hold) fail(409, 'Đơn đã hết 15 phút giữ chỗ, vui lòng đặt lại');
    const [card] = await q('SELECT 1 FROM order_id_cards WHERE rental_order_id = $1', [orderId]);
    if (!card) fail(409, 'Vui lòng chụp ảnh CCCD mặt trước và mặt sau trước khi thanh toán');
    const [p] = await q(`INSERT INTO payments (rental_order_id, payment_type, amount, payment_method)
                         VALUES ($1, 'FULL', $2, $3) RETURNING *`,
      [o.rental_order_id, Number(o.total_amount) + Number(o.deposit_amount), method]);
    return p;
  },

  // Thật ra đây là chỗ cổng thanh toán (VNPAY/MoMo) gọi về.
  // ponytail: PAYMENT_MOCK=1 cho khách tự báo kết quả để demo; khi tích hợp cổng thật thì tắt và xác thực chữ ký callback.
  async PATCH(req) {
    const user = auth(req);
    if (!isStaff(user) && process.env.PAYMENT_MOCK !== '1') fail(403, 'Chỉ cổng thanh toán hoặc nhân viên được cập nhật');
    const { status, transactionCode } = req.body || {};
    if (!['SUCCESS', 'FAILED', 'CANCELLED'].includes(status)) fail(400, 'Trạng thái không hợp lệ');

    return tx(async run => {
      const p = await loadPayment(run, req.query.id, user);
      if (p.payment_status !== 'PENDING') fail(409, 'Thanh toán đã được xử lý');
      if (status === 'SUCCESS') {
        if (p.order_status !== 'PENDING_PAYMENT' || !p.in_hold) fail(409, 'Đơn đã hết thời gian giữ chỗ');
        await run(`UPDATE rental_orders SET status = 'PAID', updated_at = now() WHERE rental_order_id = $1`, [p.rental_order_id]);
      }
      const [done] = await run(
        `UPDATE payments SET payment_status = $2::payment_status, transaction_code = $3,
             paid_at = CASE WHEN $2::payment_status = 'SUCCESS' THEN now() END
         WHERE payment_id = $1 RETURNING *`,
        [p.payment_id, status, transactionCode || (status === 'SUCCESS' ? `MOCK-${p.payment_id}-${Date.now()}` : null)]);
      return done;
    });
  },
});
