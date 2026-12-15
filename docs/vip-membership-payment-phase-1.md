# ChargeOps — VIP, hạn mức gợi ý và PayOS

## Kiến trúc và dữ liệu

Phase 1 bổ sung API Backend cho DRIVER và ADMIN. Gói FREE/VIP được xác định từ dữ liệu PostgreSQL. Spring Security tiếp tục cấp quyền theo role hiện có. Các controller dùng `ApiResponse` và JSON snake_case. Hai service nghiệp vụ dùng `JdbcClient` theo cách các repository hành trình hiện có truy vấn PostgreSQL. Các record Java ánh xạ trạng thái dữ liệu và kết quả API, phục vụ thao tác SQL ngắn, khóa hàng và `RETURNING`.

Migration `V19__driver_membership_and_payments.sql` nối tiếp V18.

| Đối tượng | Thay đổi |
| --- | --- |
| `driver_memberships` | Khóa chính và khóa ngoại `user_id → users.id`, bộ đếm FREE/VIP giới hạn 0–30, mốc reset, hạn VIP và timestamps. Backfill 30 lượt FREE cho DRIVER chưa xóa. |
| `membership_config` | Một bản ghi giá VIP nguyên dương. Giá demo 10.000 VNĐ. Đơn mới đọc giá hiện tại, đơn cũ giữ giá khi tạo. |
| `payment_orders` | Đơn có UUID, mã từ sequence, FK DRIVER, giá, định danh link, QR/URL, trạng thái, thời gian hết hạn, thanh toán, cấp VIP và kiểm tra gần nhất. |
| Index | Unique cho `order_code`, `payment_link_id` và mỗi DRIVER tối đa một đơn `CREATING/PENDING`. Index lịch sử theo user, trạng thái và thời gian tạo. |

Backfill neo chu kỳ 30 × 24 giờ ở `users.created_at`. Timestamp thiếu hoặc ở tương lai dùng thời điểm migration. Đăng ký mới tạo membership trong transaction của tài khoản. Tài khoản được thêm qua seed sau migration sẽ tự khởi tạo membership khi sử dụng lần đầu.

## Hạn mức gợi ý

Khi đọc membership, bắt đầu gợi ý, mua hoặc kích hoạt VIP, Backend kiểm tra mốc reset và hạn VIP. FREE trở về 30 ở chu kỳ kế tiếp. Quota từ các chu kỳ bị bỏ qua không cộng dồn. Hết hạn VIP đưa lượt VIP về 0 và giữ FREE. Driver hết lượt VIP vẫn giữ trạng thái VIP đến hết hạn.

Áp dụng tại `POST /api/v1/suggestions/stations` và `POST /api/v1/trips/{tripId}/suggest-stations`. Kiểm tra quyền sở hữu xe/hành trình, topK, tọa độ, hệ số, dữ liệu xe và chuẩn cổng trước khi giữ lượt. Tất cả kết quả nghiệp vụ trả về bình thường đều tính một lượt, kể cả không tìm được trạm, đi thẳng, thiếu tầm ban đầu hoặc nhiều điểm dừng. Lỗi khi tính toán hoàn lượt đúng bucket nếu mốc chu kỳ vẫn khớp. Chế độ xem, preview thủ công và lưu hành trình giữ nguyên hành vi.

```mermaid
sequenceDiagram
    participant D as Driver
    participant A as API gợi ý
    participant P as PostgreSQL
    participant V as Thuật toán và VietMap
    D->>A: POST gợi ý
    A->>A: Kiểm tra đầu vào và quyền sở hữu
    A->>P: Khóa membership, reset nếu tới hạn, trừ FREE trước VIP
    P-->>A: Commit giữ lượt hoặc trả thông tin hết lượt
    alt Hết lượt
        A-->>D: 429 và trạng thái membership
    else Có lượt
        A->>V: Tính gợi ý
        alt Trả kết quả nghiệp vụ
            V-->>A: Kết quả
            A-->>D: Response gợi ý hiện có
        else Lỗi kỹ thuật
            V-->>A: Exception
            A->>P: Hoàn đúng loại lượt và đúng chu kỳ trong transaction mới
            A-->>D: Lỗi API hiện có
        end
    end
```

