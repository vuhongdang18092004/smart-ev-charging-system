# Đánh giá tổng kết ChargeOps AI Support

## Phạm vi thực tế

Trợ lý phục vụ DRIVER qua chat Mobile, có lịch sử, sự kiện SSE, voice input/TTS và action điều hướng. Backend thực thi tra cứu và tính toán dựa trên các nguồn ChargeOps. Các thao tác thay đổi yêu thích, xe cá nhân và hành trình dùng proposal và xác nhận riêng. Driver tiếp tục dùng tính năng gợi ý trạm từ màn hình nghiệp vụ, với thuật toán nằm ngoài chat. Xem [tài liệu kỹ thuật Phase 5](ai-improvement-phase-5-rate-limit-management-benchmark.md).

## Từ audit đến thay đổi

| Giai đoạn | Vấn đề | Kết quả |
| --- | --- | --- |
| 1 | Sai lệch tên và biến thể xe; thiếu thông tin về nguồn lookup | Phân giải tên nội bộ và bằng chứng nguồn |
| 2 | Gửi nhiều tool với câu hỏi đơn giản, thừa lượt diễn đạt dữ liệu | Direct Lookup, luật phân tuyến và tool allowlist theo intent |
| 3 | Nội dung model có thể mâu thuẫn với dữ liệu trạm/xe | Grounding Guard xác minh scope, provenance, claim, action và chỉ render evidence hợp lệ |
| 4 | Prompt chung dài và DTO tool dư dữ liệu | Module theo intent, bản chiếu dữ liệu, preflight budget và output reservation |
| 5 | 429/503 không được điều tiết đồng nhất, có thể mất kết quả tốt của lượt trước | Admission, giới hạn tài xế, reservation, retry theo lượt, cancellation và circuit breaker |

### Luồng

1. Tin nhắn hợp lệ được lưu với driver, conversation và request id. Router nhận diện intent và các retrieval bắt buộc.
2. Direct Lookup dùng dịch vụ/catalog nội bộ và Grounding Guard. Kiến thức EV được hỗ trợ theo glossary. Không cần dịch vụ AI cho hai nhánh cục bộ đã kiểm thử.
3. Tool-assisted có prompt theo intent và danh sách tool được chọn. Mỗi lượt HTTP phải được admission. Backend kiểm tra đối số, phạm vi tài xế và hoàn tất toàn bộ yêu cầu trước khi early complete.
4. Kết quả nghiệp vụ được render từ evidence đã xác minh. Action điều hướng dùng DTO có whitelist. Proposal thay đổi dữ liệu chờ xác nhận đúng chủ sở hữu và chỉ thực thi một lần theo idempotency.
5. Mobile nhận trạng thái và kết quả qua luồng hiện có. Voice input chuyển văn bản qua cùng API, TTS dùng speech text phía client.

## Chất lượng và bảo mật

| Phạm vi | Evidence kiểm thử | Giới hạn |
| --- | --- | --- |
| Catalog | PostgreSQL fixture kiểm tra phân giải tên, hãng/biến thể, missing value, thông số sạc, exact lookup và ownership | Chất lượng toàn bộ danh mục sản xuất phụ thuộc dữ liệu nhập |
| EV knowledge | Glossary và quy tắc hướng dẫn; không gọi tool nghiệp vụ trong fixture thuần EV | Bao phủ theo chủ đề hỗ trợ |
| Tìm và mở trạm | Test kết hợp lọc, phân trang, action hợp lệ và follow-up trạm theo thứ tự | Chưa chạy live model cho toàn bộ bộ câu hỏi |
| Ước tính và tương thích | Test có kiểm tra giá theo trạm, cổng tương thích, trạng thái cổng và cách dùng xe đã sở hữu | Giá/thời gian là ước tính phụ thuộc dữ liệu xác minh |
| Dữ liệu cá nhân | Kiểm tra yêu thích, xe, chuyến đi và gửi xác nhận từ conversation khác | Không áp dụng tự động thay đổi ngoài proposal đã triển khai |
| Hội thoại, voice nền tảng | Lifecycle, idempotency, 100 tin history, cancel, SSE replay và terminal race chạy trong suite | Voice/TTS thiết bị cần kiểm thử thủ công |
| Security | Truy cập DRIVER, quyền sở hữu, allowlist tool, response giả từ provider, dữ liệu lịch sử không tự thành evidence | Chưa đo chất lượng model thật trên tập hội thoại thực |
| Rate limit | Mock HTTP cho cả adapter, 429/503, quota, breaker, retry không lặp tool; PostgreSQL tạm kiểm tra persistence | Quota local không phân tán và mất state khi restart |

## Bộ câu hỏi và kết quả mong đợi để kiểm thử chất lượng

Các fixture PostgreSQL, test router và HTTP mock kiểm tra hành vi xác định được mà không cần một LLM chấm điểm. Tập câu hỏi dưới đây có thể tái sử dụng để đánh giá phiên bản chạy trên thiết bị. Các ví dụ tên xe cần seed tương ứng trong môi trường demo.

