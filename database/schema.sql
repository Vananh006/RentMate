-- RentMate – CSDL cho WF1: Đặt thuê thiết bị (theo class diagram)
-- PostgreSQL 14+ (chạy được trên Neon / Supabase / Vercel Postgres)

CREATE EXTENSION IF NOT EXISTS btree_gist;  -- dùng cho ràng buộc chống trùng lịch thiết bị

-- ===== Enumerations =====
CREATE TYPE user_role           AS ENUM ('CUSTOMER','STAFF','ADMIN');
CREATE TYPE user_status         AS ENUM ('ACTIVE','INACTIVE','SUSPENDED');
CREATE TYPE product_status      AS ENUM ('ACTIVE','INACTIVE','DISCONTINUED');
CREATE TYPE order_status        AS ENUM ('PENDING_PAYMENT','PAID','CONFIRMED','PREPARING','DELIVERED','RENTING','RETURNED','COMPLETED','CANCELLED');
CREATE TYPE detail_status       AS ENUM ('PENDING','ASSET_ASSIGNED','RENTING','RETURNED','CANCELLED');
CREATE TYPE delivery_method     AS ENUM ('PICKUP','DELIVERY');
CREATE TYPE condition_status    AS ENUM ('NEW','GOOD','FAIR','DAMAGED','LOST');
CREATE TYPE availability_status AS ENUM ('AVAILABLE','RESERVED','RENTED','MAINTENANCE','RETIRED');
CREATE TYPE payment_type        AS ENUM ('RENTAL_FEE','DEPOSIT','FULL');
CREATE TYPE payment_method      AS ENUM ('VNPAY','MOMO','BANK_TRANSFER','CASH');
CREATE TYPE payment_status      AS ENUM ('PENDING','SUCCESS','FAILED','CANCELLED');

