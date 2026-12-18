# RentMate

Website cho thuê thiết bị quay chụp. Giao diện nằm trong `index.html`, backend là các hàm Node trong `api/` chạy trên Vercel, cơ sở dữ liệu PostgreSQL nằm trong `database/`.

## API

| Phương thức | Đường dẫn | Việc |
|---|---|---|
| POST | `/api/auth` | `{action:'register', fullName, email, phone, password}` hoặc `{action:'login', email, password}` → `{token, user}` |
| GET | `/api/products?q=&category=` | Danh sách sản phẩm |
| GET | `/api/products?id=&start=&end=` | Chi tiết, số máy trống, tiền thuê |
| GET | `/api/products?id=&start=&end=&assets=1` | (Nhân viên) máy cụ thể còn trống |
| GET | `/api/orders` · `/api/orders?id=` | Đơn của tôi / chi tiết đơn |
| POST | `/api/orders` | Tạo đơn `{items:[{productId, qty, start, end}], deliveryMethod, deliveryAddress, note}` |
| PATCH | `/api/orders?id=` | `{status}` đổi trạng thái, hoặc `{detailId, assetId}` gán máy (nhân viên) |
| POST | `/api/payments` | Tạo thanh toán `{orderId, method}` |
| PATCH | `/api/payments?id=` | Kết quả thanh toán `{status: SUCCESS / FAILED / CANCELLED}` |

Các API cần đăng nhập thì gửi header `Authorization: Bearer <token>`.

## Cài cơ sở dữ liệu trên Vercel

1. Vercel → project RentMate → **Storage** → **Create Database** → chọn **Neon** (Postgres) → nối với project. Vercel tự thêm biến `DATABASE_URL`.
2. Mở **SQL Editor** của Neon, dán và chạy `database/schema.sql`, rồi `database/seed.sql`.
3. Vercel → **Settings → Environment Variables**, thêm:
   - `JWT_SECRET` = một chuỗi ngẫu nhiên dài (ví dụ kết quả lệnh `node -e "console.log(crypto.randomBytes(32).toString('hex'))"`)
   - `PAYMENT_MOCK` = `1` (cho phép giả lập thanh toán khi chưa có cổng VNPAY/MoMo thật)
4. **Redeploy**.

### Nạp lại dữ liệu (khi schema.sql hoặc seed.sql thay đổi)

Lệnh sau **xoá toàn bộ bảng và dữ liệu** (kể cả đơn thuê, tài khoản đã đăng ký) rồi tạo lại từ đầu. Chạy trong SQL Editor của Neon:

```sql
DROP SCHEMA public CASCADE;
CREATE SCHEMA public;
```

Sau đó chạy lại `database/schema.sql` rồi `database/seed.sql`.

Tài khoản mẫu (mật khẩu `123456`): `khach@rentmate.vn` (khách), `staff@rentmate.vn` (nhân viên), `admin@rentmate.vn` (quản trị).

## Chạy trên máy

```
npm install
npm test        # kiểm thử API với Postgres giả lập, không cần cài Postgres
```
