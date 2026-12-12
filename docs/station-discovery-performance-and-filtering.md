# Bản đồ trạm sạc, bộ lọc và sắp xếp

## Nguyên nhân và thay đổi

Trước đây Android đã dùng `onRegionChangeComplete` và debounce 350 ms. Mỗi vùng xem tạo một query key. Màn hình chủ động truyền mảng rỗng cho map trong lúc chờ debounce, rồi query mới cũng không có dữ liệu cũ. Điều này tháo marker khỏi map dù khóa marker là ID trạm. Cùng nhánh hiển thị thông báo “Đang cập nhật trạm…” mỗi lần tải. Bộ lọc trạng thái và 24/7 được áp dụng ở Mobile. Nhóm hãng xe, công suất và sắp xếp công suất bị khóa do thiếu truy vấn Backend và `max_power_kw`.

- Map tiếp tục dùng sự kiện camera dừng và một debounce 350 ms khi ra ngoài vùng đã yêu cầu. Camera và lựa chọn trạm giữ độc lập với kết quả query. Map và marker được memo hóa, marker giữ ID khi có trong cả hai tập kết quả.
- Mobile tải vùng đệm 30% ở mỗi cạnh nếu vùng đệm vẫn nằm trong giới hạn tải. Vùng thấy và vùng tải được lưu riêng. Di chuyển bên trong vùng đệm không đổi query key. Khi quay về vùng đã cache, Mobile có thể tái sử dụng vùng còn mới dưới 45 giây của cùng bộ lọc. Query không còn observer được dọn sau 90 giây.
- Query dùng TanStack Query 5 và `placeholderData` chỉ lấy dữ liệu cùng bộ lọc. Khi lỗi, kết quả hoàn chỉnh gần nhất vẫn hiển thị và có thao tác thử lại. Khi thành công, kể cả kết quả rỗng, tập mới thay thế tập cũ. Áp dụng bộ lọc mới tách query key, chưa có cache cùng bộ lọc thì hiển thị trạng thái đang tải kết quả lọc. Một AbortSignal được truyền qua toàn bộ các trang của một lần tải.
- Toàn bộ các trang được hợp nhất theo ID trước khi công bố kết quả hoặc đánh dấu vùng cache có dữ liệu. Danh sách nhận cùng query key và chỉ lọc theo viewport thực tế trước khi sắp xếp. Trở về giữ nguyên camera. Chế độ sắp xếp được giữ trong cache của phiên Mobile khi mở lại danh sách.

## Contract Backend và quy tắc

`GET /api/stations` giữ contract cũ và bổ sung các query param tùy chọn. Vẫn phân trang bằng `page` và `size`. Không thêm migration hay endpoint. Các quy tắc hiển thị trạm, trạng thái active của operator trong truy vấn nâng cao, phân quyền và soft delete giữ nguyên.

| Tham số | Ý nghĩa |
| --- | --- |
| `south,north,west,east` | Bốn cạnh viewport, gồm hai biên. `west > east` biểu thị qua kinh tuyến 180°. Thiếu cạnh, vùng rỗng hoặc cạnh rộng hơn 2° trả 400. Mobile vẫn áp dụng giới hạn vòng bao 50 km. |
| `vehicleCategories` | `VINFAST`, `OTHER_EV`, hoặc cả hai, phân tách dấu phẩy. |
| `statuses` | Ví dụ `open,maintenance`. |
| `alwaysOpen` | `true` yêu cầu `is_24_7=true`, độc lập với trạng thái trạm. |
| `powerCategories` | `AC,DC_20_60,DC_60_120,DC_120_180,DC_ABOVE_180`. |
| `max_power_kw` | Field trả về của trạm. Giá trị null khi thiếu công suất hợp lệ. |

Các lựa chọn trong cùng nhóm được kết hợp OR. Các nhóm độc lập được kết hợp AND.