## Thanh toán và đối soát

Backend tạo đơn và chốt giá trước khi gọi PayOS. Mã đơn sinh từ sequence và nội dung chuyển khoản tối đa 9 ký tự. SDK chính thức `vn.payos:payos-java:2.0.1` xử lý tạo, đọc, hủy link và xác minh chữ ký webhook. Client đặt timeout 10 giây, tắt retry SDK và log SDK. Khi kết quả tạo link chưa rõ, đối soát theo chính mã đơn đã cấp. Chỉ thử lại tạo cùng mã khi PayOS trả không tìm thấy và đơn còn hạn. Webhook mẫu đăng ký có mã ngoài dải nội bộ nên được xác minh rồi bỏ qua. Đơn lạ có log mã để vận hành đối chiếu.

Webhook, đối soát và kết quả hủy dùng chung logic xử lý. Một đơn cần đối soát chưa hết hạn tạm chặn việc tạo link mới cho DRIVER đó. Chỉ cấp VIP khi PayOS xác nhận toàn bộ giá bằng một giao dịch có mã tham chiếu, đúng order code và link ID. Webhook thành công phải có currency VND. API kiểm tra chi tiết link thuộc kênh VND, đối chiếu số tiền thu, tiền còn thiếu và thông tin chuyển khoản. Đơn sai số tiền, đã hủy, trả muộn hoặc gặp một VIP còn hiệu lực chuyển `REVIEW_REQUIRED` khi có chứng cứ thanh toán. `fulfilled_at` và khóa hàng bảo vệ việc cấp lại. API polling chỉ đọc DB. Đối soát do DRIVER yêu cầu tối đa một lần trên mỗi đơn trong 30 giây.

```mermaid
sequenceDiagram
    participant D as Driver
    participant B as ChargeOps
    participant P as PostgreSQL
    participant X as PayOS
    D->>B: POST tạo đơn VIP
    B->>P: Khóa membership, chốt giá và tạo hoặc lấy đơn mở
    P-->>B: Commit
    B->>X: Tạo link với orderCode
    X-->>B: Link thanh toán
    B->>P: Lưu link, URL và QR
    B-->>D: Thông tin thanh toán
    X->>B: POST webhook
    B->>B: SDK xác minh chữ ký
    B->>X: Đọc chi tiết theo orderCode
    X-->>B: Trạng thái và giao dịch
    B->>P: Khóa membership và đơn, kiểm tra fulfilled_at
    alt Đủ điều kiện
        B->>P: Cấp +30 VIP, đặt hạn +30 ngày và cập nhật PAID trong cùng transaction
    else Thanh toán bất thường
        B->>P: Ghi REVIEW_REQUIRED
    end
    B-->>X: HTTP 200
    D->>B: GET trạng thái
    B-->>D: Trạng thái lưu trong DB
```

## Hợp đồng REST

| Quyền | Method và path | Nội dung |
| --- | --- | --- |
| DRIVER | `GET /api/membership/me` | Gói, quota từng loại và tổng, mốc reset, hạn VIP và khả năng nâng cấp |
| DRIVER | `GET /api/membership/plan` | Mã VIP, giá hiện tại, số lượt thêm và thời hạn |
| DRIVER | `POST /api/payments/vip` | Tạo hoặc lấy đơn mở, body rỗng |
| DRIVER | `GET /api/payments/{id}` | Đọc đơn của chính mình |
| DRIVER | `POST /api/payments/{id}/reconcile` | Kiểm tra lại đơn qua PayOS, có giới hạn |
| DRIVER | `POST /api/payments/{id}/cancel` | Hủy đơn đang chờ qua PayOS |
| DRIVER | `GET /api/payments/history?page=0&size=20` | Lịch sử đơn cá nhân |
| ADMIN | `GET /api/admin/membership/config` | Giá VIP hiện tại |
| ADMIN | `PATCH /api/admin/membership/config` | Cập nhật giá nguyên dương |
| ADMIN | `GET /api/admin/payments?status=REVIEW_REQUIRED&page=0&size=20` | Danh sách giao dịch kèm user ID |
| PayOS | `POST /api/webhooks/payos` | Public POST, xác minh chữ ký SDK |

