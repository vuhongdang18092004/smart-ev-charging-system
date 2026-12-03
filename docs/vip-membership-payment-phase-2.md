# ChargeOps VIP — Phase 2

## Triển khai

| Nơi sử dụng | Màn hình và hành vi |
| --- | --- |
| Web ADMIN | Sidebar mở `/vip-membership` và `/payments`. Trang giá xác thực số nguyên dương theo giới hạn Backend và chỉ cập nhật giá cho đơn mới. Trang giao dịch lọc trạng thái ở server, phân trang và mở hộp thoại chỉ đọc. |
| Mobile DRIVER | Hồ sơ hiển thị FREE/VIP, số lượt, ngày reset và hạn VIP. Mở `/vip` để xem giá, quyền lợi và tạo hoặc lấy lại đơn chờ. `/vip-payment` hiển thị VietQR, nội dung chuyển khoản có thể nhấn giữ để sao chép, giờ hết hạn, trạng thái và thao tác hủy/kiểm tra. `/payment-history` phân trang và mở lại đơn. |
| Gợi ý trạm | Đọc quota từ membership API cạnh nút gợi ý. Sau mỗi request thực tế, làm mới membership. Khi Backend trả `error.suggestion-quota-exhausted`, hiển thị ngày reset và chỉ hiển thị nút mua VIP khi `can_upgrade` cho phép. |