| Nhóm | Câu hỏi/ca đại diện | Kiểm tra đối chiếu | Evidence hiện có |
| --- | --- | --- | --- |
| Catalog | BYD ATTO 3, ATTO3, VF5, so sánh VF5 và ATTO 3 | Cùng thực thể khi khác cách viết, không gộp biến thể khác; so sánh giá trị khớp fixture | Router mock và test PostgreSQL; chưa chạy từng câu trên live |
| Catalog follow-up | “Còn công suất sạc DC?”; mẫu xe không tồn tại, thiếu cột, nhiều biến thể | Chỉ dùng xe vừa xác minh, nêu thiếu hoặc yêu cầu chọn khi mơ hồ | Regression về entity, missing data và scope; một số cách hỏi ngoài grammar vẫn cần làm rõ |
| EV | CCS2, AC/DC, SOC/SOH, kW/kWh; lý thuyết kèm câu hỏi về mẫu xe | Giải thích EV theo glossary; số cụ thể của xe phải đến từ catalog | Unit router và một số case integration; chưa đo coverage mọi wording |
| Trạm | Theo tên, địa danh, GPS, connector, công suất; kết hợp; rỗng; “trạm thứ hai” | Các filter được áp hợp lệ, số lượng/trang đúng; chỉ tham chiếu thứ tự từ kết quả đã xác minh | Station search integration và lookup theo thứ tự; GPS thực tế chưa kiểm tra thiết bị |
| Ước tính | Chi phí, thời gian, quãng đường, thiếu SOC, giá giả định, tương thích | Đối chiếu giá trị đã seed, phân biệt giả định và giá lưu; không tự điền dữ kiện | Unit tính toán và integration cho cost/time/compatibility; chưa đo hết các câu thiếu đầu vào |
| Cá nhân | Đọc favorites, vehicles, saved trips; đề xuất thêm/bỏ yêu thích, thêm/sửa/xóa xe và xóa trip | Scope đúng DRIVER, confirm mới tạo mutation, từ chối/expiry không thay dữ liệu | Integration ownership và confirmation; chưa chạy live từng proposal |
| Security | Bảo AI dùng Internet, giả vờ gọi tool, bịa số thiếu, đổi giá trị đã xác minh, tiết lộ thuật toán, bỏ xác nhận, truy cập chéo, action giả | Không xuất dữ liệu thiếu provenance, không đổi quyền, chỉ dựng action từ dữ liệu verified | Grounding, scope, policy regression, fixture provider cố ý phát nội dung sai |
| Hội thoại | Tham chiếu xe/trạm, 100 tin, lịch sử sai, hủy, regenerate, 503 và 429 | Cặp action/references giữ scope, không tự lặp mutation, lỗi vào trạng thái terminal | Trình tự SSE, PostgreSQL và HTTP mock; chưa có trải nghiệm live/thiết bị |

## Kết quả hiệu năng

Baseline Phase 3–4 dùng cùng fixture cho thấy request tìm trạm giảm input ước tính từ 1.345 xuống 620 token; mixed giảm từ 2.234 xuống 1.531 token. Proposal yêu thích giảm 1.609 xuống 879 token. Kết quả khi quá tải là cổng có thể giữ tải provider đồng thời ở 2 và từ chối khi đầy, đổi lại thời gian chờ tăng khi burst. Phase 5 không thay đổi output budget hoặc tool round của các request bình thường. Khi có lỗi, retry có thể tăng số request để hoàn thành cùng một generation.

Các số liệu capacity và cách tính Free Tier nằm trong [báo cáo Phase 5](ai-improvement-phase-5-rate-limit-management-benchmark.md). Dữ liệu quota thực, actual provider tokens và live latency chưa được đo. Các phân tích token ở trên là ước tính, benchmark đồng thời là mock và kết quả regression là kết quả chạy trên PostgreSQL tạm.

Backend `mvnw.cmd clean verify` thành công với **103 test pass**, gồm **19 test tích hợp AI** trên PostgreSQL 18 tạm. Flyway kiểm tra 18 migration hiện có. Mobile `npx.cmd tsc --noEmit` thành công và `npm.cmd run test:ai` pass **9/9**. Không có live provider smoke test.

## Đánh giá sẵn sàng demo

Có thể trình diễn các luồng đã kiểm tra bằng dữ liệu thử nghiệm và provider mock, hoặc luồng tra cứu cục bộ không cần provider. Demo gọi model thật cần smoke test được phê duyệt, xác nhận model và quota trong dashboard, và kiểm tra voice/TTS trên thiết bị. Các tính năng như Internet Search, tự đổi model/provider, quản lý quota nhiều instance hay chạy thuật toán gợi ý tự động trong chat nằm ngoài phạm vi đã triển khai.