Ví dụ đổi giá và phản hồi gói:

```json
{"vip_price_vnd":10000}
```

```json
{"success":true,"data":{"plan_code":"VIP","price_vnd":10000,"bonus_quota":30,"duration_days":30}}
```

Ví dụ hết quota:

```json
{
  "success": false,
  "code": "error.suggestion-quota-exhausted",
  "message": "No suggestion uses remain. Check membership for the next reset and upgrade availability.",
  "data": {
    "membership_type": "FREE", "free_quota_limit": 30, "free_remaining": 0,
    "vip_quota_limit": 30, "vip_remaining": 0, "total_remaining": 0,
    "next_reset_at": "2026-12-20T03:00:00Z", "can_upgrade": true
  }
}
```

Đơn trả các trường `payment_id`, `order_code`, `amount_vnd`, `description`, `status`, `qr_code`, `checkout_url`, `expires_at`, `created_at` cùng `paid_at` và `fulfilled_at` khi có. Polling có thể nhận `CREATING` nếu link chưa sẵn sàng.

| HTTP | Mã | Ý nghĩa |
| --- | --- | --- |
| 429 | `error.suggestion-quota-exhausted` | Hết lượt, kèm snapshot membership |
| 409 | `error.membership-vip-already-active` | VIP còn hạn |
| 409 | `error.payment-invalid-status` | Trạng thái hiện tại không hỗ trợ thao tác |
| 404 | `error.not-found` | Đơn không tồn tại hoặc thuộc người khác |
| 503 | `error.payment-not-configured` | Thiếu cấu hình tích hợp |
| 503 | `error.payment-provider-unavailable` | Upstream chưa xác minh được hoặc thất bại |
| 400 | `error.payment-webhook-invalid` | Webhook không hợp lệ |

## Cấu hình và Postman

