# API gợi ý trạm sạc

## Tính gợi ý từ bản nháp

`POST /api/v1/suggestions/stations` dùng Bearer token của DRIVER và nhận thông số trực tiếp. Backend giải quyết `user_vehicle_id` từ xe cá nhân thuộc tài xế và đọc thông số kỹ thuật từ mẫu xe. Giá trị pin dùng tỷ lệ 0–1.

```json
{
  "user_vehicle_id": "10000000-0000-4000-8000-000000000001",
  "origin": {"latitude": 21.028511, "longitude": 105.804817, "address": "Hà Nội"},
  "destination": {"latitude": 20.844911, "longitude": 106.688084},
  "initial_soc": 0.4,
  "target_soc": 0.85,
  "reserve_soc": 0.1,
  "weights": {"d": 0.4, "t": 0.3, "c": 0.3},
  "search_radius_km": 10,
  "top_k": 5
}
```

Mức pin dự phòng tùy chỉnh từ 0 đến 0,50. Pin mục tiêu phải lớn hơn mức dự phòng. Nếu thiếu tham số tùy chọn, backend dùng mặc định cho pin mục tiêu, pin dự phòng, trọng số, phạm vi và Top-K. Chỉ chấp nhận `search_radius_km` bằng 5, 10, 15 hoặc 20. Mặc định là 10 km. Khi `destination` là null hoặc được bỏ qua, bán kính tính từ điểm bắt đầu. Khi đủ pin đi thẳng, bán kính tính từ điểm đến. Nhánh một trạm lọc bounding box và Haversine quanh điểm bắt đầu với bán kính `min(searchRadiusKm, R0)`, rồi kiểm tra hai chặng đường bộ bằng Matrix. Nhánh nhiều trạm dùng bán kính làm khoảng cách tối đa từ trạm đến đường tuyến. Nếu nhánh một trạm không có kết quả khả thi, API trả `NO_FEASIBLE_SINGLE_STOP`. Nhánh `NEARBY` dùng Matrix chiều điểm bắt đầu → trạm để kiểm tra pin và xếp hạng. Nếu pin bằng hoặc dưới mức dự phòng, kết quả là `INSUFFICIENT_INITIAL_RANGE`. Nhánh này không gọi Route và không tạo tuyến giả.

Phản hồi `data` gồm `suggestion_id` tạm và `result` theo định dạng của thuật toán, gồm tóm tắt, kết quả xếp hạng và hình học tuyến nếu có đích. Luồng tính toán không ghi bảng hành trình.

## Xem tuyến đến trạm đã gợi ý

Tài xế gửi `POST /api/v1/suggestions/stations/route` với `{"suggestion_id":"<UUID>","station_id":"<UUID>"}`. Backend lấy điểm đầu chặng từ phiên còn hiệu lực của tài xế, kiểm tra trạm thuộc kết quả xếp hạng, còn quyền truy cập, có cổng tương thích và tọa độ chưa thay đổi. Không nhận tọa độ từ client.

- `NEARBY` trả chặng A → S (`ORIGIN_TO_STATION`).
- `NO_CHARGE_REQUIRED` trả chặng B → S (`DESTINATION_TO_STATION`). Tuyến A → B vẫn là hành trình chính. Backend dùng SOC tại B để kiểm tra quãng đường thực tế đến S.

Kết quả gồm `suggestion_id`, `station_id`, `mode`, `segment`, `polyline`, `distance_km`, `drive_time_min`, `total_distance_km`, `total_drive_time_min`, `energy_feasible` và `soc_on_arrival` (null nếu không thể đến trạm vì hết pin). Tổng bao gồm cả A → B nếu đi qua B. Chặng xem thêm vẫn được hiển thị kèm cảnh báo nếu vi phạm pin dự phòng. Endpoint này không cấp `plan_id`.

