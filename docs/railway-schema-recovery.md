# Khôi phục Backend Railway sau lỗi thiếu logo_url

## Kiểm tra trước khi deploy

Sao lưu PostgreSQL theo quy trình vận hành hiện có. Dùng kết nối PostgreSQL được cấp quyền để chạy các truy vấn chỉ đọc dưới đây trên đúng database mà Backend sử dụng.

```sql
SELECT current_database(), current_schema(), current_user;
SELECT table_schema, table_name
FROM information_schema.tables
WHERE table_name = 'flyway_schema_history';
SELECT table_schema, column_name, data_type, character_maximum_length, is_nullable
FROM information_schema.columns
WHERE table_name = 'operator_profiles' AND column_name = 'logo_url';
```

Nếu history ở schema hiện tại, kiểm tra tiếp. Nếu ở schema khác, dùng tên schema đã xác minh để định danh bảng.

```sql
SELECT installed_rank, version, description, success
FROM flyway_schema_history
ORDER BY installed_rank;
```

Xác nhận bản sao lưu và lịch sử hợp lệ. Nếu V22 đã thành công và V23 chưa có, V23 sẽ thêm cột nullable. Nếu V23 đã thành công nhưng cột thiếu, dừng triển khai và điều tra schema/database và sai lệch lịch sử. Nếu thiếu history hoặc có bản ghi lỗi, dừng để đối chiếu schema và lập phương án riêng. Không tự chạy repair, baseline hoặc clean.

Nếu còn migration trước V23, đọc từng migration đang chờ trước khi bật Flyway. V21 và V22 có cập nhật giá trạm, một số phiên bản cũ có lệnh DROP. Không chạy chúng trên production khi chưa xác minh tác động và phê duyệt.

## Railway

Sau khi xác nhận chỉ còn V23 đang chờ, đặt `FLYWAY_ENABLED=true` cho service Backend. Kiểm tra và gỡ giá trị xung đột của `SPRING_FLYWAY_ENABLED` nếu có. Giữ `spring.flyway.baseline-on-migrate=false` và `spring.jpa.hibernate.ddl-auto=validate`. Xác nhận `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USERNAME`, `DB_PASSWORD` trỏ đúng database và role có quyền ALTER. Không chia sẻ giá trị mật khẩu hoặc khóa JWT.

Redeploy và theo dõi log. Flyway phải báo áp dụng V23 hoặc database đã ở V23, sau đó JPA khởi tạo và Tomcat bắt đầu lắng nghe. Build thành công chưa chứng minh container đã sẵn sàng.

## Xác nhận dịch vụ

Kiểm tra URL public thực tế trong Railway Networking bằng GET `/api/public/blog-posts` nếu endpoint public được bật. Với JWT, đăng nhập Mobile rồi thực hiện refresh bằng refresh token hợp lệ. Không ghi token vào log. HTTP 401 với token hết hạn hoặc sai có thể là phản hồi hợp lệ; HTTP 502 cần kiểm tra proxy và log Backend.

Trên Vercel, xác nhận `WEB_BACKEND_API_URL` trỏ tới URL public của Backend có hậu tố `/api`. Nếu Website vẫn lỗi, xem Runtime Logs và phản hồi BFF để xác định nguyên nhân riêng. Kiểm tra thêm URL domain hiện tại và cấu hình origin xác thực.
