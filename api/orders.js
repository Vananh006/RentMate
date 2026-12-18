// GET   /api/orders               → đơn của tôi (nhân viên: tất cả, lọc ?status=)
// GET   /api/orders?id=           → chi tiết đơn + thiết bị + thanh toán
// POST  /api/orders               → tạo đơn { items:[{productId, qty, start, end}], deliveryMethod, deliveryAddress, note }
// GET   /api/orders?id=&idcard=1  → ảnh CCCD của đơn (chủ đơn hoặc nhân viên)
// PATCH /api/orders?id=           → { idCard: { front, back } } khách gửi ảnh CCCD trước khi thanh toán
// PATCH /api/orders?id=           → { status } đổi trạng thái (… → PREPARING → RENTING "Đã bàn giao" → COMPLETED "Hoàn thành")  |  { detailId, assetId } gán thiết bị (nhân viên)
import { q, tx } from '../lib/db.js';
import { handler, fail, auth, isStaff } from '../lib/http.js';
import { rentalDays } from './products.js';

const SHIP_FEE = 50000;   // phí giao tận nơi, cộng vào total_amount

// Luồng trạng thái hợp lệ của đơn.
// RENTING = Đã bàn giao (khách đã cầm máy), COMPLETED = Hoàn thành (đã nhận lại máy).
// DELIVERED và RETURNED vẫn còn trong kiểu enum nhưng không dùng nữa.
const NEXT = {
  PENDING_PAYMENT: ['PAID', 'CANCELLED'],
  PAID: ['CONFIRMED', 'CANCELLED'],
  CONFIRMED: ['PREPARING', 'CANCELLED'],
  PREPARING: ['RENTING'],
  RENTING: ['COMPLETED'],
};

async function loadOrder(run, id, user) {
  const [o] = await run('SELECT * FROM rental_orders WHERE rental_order_id = $1', [id]);
  if (!o || (!isStaff(user) && o.customer_id !== user.id)) fail(404, 'Không tìm thấy đơn thuê');
  return o;
}