Xem chặng đến trạm và xem phương án một trạm dùng chung giới hạn 30 yêu cầu/phút/tài xế trên mỗi tiến trình, độc lập với quota gợi ý. Mobile chờ 400 ms khi chọn trạm và dùng lại dữ liệu hiển thị trong 3 phút theo phiên, trạm và cổng. Không tự gửi lại yêu cầu gợi ý khi nhận 404.

## Cache chặng đường trên Backend

Backend kiểm tra chủ phiên trước khi tra cứu. Khóa gồm UUID phiên, tọa độ chính xác theo chiều đi, provider, Route v4, loại xe và tùy chọn hình học. Tuyến A → B được đưa vào cache khi tạo gợi ý có điểm đến. Xem lại tuyến gốc vẫn dùng snapshot của gợi ý. Khi tính phương án mới, Backend đọc lại dữ liệu trạm và cổng, kiểm tra pin và tính chi phí kể cả khi đã có tuyến.

Mỗi chặng chỉ lưu danh sách điểm bất biến, số km và số phút trong 5 phút từ lúc ghi. Giới hạn 64 chặng mỗi phiên, 512 chặng mỗi tiến trình và 16 MiB ước tính theo 512 byte mỗi chặng cộng 48 byte mỗi điểm. Backend loại chặng ít được dùng gần đây nhất khi vượt giới hạn. Việc dọn chạy lúc truy cập và mỗi phút. Các giới hạn này không bao gồm bộ nhớ lưu gợi ý, phương án hay các request đang xử lý.

Tối đa 32 chặng khác nhau đang tải đồng thời qua cache trên mỗi tiến trình. Các yêu cầu cùng khóa chờ chung kết quả. Tuyến lỗi không được lưu. Progress và preview thủ công dùng chung giới hạn riêng 30 yêu cầu/phút/tài xế, kể cả khi có cache. Khi nhận 429, người dùng cần chờ rồi chủ động thử lại. Xem log DEBUG của RouteLegCache, VietMapClient và TripWorkflowServiceImpl để đối chiếu hit, miss, số lần chờ chung, loại bỏ, hết hạn, trọng số và thời gian. Khởi động lại tiến trình làm mất cả ba cache Backend.

## Xem trước và lưu hành trình

Trong chế độ `MULTI_STOP_REQUIRED`, mobile gửi `POST /api/v1/trips/progress` ngay khi thêm hoặc chỉnh danh sách có từ 1 đến 5 điểm dừng. API yêu cầu `source=manual` và `station_id` cho mỗi điểm dừng. `connector_id` là tùy chọn. Khi thiếu, backend chọn cổng tương thích đủ dữ liệu tính sạc có công suất hiệu dụng cao nhất. Hai trạng thái `available` và `occupied` được xét ngang nhau. Nếu bằng công suất, chọn UUID nhỏ hơn theo thứ tự Java. Cổng tham chiếu chỉ dùng để ước tính, không giữ chỗ. Khi có `connector_id`, backend kiểm tra và dùng cổng được chỉ định. Kết quả gồm `reachable`, `beyond_reserve`, `remaining_range_km` và các điểm dừng đã kiểm tra. Nếu một chặng đến trạm vượt tầm pin, `blocked_station` cho biết trạm bị chặn. Nếu chỉ chặng cuối đến đích vượt tầm pin, ứng dụng giữ các trạm đã chọn để người lái có thể thêm trạm tiếp theo. Backend chỉ cấp `preview.plan_id` khi toàn bộ hành trình khả thi. Người lái xác nhận lưu ở bước riêng.

