# ChargeOps Mobile · Bước 6

Đồng bộ giao diện còn lại, giữ nguyên API, luồng xác thực, thanh toán và bản đồ. Baseline Bước 5 đạt 145/145, TypeScript, ESLint, kiểm tra dependency, Expo Doctor 20/20, Hermes 6,4 MB, fingerprint Android `6eeeaba40995473eb58829d640a4a1e84bbe5690`.

## Nhật ký và file thay đổi

Đường dẫn rút gọn tính từ mobile/src/features, đuôi .tsx. Đường dẫn bắt đầu bằng / tính từ root dự án.
- 6.1 AI · Composer tách khỏi vùng cuộn, câu hỏi gợi ý chỉ điền nháp, giữ context và khóa gửi — station-chat/screens/StationChatScreen, /mobile/scripts/driver-layout.test.cjs
- 6.2 Tin tức · Ảnh dự phòng cục bộ, kéo làm mới theo thao tác, giữ tìm kiếm, phân trang, chia sẻ và nội dung gốc — /mobile/src/components/base/PreviewImage.tsx, news/components/ArticleImage, news/screens/NewsScreen, news/screens/NewsArticleScreen, /mobile/scripts/driver-layout.test.cjs
- 6.3 Hồ sơ · Nhóm điều hướng, chữ cái đại diện, giao diện, đăng xuất và điểm A/B của hành trình đã lưu. Việt hóa modal mẫu hiện có — profile/screens/ProfileScreen, trips/screens/SavedTripsScreen, /mobile/app/modal.tsx
- 6.4 VIP · Chung thông tin hạn mức và badge giao dịch, giữ điều kiện fulfilled, VietQR, polling và khóa tạo đơn — profile/screens/ProfileScreen, /mobile/constants/theme.ts, membership/components/MembershipCard, membership/screens/VipScreen, membership/components/PaymentBadge, membership/screens/PaymentScreen, membership/screens/PaymentHistoryScreen, /mobile/scripts/driver-layout.test.cjs
- 6.5 Auth · Dùng chung KeyboardAwareScreen, AuthHeading, AuthField và schema gốc. Giữ một input OTP, timer và thông báo trung lập — auth/components/AuthHeading, auth/components/AuthField, auth/screens/CredentialsScreen, auth/screens/ForgotPasswordScreen, auth/screens/VerifyOtpScreen, auth/components/OtpInput, auth/screens/AuthStatusScreen
- 6.6 Kiểm thử · Lần đầu 142/145, đã sửa mock layout, QR và chatbot, kiểu ref RN và đọc đồng hồ khi khởi tạo — station-chat/screens/StationChatScreen, membership/components/MembershipCard, membership/screens/VipScreen, /mobile/scripts/driver-layout.test.cjs, /mobile/scripts/report-workflows.test.cjs
- 6.6 Test giao diện · Mock API và đồng hồ, fixture Light/Dark, ba chiều rộng và ba cỡ chữ — /mobile/scripts/remaining-ui.test.cjs
- 6.6 Bổ sung · Cuộn đến đầu phản hồi mới, cảnh báo xác thực, test chờ AI và quay lại từ PayOS — station-chat/screens/StationChatScreen, auth/components/AuthHeading, auth/screens/CredentialsScreen, auth/screens/ForgotPasswordScreen, auth/screens/VerifyOtpScreen, auth/screens/AuthStatusScreen, /mobile/scripts/remaining-ui.test.cjs

## Kết quả cuối

COMPLETED — 6.1 đến 6.6 về mã nguồn và kiểm thử tự động. Không còn phần triển khai dang dở. File tài liệu duy nhất là `docs/mobile-ui-step-6.md`.

- 159/159 test trong 13 file, gồm 145 test trước và 14 test mới. Không skip hoặc gọi dịch vụ production.
- TypeScript, ESLint, expo install --check, Expo Doctor 20/20 và git diff --check đạt.
- Export Android vào thư mục tạm thành công, Hermes 6,4 MB. Fingerprint Android `6eeeaba40995473eb58829d640a4a1e84bbe5690`.
- Đơn PAID cần fulfilled_at để xác nhận thành công. Không suy diễn lịch sử VIP từ FREE nếu thiếu ngày hết hạn. Đơn không có thời hạn gói. Hồ sơ không có URL ảnh. Hành trình đã lưu chỉ có A/B và thời gian.

NEED VERIFICATION — Thử trên thiết bị ở 320, 360, 412 dp với chữ 1.0, 1.3, 1.5 và cả hai theme. Kiểm tra cuộn hội thoại dài, bàn phím, ảnh lỗi, điều hướng, accessibility, OTP paste, Back và quay lại từ PayOS trong môi trường thử nghiệm. Dừng để review trước Bước 7.

## Giới hạn

Không có logo ChargeOps riêng trong assets Mobile. Icon Expo mẫu không dùng để nhận diện. Cần nghiệm thu Android thật, bàn phím, chữ lớn và theme. Chưa có ADB.