export default handler({
  async GET(req) {
    const user = auth(req);
    const { id, status } = req.query;
    if (!id) {
      return q(`SELECT o.*, u.full_name, u.email, u.phone,
                  (SELECT json_agg(json_build_object('detail_id', d.rental_detail_id, 'product_id', d.product_id,
                            'asset_id', d.asset_id, 'serial', a.serial_number, 'price', d.rental_price,
                            'deposit', d.deposit_amount, 'subtotal', d.subtotal, 'status', d.status,
                            'start', d.rental_start_date, 'end', d.rental_end_date) ORDER BY d.rental_detail_id)
                   FROM rental_order_details d LEFT JOIN assets a USING (asset_id)
                   WHERE d.rental_order_id = o.rental_order_id) AS details,
                  (SELECT max(paid_at) FROM payments p
                   WHERE p.rental_order_id = o.rental_order_id AND p.payment_status = 'SUCCESS') AS paid_at,
                  (SELECT uploaded_at FROM order_id_cards c WHERE c.rental_order_id = o.rental_order_id) AS id_card_at
                FROM rental_orders o JOIN users u ON u.user_id = o.customer_id
                WHERE ($1::int IS NULL OR o.customer_id = $1) AND ($2::order_status IS NULL OR o.status = $2)
                ORDER BY o.created_at DESC LIMIT 200`,
        [isStaff(user) ? null : user.id, status || null]);
    }
    const order = await loadOrder(q, id, user);
    if (req.query.idcard) {
      const [c] = await q('SELECT front_image, back_image, uploaded_at FROM order_id_cards WHERE rental_order_id = $1', [id]);
      if (!c) fail(404, 'Đơn chưa có ảnh CCCD');
      return c;
    }
    order.details = await q(`SELECT d.*, p.product_name, a.serial_number FROM rental_order_details d
                             JOIN products p USING (product_id) LEFT JOIN assets a USING (asset_id)
                             WHERE d.rental_order_id = $1 ORDER BY d.rental_detail_id`, [id]);
    order.payments = await q('SELECT * FROM payments WHERE rental_order_id = $1 ORDER BY created_at', [id]);
    return order;
  },

  async POST(req) {
    const user = auth(req);
    const { items, deliveryMethod = 'PICKUP', deliveryAddress, note } = req.body || {};
    if (!Array.isArray(items) || !items.length || items.length > 20) fail(400, 'Giỏ thuê trống hoặc quá nhiều dòng');
    if (deliveryMethod === 'DELIVERY' && !String(deliveryAddress || '').trim()) fail(400, 'Vui lòng nhập địa chỉ giao');
    const today = new Date(); today.setUTCHours(0, 0, 0, 0);
    for (const it of items) {
      if (!Number.isInteger(it.qty) || it.qty < 1 || it.qty > 10) fail(400, 'Số lượng phải từ 1 đến 10');
      const s = new Date(it.start), e = new Date(it.end);
      if (isNaN(s) || isNaN(e) || !(e > s)) fail(400, 'Ngày trả phải sau ngày nhận');
      if (s < today) fail(400, 'Ngày nhận không được ở quá khứ');
    }

    return tx(async run => {
      const [o] = await run(
        `INSERT INTO rental_orders (customer_id, delivery_method, delivery_address, note) VALUES ($1, $2, $3, $4) RETURNING *`,
        [user.id, deliveryMethod, deliveryMethod === 'DELIVERY' ? deliveryAddress.trim() : null, note || null]);
      let total = 0, deposit = 0;
      for (const it of items) {
        // Khoá dòng sản phẩm để hai người đặt cùng lúc không vượt quá số máy
        const [p] = await run(`SELECT * FROM products WHERE product_id = $1 AND status = 'ACTIVE' FOR UPDATE`, [it.productId]);
        if (!p) fail(404, 'Sản phẩm không tồn tại hoặc ngừng kinh doanh');
        const [{ n }] = await run('SELECT available_qty($1, $2, $3) AS n', [p.product_id, it.start, it.end]);
        if (n < it.qty) fail(409, `${p.product_name} chỉ còn ${Math.max(0, n)} sản phẩm trống trong thời gian này`);
        const sub = Number(p.daily_price) * rentalDays(it.start, it.end);
        for (let i = 0; i < it.qty; i++) {   // mỗi máy là một dòng chi tiết (gán thiết bị sau)
          await run(`INSERT INTO rental_order_details
                       (rental_order_id, product_id, rental_price, rental_start_date, rental_end_date, deposit_amount, subtotal)
                     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
            [o.rental_order_id, p.product_id, p.daily_price, it.start, it.end, p.deposit_amount, sub]);
          total += sub; deposit += Number(p.deposit_amount);
        }
      }
      if (deliveryMethod === 'DELIVERY') total += SHIP_FEE;
      const [done] = await run(`UPDATE rental_orders SET total_amount = $2, deposit_amount = $3 WHERE rental_order_id = $1 RETURNING *`,
        [o.rental_order_id, total, deposit]);
      return done;
    });
  },

  async PATCH(req) {
    const user = auth(req);
    const { status, detailId, assetId, idCard } = req.body || {};

    return tx(async run => {
      const o = await loadOrder(run, req.query.id, user);

      if (idCard) {   // khách gửi ảnh CCCD (mặt trước + mặt sau) trước khi thanh toán
        if (o.customer_id !== user.id) fail(403, 'Chỉ chủ đơn được gửi ảnh CCCD');
        if (o.status !== 'PENDING_PAYMENT') fail(409, 'Đơn đã thanh toán, không đổi ảnh CCCD được');
        const okImg = x => typeof x === 'string' && x.startsWith('data:image/jpeg;base64,') && x.length <= 1500000;
        if (!okImg(idCard.front) || !okImg(idCard.back)) fail(400, 'Cần ảnh JPEG mặt trước và mặt sau CCCD, mỗi ảnh tối đa khoảng 1 MB');
        await run(`INSERT INTO order_id_cards (rental_order_id, front_image, back_image) VALUES ($1, $2, $3)
                   ON CONFLICT (rental_order_id) DO UPDATE SET front_image = $2, back_image = $3, uploaded_at = now()`,
          [o.rental_order_id, idCard.front, idCard.back]);
        return { ok: true };
      }

      if (detailId) {   // gán thiết bị cho một dòng đơn
        if (!isStaff(user)) fail(403, 'Chỉ nhân viên được gán thiết bị');
        if (!['PAID', 'CONFIRMED', 'PREPARING'].includes(o.status)) fail(409, 'Đơn chưa thanh toán hoặc đã bàn giao');
        const [d] = await run('SELECT * FROM rental_order_details WHERE rental_detail_id = $1 AND rental_order_id = $2', [detailId, o.rental_order_id]);
        if (!d) fail(404, 'Không tìm thấy dòng đơn');
        const [a] = await run('SELECT * FROM assets WHERE asset_id = $1 FOR UPDATE', [assetId]);
        if (!a || a.product_id !== d.product_id) fail(400, 'Thiết bị không thuộc sản phẩm của dòng đơn');
        if (['MAINTENANCE', 'RETIRED'].includes(a.availability_status)) fail(409, 'Thiết bị đang bảo trì hoặc đã thanh lý');
        await run(`UPDATE rental_order_details SET asset_id = $2, status = 'ASSET_ASSIGNED' WHERE rental_detail_id = $1`, [detailId, assetId]);
        await run(`UPDATE assets SET availability_status = 'RESERVED', updated_at = now() WHERE asset_id = $1 AND availability_status = 'AVAILABLE'`, [assetId]);
        return { ok: true };
      }

      if (!(NEXT[o.status] || []).includes(status)) fail(409, `Không thể chuyển đơn từ ${o.status} sang ${status}`);
      if (!isStaff(user) && !(status === 'CANCELLED' && o.status === 'PENDING_PAYMENT')) fail(403, 'Bạn chỉ được huỷ đơn chưa thanh toán');
      if (status === 'PAID') fail(409, 'Đơn chuyển sang PAID khi thanh toán thành công');
      if (status === 'PREPARING') {
        const [{ n }] = await run('SELECT count(*)::int AS n FROM rental_order_details WHERE rental_order_id = $1 AND asset_id IS NULL', [o.rental_order_id]);
        if (n) fail(409, `Còn ${n} dòng chưa gán thiết bị`);
      }

      // Đồng bộ trạng thái dòng đơn và thiết bị
      const sync = { CANCELLED: ['CANCELLED', 'AVAILABLE'], RENTING: ['RENTING', 'RENTED'], COMPLETED: ['RETURNED', 'AVAILABLE'] }[status];
      if (sync) {
        await run('UPDATE rental_order_details SET status = $2 WHERE rental_order_id = $1', [o.rental_order_id, sync[0]]);
        await run(`UPDATE assets SET availability_status = $2, updated_at = now()
                   WHERE asset_id IN (SELECT asset_id FROM rental_order_details WHERE rental_order_id = $1)
                     AND availability_status IN ('RESERVED','RENTED','AVAILABLE')`, [o.rental_order_id, sync[1]]);
      }
      const [done] = await run('UPDATE rental_orders SET status = $2, updated_at = now() WHERE rental_order_id = $1 RETURNING *', [o.rental_order_id, status]);
      return done;
    });
  },
});