1. Gọi `POST /api/v1/trips/preview` với `suggestion_id`, `source` và `stops`. Phương án `suggested` chấp nhận một cổng tương thích thuộc trạm trong kết quả một điểm dừng và được kiểm tra lại khi xem trước. Danh sách rỗng cho phương án đi thẳng dùng lại tuyến A → B đã có. Phương án `manual` chỉ nhận với kết quả `MULTI_STOP_REQUIRED` do Backend tính và có từ 2 đến 5 cặp `station_id`, `connector_id` theo thứ tự muốn ghé. Các phương án lưu cần có điểm đến.
2. Backend tính Route cho từng chặng, kiểm tra quyền dùng trạm và chuẩn cổng, rồi tính pin, thời gian và chi phí. Backend trả `plan_id`, hình học và chỉ số đã tính để tài xế xác nhận. Xem trước dùng Route thực tế theo từng chặng nên các chỉ số có thể khác ước tính Matrix ban đầu.
3. Gọi `POST /api/v1/trips` với `{"plan_id":"..."}` sau khi người dùng xác nhận. Chỉ bản xem trước thủ công có mode `MULTI_STOP_REQUIRED` được lưu. Backend dùng bản xem trước đã xác thực của tài xế để ghi một `trips`, một `route_plans` và các `route_stops` trong cùng transaction. API trả HTTP 201 với `trip_id` và `route_plan_id`.

Mã gợi ý và xem trước dùng bộ nhớ tiến trình backend, tồn tại tối đa 10 phút và có thể hết sớm khi cache đầy hoặc backend khởi động lại. Thiếu công suất hoặc giá sạc làm phương án có điểm dừng không đủ dữ liệu để lưu. Thời gian chờ chưa có nguồn dữ liệu và được lưu null cho hành trình có điểm sạc. Hành trình lưu dùng chỉ số từ bản xem trước đã xác nhận. Hạng và điểm WSM để trống với phương án thủ công.

Migration V14 bổ sung mức pin dự phòng, liên kết tùy chọn tới xe cá nhân và hình học phương án. Bản ghi trước V14 giữ mẫu xe cũ và nhận mặc định pin dự phòng 0,10. V15 đổi tên `trips.corridor_width_km` thành `search_radius_km` và giữ các giá trị lịch sử, kể cả giá trị ngoài bốn lựa chọn mới. Chỉ khi xác nhận lưu, backend mới ghi bán kính đã dùng của kết quả.

## Tính lại hành trình đã lưu

`POST /api/v1/trips/{tripId}/suggest-stations?topK=5` tiếp tục nhận UUID của hành trình đã tồn tại và Bearer token của DRIVER sở hữu hành trình. Không gửi body. Cả hai API gợi ý dùng chung thuật toán và trả trường snake_case.

## Cấu hình

Đặt `VIETMAP_DEFAULT_API_KEY` trong môi trường Backend. Chỉ cần khóa dịch vụ có quyền Route và Matrix. Khóa không đi vào nội dung phản hồi hay log của client. Không cần khóa hiển thị bản đồ.

| Thuộc tính | Mặc định |
|---|---:|
| app.station-suggestion.energy-safety-factor | 0.10 |
| app.station-suggestion.reserve-soc | 0.10 |
| app.station-suggestion.default-target-soc | 0.85 |
| app.station-suggestion.default-search-radius-km | 10 |
| app.station-suggestion.default-top-k / max-top-k | 5 / 20 |
| app.station-suggestion.max-matrix-candidates | 30 |
| app.station-suggestion.matrix-batch-size | 9 trạm + 1 đầu tuyến |
| app.station-suggestion.distance-tolerance-km | 0.001 |
| vietmap.connect-timeout / request-timeout | 2s / 5s |

Đối chiếu giới hạn tài khoản và số điểm tối đa trước khi đổi kích thước batch. Giới hạn trên không phải hạn mức VietMap. Mỗi phép tính dùng một Route. Nhánh một điểm sạc gọi Matrix khi còn ứng viên, mỗi batch dùng hai hướng và bổ sung tối đa một yêu cầu thời gian cho mỗi hướng nếu phản hồi khoảng cách không có thời gian.