1. Dùng database kiểm thử và bật `FLYWAY_ENABLED=true`, `AUTH_ENABLED=true` cùng cấu hình JWT/OTP theo dự án.
2. Điền `PAYOS_CLIENT_ID`, `PAYOS_API_KEY`, `PAYOS_CHECKSUM_KEY`, `PAYOS_RETURN_URL`, `PAYOS_CANCEL_URL`. `PAYOS_PAYMENT_EXPIRATION_MINUTES` mặc định 15. Dùng callback HTTPS của môi trường thử. Giá demo áp dụng cho đơn mới. Backend kiểm soát giá đến 2.147.483.647 VNĐ. Điều kiện kênh thực tế do PayOS áp dụng.
3. Khi thử webhook với PayOS, đặt `PAYOS_WEBHOOK_URL` là URL HTTPS public trỏ chính xác đến `/api/webhooks/payos` qua tunnel của môi trường test. Đăng ký URL trong dashboard PayOS. Biến này là tài liệu cấu hình triển khai. Backend không tự thay đổi cấu hình kênh khi khởi động. Callback return/cancel của trình duyệt chỉ dùng cho điều hướng. [Webhook PayOS](https://payos.vn/docs/du-lieu-tra-ve/webhook/) · [SDK Java PayOS](https://payos.vn/docs/sdks/back-end/java/) · [PayOS API](https://payos.vn/docs/api/)
4. Trong Postman, dùng token DRIVER để gọi plan, membership, gợi ý và lịch sử. Dùng token ADMIN để đổi giá, xem giao dịch. Dùng token OPERATOR để xác nhận 403 ở nhóm này. Kiểm tra thông báo 503 nếu chưa cấu hình PayOS. Chỉ gọi tạo link trên kênh thử được phê duyệt.
5. Dùng test tự động với mock PayOS để kiểm tra cấp VIP, sai chữ ký, số tiền lệch, callback lặp và các request đồng thời mà không chuyển tiền.

## Thay đổi mã nguồn

- Migration V19, dependency Maven SDK PayOS và mẫu cấu hình `.env.example`.
- `PayOSProperties`, `PayOSClient`, `PaymentOrderRepository`, `DriverMembershipRepository`, `MembershipService`, `PaymentService`.
- `MembershipController`, `PaymentController`, các DTO request/response membership, giá và payment.
- `SecurityConfig`, `ErrorCodes`, `GlobalExceptionHandler`, `SuggestionQuotaException` và `messages.properties`.
- `AuthServiceImpl`, `StationSuggestionService`, `StationSuggestionServiceImpl`, `TripWorkflowServiceImpl`.
- `MembershipPaymentIntegrationTests`, `PayOSClientTest`, mở rộng `AuthIntegrationTests` và cập nhật mock ở `StationSuggestionServiceTest`.

## Kết quả kiểm thử

- `mvnw.cmd -B verify` thành công. 48 test, 0 lỗi, 0 thất bại, 0 bỏ qua. Maven đóng gói Spring Boot JAR. Source biên dịch với target Java 21, môi trường chạy test dùng JDK 22.
- PostgreSQL 18 tạm chạy Flyway V1–V19 từ schema mới và chạy nâng cấp từ schema có dữ liệu. Test xác nhận backfill 30 lượt cho DRIVER đăng ký 45 ngày trước và giữ các liên kết xe có sẵn.
- Kiểm thử tích hợp với PostgreSQL xác nhận đăng ký, RBAC, 5 yêu cầu cùng giữ lượt cuối, hoàn lượt khi VietMap lỗi, hết lượt không gọi VietMap, ưu tiên FREE, reset và hết hạn, đồng thời tạo đơn, chốt giá, webhook đồng thời, chuyển đối soát và rollback cấp VIP khi cập nhật đơn thất bại.
- PayOS và VietMap được mock trong các ca tích hợp nghiệp vụ tương ứng. SDK PayOS kiểm tra chữ ký dữ liệu mẫu và từ chối payload bị thay đổi trong unit test cục bộ.
- Chưa tạo link hoặc chuyển tiền qua PayOS thật. V19 chỉ được áp dụng trên database kiểm thử.

## Email xác nhận thanh toán VIP

Webhook và API đối soát đi qua cùng bước fulfillment. Khi ghi trạng thái `PAID`, cấp 30 lượt VIP và ghi `fulfilled_at`, service phát sự kiện nội bộ chỉ chứa UUID của đơn. Listener `AFTER_COMMIT` giao việc gửi thư cho `applicationTaskExecutor` của Spring Boot. Worker đọc đơn đã commit và email đã xác thực của DRIVER sở hữu đơn từ PostgreSQL rồi gửi HTML qua `EmailDeliveryService` với [SMTP hoặc Gmail API](authentication.md). Email được gửi ngoài transaction và HTTP response không chờ gửi thư.

- Mẫu HTML tiếng Việt dùng CSS inline, bố cục bảng và nhận diện ChargeOps. Biến động được escape HTML. Tiền VNĐ là giá snapshot trên đơn, thời gian dùng múi giờ `Asia/Ho_Chi_Minh`. [Mẫu email](/D:/smart-ev-charging-system/backend/src/main/resources/text/vip-payment-confirmation.html)
- Khóa hàng và `fulfilled_at` ngăn webhook lặp hoặc đồng thời phát thêm sự kiện. Các đơn chưa hoàn thành, giao dịch sai chữ ký, giao dịch cần đối soát và transaction rollback không kích hoạt gửi thư.
- Luồng mới dùng cùng cấu hình `spring.mail` với OTP.
- Trước V20, kết quả gửi chỉ có trong log theo UUID của đơn và loại lỗi. Xem phần V20 bên dưới để biết trạng thái lưu trong database và các giới hạn khi tiến trình dừng trước khi gửi.
- File bổ sung gồm `VipPaymentConfirmation.java` và mẫu `vip-payment-confirmation.html`. Thay đổi liên quan nằm ở `PaymentService.java`, `PaymentOrderRepository.java`, `messages.properties` và `MembershipPaymentIntegrationTests.java`.

**Kiểm thử bổ sung.** `mvnw.cmd -B verify` chạy thành công trên PostgreSQL 18 tạm với 50 test, 0 thất bại. Mock SMTP xác nhận đúng người nhận, đúng giá snapshot, escape tên DRIVER, không gửi khi rollback hoặc webhook sai chữ ký, không gửi trùng khi webhook đồng thời và giữ nguyên PAID cùng quota khi SMTP lỗi. Đối soát cũng kích hoạt gửi thư. Các test OTP hiện có tiếp tục đạt. Chưa gửi email thật.

## Giới hạn Phase 1

- Quota giữ bằng phép giảm đã commit và hoàn bằng transaction riêng nếu có exception. Nếu tiến trình dừng đột ngột sau khi giữ, lượt có thể mất trong chu kỳ hiện tại. Phase 1 chưa có usage ledger, idempotency key cho lần gợi ý hoặc cơ chế phục hồi lượt sau restart.
- Nếu PayOS đã tạo link nhưng Backend mất phản hồi tạo, API kiểm tra trạng thái có thể phục hồi link ID và trạng thái. PayOS GET không trả dữ liệu QR/checkout như API Create. Đơn còn thiếu QR có thể được hủy nếu PayOS xác nhận và sau đó tạo đơn mới. Đơn thực sự đã trả tiền vẫn đi qua đối soát.
- `REVIEW_REQUIRED` phục vụ đối soát thủ công. Backend chưa có API thao tác duyệt/hoàn tiền, tự động gia hạn, thanh toán trong app hoặc giao diện quản trị.
- V19 cần được áp dụng trước khi bật luồng đăng ký và gợi ý ở môi trường chạy thật. Dự án tắt Flyway mặc định. Xác minh Flyway history và sao lưu database trước triển khai.

## Hoàn thiện dữ liệu giao dịch và email (V20)

`V20__payment_bank_and_confirmation_status.sql` mở rộng `payment_orders` với `bank_bin` (VARCHAR 20), `account_number` (VARCHAR 50), `account_name` (VARCHAR 255), `confirmation_email_status` (VARCHAR 20) và `confirmation_email_sent_at` (TIMESTAMPTZ). Các bản ghi cũ có giá trị null ở các trường mới. Đơn mới mặc định `NOT_REQUESTED`. Ràng buộc kiểm tra tập trạng thái và chỉ yêu cầu thời gian gửi khi trạng thái là `SENT`.

- API thanh toán thêm `bank_bin`, `account_number`, `account_name` từ phản hồi tạo link của PayOS Java SDK 2.0.1. QR, checkout URL, ID link, số tiền và nội dung chuyển khoản giữ nguyên.
- `GET /api/admin/payments` giữ `user_id` và `payment`, thêm `driver_name`, `driver_email`, `confirmation_email_status`, `confirmation_email_sent_at`. Truy vấn trang dùng LEFT JOIN và một truy vấn đếm riêng. Thông tin nhận diện của tài khoản đã xóa trả null. Chỉ ADMIN truy cập endpoint.
- Cấp VIP ghi `PENDING` trong cùng transaction. Sau commit, tác vụ email ghi `SENT`, `FAILED` hoặc `SKIPPED` trong transaction độc lập. `SENT` xác nhận provider chấp nhận yêu cầu gửi, chưa xác nhận thư tới hộp thư. Webhook trùng vẫn được chặn ở bước cấp quyền dưới khóa của đơn. Nếu tiến trình dừng sau commit hoặc không ghi được kết quả cuối, đơn có thể còn `PENDING`. Giai đoạn này chưa có retry hay gửi lại.
- Flyway chạy thông qua Spring Boot trên PostgreSQL 18.4 tạm. Migrate đến V19, thêm đơn mẫu có dữ liệu, rồi migrate V20. Hash toàn bộ cột cũ của đơn mẫu khớp trước và sau, năm cột mới của đơn mẫu đều null. V19 và V20 đều có trạng thái thành công trong Flyway history.
- `mvnw.cmd -B verify` đạt 52 test trên database sạch, gồm phân quyền và JSON thực tế của API ADMIN, thông tin Driver và tài khoản đã xóa, thông tin ngân hàng, đơn cũ, SMTP thành công/thất bại, đối soát và chống cấp VIP/gửi email trùng. Sử dụng PayOS và SMTP giả lập.
- Database chính chưa được nâng cấp trong phiên kiểm thử. Khi triển khai, dùng quy trình sao lưu hiện có và khởi động Backend với Flyway bật để áp dụng V20 trước khi phục vụ API mới.
