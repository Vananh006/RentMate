-- Thêm bảng đối soát & hoàn cọc cho database đã có dữ liệu (giống đoạn trong schema.sql)
DO $$ BEGIN
  CREATE TYPE refund_status AS ENUM ('REFUND_PENDING','AWAITING_PAYMENT','TRANSACTION_REVIEW','COMPLETED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS deposit_refunds (
  rental_order_id INT PRIMARY KEY REFERENCES rental_orders(rental_order_id) ON DELETE CASCADE,
  processed_by    INT NOT NULL REFERENCES users(user_id),
  deposit_amount  NUMERIC(12,0) NOT NULL CHECK (deposit_amount >= 0),
  late_minutes    INT NOT NULL DEFAULT 0 CHECK (late_minutes >= 0),
  late_fee        NUMERIC(12,0) NOT NULL DEFAULT 0 CHECK (late_fee >= 0),
  damage_fee      NUMERIC(12,0) NOT NULL DEFAULT 0 CHECK (damage_fee >= 0),
  reason          TEXT,
  refund_amount   NUMERIC(12,0) GENERATED ALWAYS AS (deposit_amount - late_fee - damage_fee) STORED,
  status          refund_status NOT NULL,
  completed_at    TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (damage_fee = 0 OR coalesce(btrim(reason), '') <> ''),
  CHECK (status <> 'COMPLETED' OR completed_at IS NOT NULL)
);