- **VinFast và ô tô điện khác:** Trạm khớp khi có ít nhất một mẫu xe đang tồn tại trong catalog của nhóm, hỗ trợ chuẩn của một cổng có loại đang active và trạng thái `available` hoặc `occupied`, đồng thời hãng của mẫu đó được phép sạc. Nhận diện VinFast bằng tên thương hiệu chuẩn trong catalog, bỏ khoảng trắng ở hai đầu và không phân biệt hoa thường. `OTHER_EV` xét các hãng catalog còn lại. Operator `closed` chặn truy cập. `open_to_specific` yêu cầu hãng thuộc `operator_allowed_brands`. Trạm `inherit` dùng chính sách operator, còn chính sách rõ ràng của trạm được áp dụng cùng giới hạn operator. Kết quả ở cấp nhóm chỉ xác nhận có mẫu phù hợp trong catalog. Không suy ra mọi xe của nhóm đều dùng được trạm.
- **Công suất:** Chỉ loại đầu sạc active. Với DC, hai điều kiện mode và công suất phải khớp trên cùng một cổng. Các dải là [20,60], (60,120], (120,180] và (180,+∞), đơn vị kW. DC dưới 20 kW không thuộc dải nào. AC xét theo loại thực trong database. Đây là bộ lọc cấu hình trạm nên gồm cổng bận, bảo trì hoặc ngừng phục vụ nếu loại đầu sạc còn active. Việc lọc cổng rảnh vẫn dùng điều kiện sẵn có của API.
- **Công suất tối đa:** Một truy vấn aggregate theo lô ID của trang lấy MAX từ cổng có công suất dương và loại đầu sạc active. Bao gồm cổng đang bận, bảo trì hoặc ngừng phục vụ. Đây là công suất được công bố. Không biểu thị cổng đang rảnh. Các điều kiện khả năng sử dụng và công suất dùng EXISTS, tránh nhân bản trạm khi nhiều cổng hoặc mẫu xe cùng khớp.
- **Sắp xếp:** Khoảng cách Haversine từ GPS, giá theo số VNĐ/kWh, hoặc công suất lớn nhất giảm dần. Giá và công suất chưa biết xếp cuối. Khi bằng nhau hoặc không có GPS, dùng tên rồi ID. Sắp xếp áp dụng cho toàn bộ kết quả đã tải trong viewport, không gọi VietMap Route hoặc Matrix.

## Kiểm tra đơn vị giá

Schema hiện tại dùng `stations.price_per_kwh DECIMAL(10,2)`. Form ADMIN nhập giá theo đ/kWh và gửi nguyên số. Backend trả nguyên giá và tính chi phí gợi ý bằng số kWh nhân giá này. Trong bản sao lưu ngày 03/12/2026 được phục hồi vào PostgreSQL tạm, 8 trạm lưu `3.86`, các mức còn lại là `6.00`, `6.50`, `7.00`, `8.00`, `8.64` và `9.90`. Bản sao lưu có 0 cổng DC dưới 20 kW. Dữ liệu cho thấy giá thấp có trong dữ liệu nguồn. Ý định nhập giá theo nghìn VNĐ chưa được xác nhận.

Danh sách và chi tiết dùng formatter chung cho VND, tối đa hai chữ số lẻ. `3.86` hiển thị **3,86 đ/kWh**, `3900` hiển thị **3.900 đ/kWh**. Giữ nguyên giá đang lưu. Nếu giá nguồn nhập sai đơn vị thì cả chi phí gợi ý cũng thấp tương ứng. Việc sửa dữ liệu nguồn cần xác nhận đơn vị và phạm vi bản ghi trước.

## File thay đổi

- Backend: `StationFilter.java`, `StationSearchFilters.java`, `StationServiceImpl.java`, `ConnectorRepository.java`, `StationResponse.java` và fixture HTTP trong `AuthIntegrationTests.java`.
- Mobile: `useViewportStations.ts`, `StationDiscoveryScreen.tsx`, `StationDiscoveryListScreen.tsx`, `StationMapCanvas.native.tsx`, `discoveryList.ts`, `stationSearch.ts`, `stations.ts`, `StationCard.tsx`, `stationPrice.ts` và `station-discovery.test.cjs`.