Web dùng guard ADMIN ở server page và BFF. BFF áp dụng kiểm tra Origin cho PATCH và chuyển tiếp bằng session hiện có. Mobile dùng secure session, Axios và QueryClient theo tài khoản hiện có. UI dùng các base component, tỷ lệ chữ và màu ChargeOps. [Bộ concept Stitch](https://stitch.withgoogle.com/projects/2242301749256733020) dùng dữ liệu minh họa để tham khảo bố cục. Giá, thời hạn và lượt gợi ý trên ứng dụng lấy từ contract Backend hoặc nội dung cố định của quy tắc Phase 1.

## API đã dùng

| Quyền | Route Backend |
| --- | --- |
| ADMIN | `GET /api/admin/membership/config`, `PATCH /api/admin/membership/config` |
| ADMIN | `GET /api/admin/payments?page=0&size=20&status=...` |
| DRIVER | `GET /api/membership/me`, `GET /api/membership/plan` |
| DRIVER | `POST /api/payments/vip`, `GET /api/payments/{id}` |
| DRIVER | `POST /api/payments/{id}/cancel`, `POST /api/payments/{id}/reconcile`, `GET /api/payments/history` |
| DRIVER | `POST /api/v1/suggestions/stations` giữ contract hiện tại |

## Trạng thái giao dịch

- `CREATING`, `PENDING` và `PAID` chưa có `fulfilled_at` tiếp tục polling GET mỗi 4 giây khi screen đang focus và app ở foreground. Khi rời màn hoặc xuống background, dừng polling và hủy query đang chạy. Lấy lại từ Backend khi trở lại.
- `CANCELLED`, `EXPIRED`, `FAILED` và `REVIEW_REQUIRED` hiển thị trạng thái Backend và dừng polling. Đồng hồ đếm ngược chỉ cung cấp thông tin.
- `PAID` có `fulfilled_at` hiển thị thành công ở chính route thanh toán, tránh điều hướng lặp. Membership và lịch sử được làm mới, Profile và quota dùng chung cache. Số lượt thực tế lấy từ Backend. Client không xác nhận từ redirect hoặc gửi email.
- QR mã hóa nguyên byte UTF-8 của trường `qr_code` bằng `qrcode` trên thiết bị và render bằng React Native View. Chỉ thêm thư viện JavaScript và khai báo kiểu; không cài module native, không sử dụng dịch vụ QR bên ngoài. [API node-qrcode](https://github.com/soldair/node-qrcode#qr-code-options)

## File thay đổi

- Web: `app/(management)/{vip-membership,payments}/page.tsx`, BFF `api/bff/[...path]/route.ts`, `management-shell.tsx`, module `components/features/vip/`, `constants/vip.ts`, `schemas/vip.ts`, `services/vip-service.ts`, `types/vip.ts`, và `scripts/vip-bff.test.mjs`.
- Mobile: routes `vip.tsx`, `vip-payment.tsx`, `payment-history.tsx`, root stack, `ProfileScreen.tsx`, `TripRecommendations.tsx`, module `features/membership/`, `scripts/vip-payment.test.cjs` và package manifest/lockfile. Các thay đổi Station Discovery tồn tại từ trước Phase 2.

## Kiểm thử và ảnh

- Web: TypeScript, ESLint, 2 test BFF và build production bằng `docker compose build frontend` đều đạt. Đã xem giao diện render trên Chrome với API giả lập và kiểm tra lưu giá, chặn giá 0, danh sách, modal chi tiết và chuyển hướng khi OPERATOR mở route ADMIN.
- Mobile: TypeScript, ESLint và 18 test đạt. Expo export Android thành công. Các test VIP bao phủ trạng thái cấp quyền, điều kiện dừng polling, URL checkout và mã hóa dữ liệu QR.
- Expo Go trên máy ảo Android: đăng nhập DRIVER giả lập, xem gói, tạo đơn, kiểm tra QR, chờ API xác nhận cấp VIP, xác minh số dư từ 12 lên 42 và kiểm tra đơn đã thanh toán trong lịch sử. Đã sửa lỗi mã hóa dấu tiếng Việt ở tiêu đề hai route thanh toán phát hiện qua ảnh thực tế.
- Kiểm thử giao dịch với PayOS thật và Android vật lý chưa thực hiện.

Ảnh Web: [Cấu hình VIP](/C:/Users/DELL/.codex/visualizations/2026/11/19/01a1f478-e6f5-71d3-8ac4-6faa4a06a7b8/chargeops-vip-admin-config.png) · [Giao dịch](/C:/Users/DELL/.codex/visualizations/2026/11/19/01a1f478-e6f5-71d3-8ac4-6faa4a06a7b8/chargeops-vip-admin-payments.png) · [Chi tiết](/C:/Users/DELL/.codex/visualizations/2026/11/19/01a1f478-e6f5-71d3-8ac4-6faa4a06a7b8/chargeops-vip-admin-payment-detail.png).

Ảnh Android: [Gói VIP](/C:/Users/DELL/.codex/visualizations/2026/11/19/01a1f478-e6f5-71d3-8ac4-6faa4a06a7b8/vip-mobile-plan.png) · [Hồ sơ sau nâng cấp](/C:/Users/DELL/.codex/visualizations/2026/11/19/01a1f478-e6f5-71d3-8ac4-6faa4a06a7b8/vip-mobile-after.png) · [Lịch sử](/C:/Users/DELL/.codex/visualizations/2026/11/19/01a1f478-e6f5-71d3-8ac4-6faa4a06a7b8/vip-mobile-history.png).

### Kiểm thử thủ công

1. Web đăng nhập ADMIN, xem giá, thử giá 0, số lẻ và giá hợp lệ; kiểm tra giá mới ảnh hưởng đơn tạo sau. Mở giao dịch, chọn trạng thái và đổi trang. Đăng nhập OPERATOR xác nhận mục sidebar bị ẩn và route chuyển lại.
2. Android dùng Expo Go, đăng nhập DRIVER. Xem Profile, gói VIP và lịch sử. Trên môi trường giả lập hoặc kênh được duyệt, tạo đơn, kiểm tra QR và sao chép nội dung bằng nhấn giữ. Kiểm tra tắt app/mở lại, hủy và quay lại bằng lịch sử.
3. Với mock, chuyển `PENDING` sang `PAID` chưa fulfill rồi set `fulfilled_at`. Xác minh màn thành công chỉ xuất hiện ở bước sau, và Profile/số dư gợi ý lấy giá trị mới từ API. Thử quota bằng 0 và xác nhận chỉ gói đủ điều kiện có nút nâng cấp.
4. Web dùng cấu hình Docker Compose hiện có. Mobile chạy `npx expo start` trong thư mục `mobile`; dùng IP LAN của máy chạy Backend khi kiểm thử trên thiết bị thật.

## Giới hạn API và phạm vi

- Admin config chỉ trả giá. Giao dịch giữ bộ lọc trạng thái và phân trang hiện có. Modal dùng bản ghi trên trang. Tìm theo tài xế hoặc mã, lọc khoảng ngày và sắp xếp tùy chọn chưa có trong API.
- Checkout chỉ mở hostname HTTPS PayOS đã cho phép. Đơn lịch sử thiếu thông tin ngân hàng vẫn hiển thị QR và link checkout khi có dữ liệu.

## Hoàn thiện giao diện sau V20

- Danh sách và modal ADMIN đọc `driver_name`, `driver_email`, `confirmation_email_status` và `confirmation_email_sent_at`. Tài khoản đã xóa hiển thị dấu gạch ngang ở tên và email. ID tài xế vẫn có trong modal. Trạng thái email null hiển thị “Không xác định”. “Đã gửi qua SMTP” thể hiện kết quả gửi của Backend.
- Mobile đọc `bank_bin`, `account_number`, `account_name` từ response thanh toán. Hệ thống chưa có danh mục BIN đáng tin cậy, vì vậy màn hình hiện mã BIN. Nhấn giữ số tài khoản, số tiền dạng số nguyên VNĐ hoặc nội dung chuyển khoản và chọn **Sao chép** trong menu hệ điều hành. Tính năng dùng menu chọn văn bản sẵn có của React Native và tương thích Expo Go.
- Web đạt 4 test VIP, gồm phân quyền BFF, hiển thị tên/email, nhãn trạng thái và dữ liệu thiếu, phân trang và bộ lọc. Mobile đạt 19 test, gồm giá trị chuyển khoản có thể sao chép, đơn cũ, QR, checkout và điều kiện Backend đã cấp VIP. TypeScript và ESLint đạt ở cả hai ứng dụng.
- `docker compose build backend` và `docker compose build frontend` đạt khi chạy riêng. Cấu hình Compose, persistent volume, Ngrok và PayOS webhook giữ nguyên.
- Đã kiểm tra bảng và modal ADMIN trên Chrome với API giả lập. [Danh sách giao dịch](/C:/Users/DELL/.codex/visualizations/2026/11/19/01a1f478-e6f5-71d3-8ac4-6faa4a06a7b8/chargeops-v20-payments.png) · [Chi tiết giao dịch](/C:/Users/DELL/.codex/visualizations/2026/11/19/01a1f478-e6f5-71d3-8ac4-6faa4a06a7b8/chargeops-v20-payment-detail.png).
- Đã mở đơn giả lập trên Expo Go SDK 58 ở máy ảo Android, kiểm tra QR, BIN, số tài khoản giữ số 0 đầu, chủ tài khoản, số tiền và nội dung chuyển khoản. Đã mở và bấm Copy từ menu hệ điều hành cho số tài khoản. [Màn thanh toán](/C:/Users/DELL/.codex/visualizations/2026/11/19/01a1f478-e6f5-71d3-8ac4-6faa4a06a7b8/chargeops-v20-mobile-payment.png) · [Menu Copy trên Android](/C:/Users/DELL/.codex/visualizations/2026/11/19/01a1f478-e6f5-71d3-8ac4-6faa4a06a7b8/chargeops-v20-mobile-copy.png).
