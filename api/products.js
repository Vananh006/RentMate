// GET /api/products?q=&category=            → danh sách sản phẩm đang kinh doanh
// GET /api/products?id=&start=&end=         → chi tiết + số máy trống + tiền thuê
// GET /api/products?id=&month=YYYY-MM        → số máy trống từng ngày (lịch)
// GET /api/products?id=&start=&end=&assets=1 → (nhân viên) thiết bị cụ thể còn trống, ưu tiên máy ít lượt thuê
import { q } from '../lib/db.js';
import { handler, fail, auth } from '../lib/http.js';

export const rentalDays = (start, end) => Math.max(1, Math.ceil((new Date(end) - new Date(start)) / 864e5));

export default handler({
  async GET(req) {
    const { id, q: kw, category, start, end, assets, month } = req.query;

    if (!id) {
      return q(`SELECT product_id, product_name, category, brand, description, daily_price, deposit_amount,
                       (SELECT count(*) FROM assets a WHERE a.product_id = products.product_id
                          AND a.availability_status NOT IN ('MAINTENANCE','RETIRED'))::int AS units
                FROM products
                WHERE status = 'ACTIVE'
                  AND ($1::text IS NULL OR product_name ILIKE '%' || $1 || '%' OR brand ILIKE '%' || $1 || '%')
                  AND ($2::text IS NULL OR category = $2)
                ORDER BY product_id`, [kw || null, category || null]);
    }

    const [p] = await q('SELECT * FROM products WHERE product_id = $1', [id]);
    if (!p) fail(404, 'Không tìm thấy sản phẩm');
    if (month) {   // lịch khả dụng: số máy trống từng ngày trong tháng (YYYY-MM)
      if (!/^\d{4}-\d{2}$/.test(month)) fail(400, 'Tháng không hợp lệ');
      return q(`SELECT to_char(d, 'YYYY-MM-DD') AS day, available_qty($1, d, d + interval '1 day') AS n
                FROM generate_series($2::date, $2::date + interval '1 month' - interval '1 day', interval '1 day') d`,
        [id, month + '-01']);
    }
    if (!start || !end) return p;
    if (!(new Date(end) > new Date(start))) fail(400, 'Ngày trả phải sau ngày nhận');

    if (assets) {
      auth(req, ['STAFF', 'ADMIN']);
      return q(`SELECT a.asset_id, a.serial_number, a.condition_status, a.availability_status,
                       (SELECT count(*) FROM rental_order_details WHERE asset_id = a.asset_id)::int AS rent_count
                FROM assets a
                WHERE a.product_id = $1 AND a.availability_status NOT IN ('MAINTENANCE','RETIRED')
                  AND NOT EXISTS (SELECT 1 FROM rental_order_details d
                                  WHERE d.asset_id = a.asset_id AND d.status NOT IN ('CANCELLED','RETURNED')
                                    AND tstzrange(d.rental_start_date, d.rental_end_date) && tstzrange($2, $3))
                ORDER BY rent_count, a.serial_number`, [id, start, end]);
    }

    const [{ n }] = await q('SELECT available_qty($1, $2, $3) AS n', [id, start, end]);
    const days = rentalDays(start, end);
    return { ...p, available: Math.max(0, n), days, rentalFee: Number(p.daily_price) * days };
  },
});
