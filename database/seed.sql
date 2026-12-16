-- Dữ liệu mẫu khớp với giao diện. Mật khẩu của cả 3 tài khoản mẫu: 123456
INSERT INTO users (full_name, email, phone, password_hash, role) VALUES
  ('Nguyễn Văn An', 'khach@rentmate.vn', '0901234567', 'scrypt$7a6d2db759bb7f98da01214b57cc01e7$64807c432f44dc0c92e6cb197992a36702fb431f59d5e2683b254e6e07c498b5', 'CUSTOMER'),
  ('Trần Minh',     'staff@rentmate.vn', '0911111111', 'scrypt$7a6d2db759bb7f98da01214b57cc01e7$64807c432f44dc0c92e6cb197992a36702fb431f59d5e2683b254e6e07c498b5', 'STAFF'),
  ('Lê Hoa',        'admin@rentmate.vn', '0922222222', 'scrypt$7a6d2db759bb7f98da01214b57cc01e7$64807c432f44dc0c92e6cb197992a36702fb431f59d5e2683b254e6e07c498b5', 'ADMIN');

-- category dùng đúng mã danh mục trên web (Camera, Lens, Drone, Audio, Lighting, Accessories)
-- description: các đặc điểm nổi bật, ngăn cách bằng " · "
INSERT INTO products (product_name, category, brand, description, daily_price, deposit_amount) VALUES
  ('Sony A7 IV',                  'Camera',      'Sony',    '33MP Full-frame · Quay 4K 60p · Chống rung 5 trục',    450000,  8000000),
  ('Canon EOS R6 Mark II',        'Camera',      'Canon',   '24MP Full-frame · 40fps · Lấy nét Dual Pixel II',      500000,  9000000),
  ('Sony FE 24-70mm f/2.8 GM II', 'Lens',        'Sony',    'Zoom đa dụng · f/2.8 · Nhẹ 695g',                      300000,  6000000),
  ('DJI Mavic 3 Pro',             'Drone',       'DJI',     '3 camera · Bay 43 phút · Hasselblad',                  900000, 15000000),
  ('Rode Wireless GO II',         'Audio',       'Rode',    '2 kênh · Phạm vi 200m · Ghi âm nội bộ',                150000,  2000000),
  ('Aputure 300d II',             'Lighting',    'Aputure', 'Daylight 5500K · Bowens mount · Điều khiển app',       350000,  5000000),
  ('DJI RS 3 Pro',                'Accessories', 'DJI',     'Tải 4.5kg · Khóa trục tự động · Màn OLED',             250000,  4000000),
  ('Canon RF 70-200mm f/2.8',     'Lens',        'Canon',   'Tele · Chống rung · Nhỏ gọn',                          350000,  7000000);

INSERT INTO assets (product_id, serial_number, condition_status, availability_status) VALUES
  (1,'SN-A7IV-001','GOOD','AVAILABLE'), (1,'SN-A7IV-002','GOOD','AVAILABLE'), (1,'SN-A7IV-003','FAIR','AVAILABLE'),
  (1,'SN-A7IV-004','GOOD','AVAILABLE'), (1,'SN-A7IV-005','DAMAGED','MAINTENANCE'),
  (2,'SN-R6II-001','NEW','AVAILABLE'),  (2,'SN-R6II-002','GOOD','AVAILABLE'),
  (3,'SN-GM2470-001','GOOD','AVAILABLE'), (3,'SN-GM2470-002','GOOD','AVAILABLE'), (3,'SN-GM2470-003','FAIR','AVAILABLE'),
  (4,'SN-MAV3-001','GOOD','AVAILABLE'), (4,'SN-MAV3-002','GOOD','AVAILABLE'),
  (5,'SN-RODE-001','NEW','AVAILABLE'), (5,'SN-RODE-002','NEW','AVAILABLE'), (5,'SN-RODE-003','GOOD','AVAILABLE'),
  (5,'SN-RODE-004','GOOD','AVAILABLE'), (5,'SN-RODE-005','GOOD','AVAILABLE'),
  (6,'SN-APT-001','GOOD','AVAILABLE'), (6,'SN-APT-002','GOOD','AVAILABLE'), (6,'SN-APT-003','FAIR','AVAILABLE'),
  (7,'SN-RS3-001','GOOD','AVAILABLE'), (7,'SN-RS3-002','GOOD','AVAILABLE'), (7,'SN-RS3-003','GOOD','AVAILABLE'),
  (8,'SN-RF70200-001','GOOD','AVAILABLE'), (8,'SN-RF70200-002','GOOD','AVAILABLE');
