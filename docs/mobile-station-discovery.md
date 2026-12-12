# ChargeOps Mobile — Tìm trạm theo vùng bản đồ

Bản mô tả dưới đây ghi nhận lần triển khai giao diện ban đầu. Bộ lọc hãng xe/AC/DC, sắp xếp công suất và cache vùng đệm đã được bổ sung trong [bản cập nhật Discovery](/D:/smart-ev-charging-system/docs/station-discovery-performance-and-filtering.md).

Thiết kế đã duyệt gồm Bản đồ, Bộ lọc, Danh sách trạm và Sắp xếp. [Dự án Stitch](https://stitch.withgoogle.com/projects/14724139465963162208)

## Luồng sử dụng

- Tab Trạm sạc mặc định mở bản đồ tràn vùng nội dung và giữ điều hướng chính. Tìm địa điểm qua geocoding hiện có hoặc lấy GPS để đưa camera đến khu vực tương ứng. Marker mở bản xem trước và dẫn đến chi tiết. Các liên kết cũ chứa từ khóa hoặc preset vẫn vào màn tìm kiếm cũ.
- Danh sách ở route riêng. Quay lại giữ map, vùng xem và bộ lọc. Sắp xếp theo khoảng cách đường chim bay thực từ GPS hoặc giá. Khi chưa có GPS, thứ tự mặc định theo tên và ID. Giá chưa biết nằm cuối.
- Khi camera dừng, đợi 350 ms trước khi cập nhật truy vấn. Query dùng chung giữa bản đồ và danh sách, tải đủ các trang trong vòng tròn bao, bỏ trạm ngoài khung và gộp ID trùng. Tập kết quả đầy đủ được cache theo vùng xem. Danh sách lấy vùng mới nhất kể cả khi debounce chưa xong.
- Bộ lọc nháp chỉ áp dụng khi bấm Áp dụng. Trạng thái hoạt động/bảo trì kết hợp OR, điều kiện `is_24_7` là AND độc lập. Lọc trên cùng tập trạm đầy đủ để phân biệt không có trạm trong vùng với không có trạm phù hợp.

## Phạm vi API hiện tại

API trạm nhận bán kính tối đa 50 km. Ứng dụng yêu cầu phóng to khi vòng bao viewport vượt giới hạn. Việc thêm bounding box server-side cần được duyệt riêng. Bộ lọc tương thích VinFast/ô tô điện khác, lựa chọn AC/DC theo nhiều dải và sắp xếp công suất đang khóa kèm giải thích. Cần truy vấn tương thích và dữ liệu cổng theo lô để tránh suy ra theo tên operator hoặc gửi một request cho mỗi trạm. App dùng geocoding địa chỉ khi xác nhận tìm kiếm. Autocomplete VietMap và clustering chưa được tích hợp. Không thay đổi Backend, database hay dependency.

## Xác minh

Chạy trong thư mục mobile sau khi Expo sinh kiểu router:

```powershell
npx.cmd tsc --noEmit
npm.cmd run lint
npm.cmd run test:auth
npm.cmd run test:trips
node --test scripts/station-discovery.test.cjs
```

Kết quả kiểm thử cuối: TypeScript và lint đạt. 15 test đạt, gồm 7 test xác thực, 6 test hành trình và 2 test discovery. Expo export Android bundle thành công.

Test discovery mô phỏng API để kiểm tra dùng chung query key, lấy đủ trang, chuyển AbortSignal cho từng trang, loại trùng và cắt theo viewport, bộ lọc và giới hạn bán kính. Chưa chụp ảnh giao diện chạy thật. Khi có Android đăng nhập DRIVER, kiểm tra pan/zoom, tìm địa điểm, trạng thái từ chối GPS, bộ lọc nháp, hai luồng sắp xếp, quay lại từ chi tiết và tên tiếng Việt dài. Đối chiếu màn hình thực tế với Stitch, gồm vùng chạm, safe area và bàn phím.