-- ===== User =====
CREATE TABLE users (
  user_id       SERIAL PRIMARY KEY,
  full_name     VARCHAR(100) NOT NULL,
  email         VARCHAR(255) NOT NULL UNIQUE,
  phone         VARCHAR(20),
  password_hash VARCHAR(255) NOT NULL,
  role          user_role   NOT NULL DEFAULT 'CUSTOMER',
  status        user_status NOT NULL DEFAULT 'ACTIVE',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ===== Product (mẫu thiết bị) =====
CREATE TABLE products (
  product_id     SERIAL PRIMARY KEY,
  product_name   VARCHAR(150) NOT NULL,
  category       VARCHAR(50)  NOT NULL,
  brand          VARCHAR(50),
  description    TEXT,
  daily_price    NUMERIC(12,0) NOT NULL CHECK (daily_price > 0),
  deposit_amount NUMERIC(12,0) NOT NULL DEFAULT 0 CHECK (deposit_amount >= 0),
  status         product_status NOT NULL DEFAULT 'ACTIVE',
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ===== Asset (thiết bị vật lý) — Product 1 ── 0..* Asset =====
CREATE TABLE assets (
  asset_id            SERIAL PRIMARY KEY,
  product_id          INT NOT NULL REFERENCES products(product_id),
  serial_number       VARCHAR(50) NOT NULL UNIQUE,
  condition_status    condition_status    NOT NULL DEFAULT 'NEW',
  availability_status availability_status NOT NULL DEFAULT 'AVAILABLE',
  purchase_date       DATE,
  note                TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX ON assets (product_id, availability_status);

-- ===== RentalOrder — User 1 ── 0..* RentalOrder =====
CREATE TABLE rental_orders (
  rental_order_id  SERIAL PRIMARY KEY,
  customer_id      INT NOT NULL REFERENCES users(user_id),
  order_date       TIMESTAMPTZ NOT NULL DEFAULT now(),
  delivery_address VARCHAR(255),
  delivery_method  delivery_method NOT NULL DEFAULT 'PICKUP',
  status           order_status    NOT NULL DEFAULT 'PENDING_PAYMENT',
  total_amount     NUMERIC(12,0) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
  deposit_amount   NUMERIC(12,0) NOT NULL DEFAULT 0 CHECK (deposit_amount >= 0),
  note             TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  -- giao tận nơi thì bắt buộc có địa chỉ
  CHECK (delivery_method = 'PICKUP' OR delivery_address IS NOT NULL)
);
CREATE INDEX ON rental_orders (customer_id);

-- ===== RentalOrderDetail — RentalOrder 1 ◆── 1..* Detail; Detail 0..* ── 0..1 Asset =====
CREATE TABLE rental_order_details (
  rental_detail_id  SERIAL PRIMARY KEY,
  rental_order_id   INT NOT NULL REFERENCES rental_orders(rental_order_id) ON DELETE CASCADE,
  product_id        INT NOT NULL REFERENCES products(product_id),
  asset_id          INT REFERENCES assets(asset_id),          -- NULL cho tới khi nhân viên gán thiết bị
  rental_price      NUMERIC(12,0) NOT NULL CHECK (rental_price >= 0),  -- giá/ngày tại thời điểm đặt
  rental_start_date TIMESTAMPTZ NOT NULL,
  rental_end_date   TIMESTAMPTZ NOT NULL,
  deposit_amount    NUMERIC(12,0) NOT NULL DEFAULT 0 CHECK (deposit_amount >= 0),
  subtotal          NUMERIC(12,0) NOT NULL CHECK (subtotal >= 0),
  status            detail_status NOT NULL DEFAULT 'PENDING',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (rental_end_date > rental_start_date),
  CHECK (asset_id IS NOT NULL OR status IN ('PENDING','CANCELLED')),
  -- một thiết bị không thể được gán cho hai đơn trùng thời gian
  EXCLUDE USING gist (asset_id WITH =, tstzrange(rental_start_date, rental_end_date) WITH &&)
    WHERE (asset_id IS NOT NULL AND status NOT IN ('CANCELLED','RETURNED'))
);
CREATE INDEX ON rental_order_details (rental_order_id);
CREATE INDEX ON rental_order_details (product_id, rental_start_date, rental_end_date);

-- ===== Payment — RentalOrder 1 ── 0..* Payment =====
-- Ảnh CCCD khách gửi lúc thanh toán (thiết bị giá trị lớn nên cần xác minh danh tính)
CREATE TABLE order_id_cards (
  rental_order_id INT PRIMARY KEY REFERENCES rental_orders(rental_order_id) ON DELETE CASCADE,
  -- ảnh JPEG đã nén ở trình duyệt, lưu dạng data URL, tối đa ~1,5 MB mỗi mặt
  front_image TEXT NOT NULL CHECK (front_image LIKE 'data:image/jpeg;base64,%' AND length(front_image) <= 1500000),
  back_image  TEXT NOT NULL CHECK (back_image  LIKE 'data:image/jpeg;base64,%' AND length(back_image)  <= 1500000),
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE payments (
  payment_id       SERIAL PRIMARY KEY,
  rental_order_id  INT NOT NULL REFERENCES rental_orders(rental_order_id),
  payment_type     payment_type   NOT NULL DEFAULT 'FULL',
  amount           NUMERIC(12,0)  NOT NULL CHECK (amount > 0),
  payment_method   payment_method NOT NULL,
  transaction_code VARCHAR(100) UNIQUE,                       -- mã giao dịch từ VNPAY/MoMo
  payment_status   payment_status NOT NULL DEFAULT 'PENDING',
  paid_at          TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (payment_status <> 'SUCCESS' OR paid_at IS NOT NULL)
);
CREATE INDEX ON payments (rental_order_id);

-- ===== DepositRefund — RentalOrder 1 ── 0..1 hồ sơ đối soát & hoàn cọc (UC-012 / FR-007) =====
-- Chưa có dòng = đơn đang chờ đối soát. refund_amount âm nghĩa là khách phải trả thêm.
CREATE TYPE refund_status AS ENUM ('REFUND_PENDING','AWAITING_PAYMENT','TRANSACTION_REVIEW','COMPLETED');
CREATE TABLE deposit_refunds (
  rental_order_id INT PRIMARY KEY REFERENCES rental_orders(rental_order_id) ON DELETE CASCADE,
  processed_by    INT NOT NULL REFERENCES users(user_id),
  deposit_amount  NUMERIC(12,0) NOT NULL CHECK (deposit_amount >= 0),   -- tiền cọc đã thu
  late_minutes    INT NOT NULL DEFAULT 0 CHECK (late_minutes >= 0),
  late_fee        NUMERIC(12,0) NOT NULL DEFAULT 0 CHECK (late_fee >= 0),
  damage_fee      NUMERIC(12,0) NOT NULL DEFAULT 0 CHECK (damage_fee >= 0),
  reason          TEXT,
  refund_amount   NUMERIC(12,0) GENERATED ALWAYS AS (deposit_amount - late_fee - damage_fee) STORED,
  status          refund_status NOT NULL,
  completed_at    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (damage_fee = 0 OR coalesce(btrim(reason), '') <> ''),                 -- có phí hư hỏng thì phải ghi lý do
  CHECK (status <> 'COMPLETED' OR completed_at IS NOT NULL)
);

-- ===== checkAvailability(productId, start, end) =====
-- Số thiết bị còn trống = thiết bị không bảo trì/thanh lý − số dòng đơn (đã gán hoặc chưa) trùng lịch
CREATE FUNCTION available_qty(p_product INT, p_start TIMESTAMPTZ, p_end TIMESTAMPTZ) RETURNS INT
LANGUAGE sql STABLE AS $$
  SELECT (SELECT count(*) FROM assets
           WHERE product_id = p_product AND availability_status NOT IN ('MAINTENANCE','RETIRED'))
       - (SELECT count(*) FROM rental_order_details d JOIN rental_orders o USING (rental_order_id)
           WHERE d.product_id = p_product
             AND d.status NOT IN ('RETURNED','CANCELLED')
             AND o.status NOT IN ('CANCELLED','RETURNED','COMPLETED')
             -- đơn chờ thanh toán quá 15 phút thì hết giữ chỗ
             AND NOT (o.status = 'PENDING_PAYMENT' AND o.created_at < now() - interval '15 minutes')
             AND tstzrange(d.rental_start_date, d.rental_end_date) && tstzrange(p_start, p_end))::INT
$$;
