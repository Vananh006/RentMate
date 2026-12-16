-- Dữ liệu mẫu khớp với prototype trên web. Mật khẩu của cả 3 tài khoản mẫu: 123456
INSERT INTO users (full_name, email, phone, password_hash, role) VALUES
  ('Nguyễn Văn An', 'an@example.com',    '0901234567', 'scrypt$7a6d2db759bb7f98da01214b57cc01e7$64807c432f44dc0c92e6cb197992a36702fb431f59d5e2683b254e6e07c498b5', 'CUSTOMER'),
  ('Lê Hoa',        'staff@rentmate.vn', '0907654321', 'scrypt$7a6d2db759bb7f98da01214b57cc01e7$64807c432f44dc0c92e6cb197992a36702fb431f59d5e2683b254e6e07c498b5', 'STAFF'),
  ('Quản trị viên', 'admin@rentmate.vn', '0900000000', 'scrypt$7a6d2db759bb7f98da01214b57cc01e7$64807c432f44dc0c92e6cb197992a36702fb431f59d5e2683b254e6e07c498b5', 'ADMIN');

INSERT INTO products (product_name, category, brand, daily_price, deposit_amount) VALUES
  ('Sony A7 IV',            'Máy ảnh', 'Sony',  450000,  8000000),
  ('Canon EOS R6 Mark II',  'Máy ảnh', 'Canon', 500000,  9000000),
  ('DJI Mavic 3',           'Flycam',  'DJI',   600000, 15000000),
  ('Sony FE 24-70mm GM II', 'Ống kính','Sony',  300000,  6000000),
  ('DJI RS 3',              'Gimbal',  'DJI',   200000,  4000000),
  ('Rode Wireless GO II',   'Âm thanh','Rode',  150000,  2000000);

INSERT INTO assets (product_id, serial_number, condition_status, availability_status) VALUES
  (1,'SN-A7IV-001','GOOD','AVAILABLE'), (1,'SN-A7IV-002','GOOD','AVAILABLE'), (1,'SN-A7IV-003','FAIR','MAINTENANCE'),
  (2,'SN-R6M2-001','NEW','AVAILABLE'),  (2,'SN-R6M2-002','GOOD','AVAILABLE'),
  (3,'SN-MAV3-001','GOOD','AVAILABLE'),
  (4,'SN-GM2470-001','GOOD','AVAILABLE'),
  (5,'SN-RS3-001','GOOD','AVAILABLE'),
  (6,'SN-RODE-001','NEW','AVAILABLE'),  (6,'SN-RODE-002','NEW','AVAILABLE');
