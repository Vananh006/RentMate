-- Ảnh CCCD khách gửi lúc thanh toán (thiết bị giá trị lớn nên cần xác minh danh tính).
-- Chạy một lần trên database đã có dữ liệu; schema.sql đã có sẵn bảng này cho database mới.
CREATE TABLE IF NOT EXISTS order_id_cards (
  rental_order_id INT PRIMARY KEY REFERENCES rental_orders(rental_order_id) ON DELETE CASCADE,
  -- ảnh JPEG đã nén ở trình duyệt, lưu dạng data URL, tối đa ~1,5 MB mỗi mặt
  front_image TEXT NOT NULL CHECK (front_image LIKE 'data:image/jpeg;base64,%' AND length(front_image) <= 1500000),
  back_image  TEXT NOT NULL CHECK (back_image  LIKE 'data:image/jpeg;base64,%' AND length(back_image)  <= 1500000),
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