- [Route v4](https://maps.vietmap.vn/docs/map-api/route-version/route-v4/) gửi các `point=lat,lng`, `vehicle=car`, `points_encoded=false`. Đổi mét sang km và mili giây sang phút. Đọc cả GeoJSON `points.coordinates` theo thứ tự kinh độ, vĩ độ và mảng trực tiếp theo thứ tự vĩ độ, kinh độ được mô tả trong tài liệu.
- [Matrix v4](https://maps.vietmap.vn/docs/map-api/matrix-version/matrix-v4/) dùng các chỉ số `sources` và `destinations` bắt đầu từ 0, phân cách bằng dấu chấm phẩy. Đổi mét sang km, giây sang phút. Ô null thể hiện hướng không đến được. `matrix_elements_requested` tính cả yêu cầu bổ sung nếu có.
- [Giới hạn theo tài khoản VietMap](https://maps.vietmap.vn/docs/map-api/console/usage-limitation/)

## Phân loại và mô hình tính

Đọc `trips.vehicle_id → vehicles_infor.id` và chuẩn cổng từ `vehicle_connector_types`. Không suy ra chuẩn cổng từ hãng. Trạm mở và chưa xóa, đơn vị vận hành đang hoạt động, loại cổng đang bật. Cổng `available` và `occupied` được xét. Quyền `inherit` lấy từ hồ sơ đơn vị vận hành. Quyền đóng hoặc danh sách hãng giới hạn của đơn vị vận hành vẫn được áp dụng. Trạm có quyền truy cập hiệu lực chưa xác định được loại khỏi đề xuất. Giờ mở cửa theo ETA chưa được đánh giá.

Tiêu thụ cơ sở lấy từ thông số xe, hoặc pin chia quãng đường NEDC nếu thiếu. Mức tiêu thụ điều chỉnh bằng giá trị cơ sở nhân `(1 + safety factor)`. Quãng đường ban đầu tính từ SOC khởi hành đến SOC dự trữ, còn quãng đường sau sạc tính từ SOC mục tiêu đến SOC dự trữ. SOC là tỷ lệ 0–1.

Tìm kiếm quanh một điểm lấy bounding box rồi lọc chính xác bằng Haversine. Nhánh một trạm giữ đại diện theo các khoảng bán kính quanh điểm xuất phát khi cần giới hạn ứng viên Matrix, rồi bổ sung theo tổng khoảng cách địa lý, khả năng tính giá và công suất. Tìm kiếm hành lang dùng phép chiếu cục bộ và tỷ lệ hóa theo chiều dài Route để sắp xếp các ứng viên dọc tuyến.

Công suất hiệu dụng là min(công suất cổng, giới hạn AC/DC của xe). Sạc đến SOC mục tiêu nếu SOC đến trạm thấp hơn mục tiêu. Thời gian sạc là năng lượng nạp chia công suất rồi nhân 60. Giá ước tính bằng năng lượng nạp nhân `stations.price_per_kwh`, không gồm phí cầu đường hoặc phụ phí. Công suất chưa rõ, giá chưa rõ và thời gian chờ chưa rõ trả về null. Tổng thời gian đi qua trạm không tính thời gian chờ chưa rõ và mô hình chưa xét đường cong sạc hoặc công suất chia sẻ.

WSM yêu cầu `trips.weights` có đủ `d/t/c` hữu hạn, không âm, tổng dương. Chuẩn hóa trọng số theo tổng. Trước khi chấm điểm `SINGLE_STOP_POSSIBLE`, mỗi trạm chỉ giữ một cổng theo quy tắc công suất hiệu dụng và UUID như trên. Cổng phải có công suất hiệu dụng hợp lệ kể cả khi chỉ chấm khoảng cách. Với `NEARBY` và `NO_CHARGE_REQUIRED`, mọi phương án cổng khả thi vẫn tham gia chấm điểm. Chuẩn hóa Min–Max từng tiêu chí trên tập phương án này, tiêu chí đồng nhất nhận 0. Cổng thiếu tiêu chí có trọng số dương bị loại, thống kê thiếu dữ liệu nằm trong metadata. Sắp điểm tăng dần, rồi theo thời gian, giá, khoảng cách và ID. Giữ cổng tốt nhất mỗi trạm và lấy Top-K. Điểm thấp hơn tốt hơn trong cùng tập đánh giá, không so trực tiếp giữa các chuyến.

| Mode | Ý nghĩa |
|---|---|
| NO_CHARGE_REQUIRED | Đủ pin đi thẳng. Có thể trả đề xuất gần điểm đến bằng khoảng cách địa lý ước tính, không gọi Matrix. |
| SINGLE_STOP_POSSIBLE | Có đề xuất một trạm với cả hai hướng đường bộ và SOC đạt yêu cầu. |
| NO_FEASIBLE_SINGLE_STOP | Chưa tìm được trạm đủ điều kiện xếp hạng trong tập đã xét. Xem thống kê cắt ứng viên và các lý do loại. |
| MULTI_STOP_REQUIRED | Cần nhiều lần sạc theo mô hình. Trả các trạm trong hành lang, số điểm dừng tối thiểu lý thuyết và điểm chạm SOC dự trữ. |
| INSUFFICIENT_INITIAL_RANGE | SOC bằng hoặc thấp hơn SOC dự trữ. Trả thông tin hỗ trợ đánh giá tiếp, không coi chuyến đi đã khả thi. |

Nhánh nhiều trạm và nhánh pin ban đầu không đủ có thể trả `corridor_stations` theo thứ tự dọc tuyến. Danh sách này không đánh giá khả thi của một chuỗi sạc. Tất cả chế độ chỉ đọc dữ liệu và không ghi `route_plans` hoặc `route_stops`.

## Ví dụ gọi API

Chuẩn bị bốn hành trình kiểm thử thuộc cùng tài khoản. Thay các UUID minh họa và token trước khi gọi.

```sh
BASE=http://localhost:8080/api/v1/trips
TOKEN=YOUR_DRIVER_BEARER_TOKEN
# TH1
curl -X POST -H "Authorization: Bearer $TOKEN" "$BASE/00000000-0000-4000-8000-000000000001/suggest-stations"
# TH2
curl -X POST -H "Authorization: Bearer $TOKEN" "$BASE/00000000-0000-4000-8000-000000000002/suggest-stations?topK=3"
# TH3
curl -X POST -H "Authorization: Bearer $TOKEN" "$BASE/00000000-0000-4000-8000-000000000003/suggest-stations"
# Không tìm được phương án một điểm dừng
curl -X POST -H "Authorization: Bearer $TOKEN" "$BASE/00000000-0000-4000-8000-000000000004/suggest-stations"
```

Phản hồi rút gọn minh họa cho chế độ không cần sạc:

```json
{
  "success": true,
  "data": {
    "trip_id": "00000000-0000-4000-8000-000000000001",
    "mode": "NO_CHARGE_REQUIRED",
    "manual_planning_required": false,
    "trip_summary": {"direct_distance_km": 75, "direct_drive_time_min": 65, "initial_soc": 0.4},
    "polyline": [{"latitude": 10.0, "longitude": 106.0}, {"latitude": 10.0, "longitude": 106.6}],
    "stations": [],
    "metadata": {"matrix_elements_requested": 0, "candidate_search_truncated": false}
  }
}
```

| HTTP | Trường hợp |
|---|---|
| 400 | Dữ liệu chuyến đi, cấu hình trọng số, Top-K hoặc thông số xe không hợp lệ. Chưa có cấu hình chuẩn cổng. |
| 401 / 403 | Chưa xác thực / sai vai trò. |
| 404 | Chuyến đi không tồn tại, đã xóa hoặc thuộc tài khoản khác. |
| 422 | VietMap không tìm thấy đường đi trực tiếp. |
| 502 | Phản hồi upstream không hợp lệ hoặc khóa dịch vụ bị từ chối. |
| 503 | VietMap tạm không khả dụng, giới hạn yêu cầu, thiếu khóa hoặc vượt số điểm. |
| 504 | Hết thời gian chờ upstream. |