## Kiểm thử và giới hạn

- Backend `mvnw.cmd -B clean verify`: 53 test đạt trên PostgreSQL 18.4 tạm. Fixture HTTP kiểm tra bounds, hãng và chính sách operator, 24/7, trạng thái, các dải AC/DC và biên, kết hợp nhiều bộ lọc, số trạm duy nhất, MAX, giá và request cũ. Bộ test gợi ý, xác thực và VIP cũng chạy trong lần kiểm thử này.
- Mobile: TypeScript, ESLint và 24 test đạt. Expo export Android và build riêng Docker Backend thành công.
- Với API giả lập, hai observer dùng một request tổng cộng. Di chuyển thêm trong vùng đệm phát sinh **0 request**. Test QueryObserver giữ dữ liệu cũ qua các độ trễ 500, 1.000 và 2.000 ms, thay bằng tập rỗng khi thành công và hủy request cũ khi đổi query key. Test lỗi giữ dữ liệu cùng bộ lọc. Đây là kết quả kiểm thử query. Số request thực tế trước khi sửa, số lần remount marker native và FPS chưa được đo.
- Expo Go SDK 58 trên máy ảo Android với mock API: đếm request tải trạm trước và sau một lần kéo nhẹ là **2 → 2**, sau một lần kéo ra ngoài vùng đệm là **2 → 3**. Request thứ ba được đặt trễ 2.000 ms. Ảnh trong lần tải đó vẫn có marker cũ và không có thông báo tải che bản đồ. Danh sách nhận hai trạm trong khung và hiển thị đúng hai mức giá mẫu. Đã áp dụng sắp xếp công suất và quan sát trạm 120 kW chuyển lên trên trạm 60 kW.
- Chọn nháp VinFast, AC và DC 60–120 kW giữ số request ở **3 → 3**. Một lần Áp dụng gửi đúng một request có bộ lọc, **3 → 4**. Danh sách còn một trạm và giữ cách sắp xếp đã chọn sau khi quay về bản đồ rồi mở lại. Đã xem danh sách ở chế độ sáng và tối với tên trạm dài.
- Ảnh kiểm thử Android: [Bản đồ](/C:/Users/DELL/.codex/visualizations/2026/11/19/01a1f478-e6f5-71d3-8ac4-6faa4a06a7b8/chargeops-discovery-map.png) · [Trong lúc tải vùng mới](/C:/Users/DELL/.codex/visualizations/2026/11/19/01a1f478-e6f5-71d3-8ac4-6faa4a06a7b8/chargeops-discovery-refresh.png) · [Danh sách xếp theo công suất](/C:/Users/DELL/.codex/visualizations/2026/11/19/01a1f478-e6f5-71d3-8ac4-6faa4a06a7b8/chargeops-discovery-list-power.png).
- Ảnh bổ sung: [Nhiều bộ lọc đang chọn](/C:/Users/DELL/.codex/visualizations/2026/11/19/01a1f478-e6f5-71d3-8ac4-6faa4a06a7b8/chargeops-discovery-filters.png) · [Kết quả lọc chế độ tối](/C:/Users/DELL/.codex/visualizations/2026/11/19/01a1f478-e6f5-71d3-8ac4-6faa4a06a7b8/chargeops-discovery-dark.png).
- Kiểm tra trên điện thoại Android vật lý: bật định vị, chọn Vị trí của tôi và tìm địa chỉ để thử camera. Kéo nhẹ trong vùng đệm, kéo ra vùng khác rồi zoom nhanh. Với API giả lập, đặt độ trễ 500/1.000/2.000 ms và thử lỗi, kết quả rỗng. Kiểm tra marker cũ trong lúc tải, nút thử lại sau lỗi và marker bị loại sau lần tải thành công. Chọn nhiều chip trước khi Áp dụng, đổi các cách sắp xếp, rồi quay về bản đồ. Kiểm tra bản đồ và danh sách trong cả giao diện sáng và tối.
