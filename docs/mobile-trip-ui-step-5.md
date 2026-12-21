# ChargeOps Mobile · Bước 5 · 16/12/2026

Mục tiêu là giúp tài xế phân biệt ước tính, chặng đã xác minh và phương án đủ điều kiện lưu trên cùng bản đồ.

## Checkpoint

- COMPLETED — Khôi phục 6 file giao diện và 2 file test từ working tree. Đã có 12 test UI mới lúc tiếp tục. Bổ sung 2 test về SOC đích và phương án hết hiệu lực.
- COMPLETED — Sáu chế độ, thẻ xếp hạng, chi tiết, preview, timeline, tổng hợp, trạng thái chờ, lỗi và lưu. Dữ liệu xe không có tên trong phiên nên không bổ sung truy vấn.
- COMPLETED — 145/145 test trong 12 file Mobile, TypeScript, ESLint, expo install --check, Expo Doctor 20/20, git diff --check, export Android Hermes 6,4 MB. Fingerprint Android `6eeeaba40995473eb58829d640a4a1e84bbe5690`.
- NEED VERIFICATION — Nghiệm thu Android thật. Máy kiểm tra chưa có ADB. Không có hạng mục code đang làm dở.

## Phạm vi

Trong `mobile/src/features/trips/` có `screens/TripSuggestionResultsScreen.tsx` và các file trong `components/` gồm `TripSummaryCard.tsx`, `TripResultsPanel.tsx`, `StationPreviewDetails.tsx`, `ManualTimeline.tsx`, `JourneyMetrics.tsx` (mới). Test tại `mobile/scripts/trip-workflow.test.cjs` và `mobile/scripts/trip-ui.test.cjs` (mới).

Giữ nguyên một bản đồ, sheet 50%/60%, thứ tự xếp hạng và nhóm ước tính trên tuyến. Backend chọn cổng. Chỉ lưu preview thủ công hoàn chỉnh hợp lệ. Khi hết hiệu lực, giữ điểm dừng và yêu cầu xác minh lại. Không chỉnh API, hook, thuật toán hoặc cấu hình native.

## Nghiệm thu tiếp theo

1. Thử sáu chế độ ở giao diện sáng và tối, màn hình nhỏ, chữ lớn, địa chỉ dài, chi phí lớn.
2. Cuộn tới cuối danh sách, kiểm tra footer, nút X, Back và đóng bảng khi đang gửi yêu cầu.
3. Kiểm tra GPS, marker, đường vượt dự phòng, camera, attribution, FPS và số request khi đổi giao diện.
4. Thử thêm, đổi thứ tự, bỏ trạm, mất mạng, bị từ chối, xác minh lại, hết phiên và lưu một lần.

Dừng tại Bước 5 để review.
