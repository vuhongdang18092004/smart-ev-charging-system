# Rà soát kỹ thuật chuyên sâu: Gợi ý trạm sạc

## 1. Tóm tắt điều hành

Nội dung được rà soát dựa trên repository hiện tại. Luồng mobile gửi phương tiện, điểm xuất phát, điểm đến tùy chọn, các giá trị SOC và bán kính đến `POST /api/v1/suggestions/stations`; backend tải thông số phương tiện và các đầu nối tương thích đang hoạt động, tính phạm vi di chuyển, có thể gọi VietMap route/matrix, đánh giá tính khả thi sạc, xếp hạng các phương án trạm/đầu nối đủ điều kiện, rồi trả phản hồi được lưu trong phiên workflow ngắn hạn. Implementation không có field request tên `qMax`, `qRes`, `socStart` hoặc `corridorWidthKm`: các tên đó xuất hiện trong tài liệu/schema lưu trữ cũ, còn request đang hoạt động dùng `initialSoc`, `targetSoc`, `reserveSoc`, `searchRadiusKm` và `weights`.

Nhánh nhiều điểm sạc là nhánh lập kế hoạch thủ công: hệ thống trả các ứng viên trong hành lang và một điểm dự trữ, với `manualPlanningRequired=true`; hệ thống không tính ra chuỗi trạm tối ưu hoàn chỉnh. Các tham chiếu bên dưới dùng đường dẫn tương đối trong repository và số dòng.

## 2. Kiến trúc hệ thống

```mermaid
flowchart LR
  U[Driver] --> M[Mobile TripSetupForm]
  M --> S[tripWorkflowService]
  S --> C[TripWorkflowController]
  C --> W[TripWorkflowServiceImpl]
  W --> R[StationSuggestionServiceImpl]
  R --> DB[(PostgreSQL via StationSuggestionRepository)]
  R --> VM[VietMap route / matrix]
  R --> O[StationSuggestionResponse]
  O --> M2[Results map, cards, timeline]
```

```mermaid
sequenceDiagram
  participant D as Driver
  participant M as Mobile
  participant C as Controller
  participant W as Workflow service
  participant R as Suggestion service
  participant DB as PostgreSQL
  participant V as VietMap
  D->>M: Chọn phương tiện, điểm đi/đến, SOC, bán kính
  M->>C: POST /api/v1/suggestions/stations
  C->>W: request đã kiểm tra + principal
  W->>DB: tải phương tiện sở hữu và thông số
  W->>R: tính gợi ý
  R->>V: route (luồng có điểm đến)
  R->>DB: các cổng sạc tương thích, đang hoạt động
  R->>V: các chặng matrix cho ứng viên trong giới hạn
  R-->>W: mode, trạm, chỉ số, metadata
  W-->>M: suggestion_id + result
  M->>M: kiểm tra response và hiển thị bản đồ/danh sách
```

Frontend phụ trách nhập liệu, trình bày và tương tác. Backend phụ trách tính toán và lọc nghiệp vụ. PostgreSQL cung cấp dữ liệu phương tiện/trạm/đầu nối/giá/quyền truy cập. VietMap cung cấp hình học tuyến, khoảng cách/thời gian đường bộ và các chặng matrix. Nguồn: `TripWorkflowController.java:16-47`, `TripWorkflowServiceImpl.java:45-70`, `StationSuggestionServiceImpl.java:55-155`.

## 3. Luồng xử lý đầu cuối

Mobile `TripSetupForm` cung cấp điểm xuất phát, điểm đến tùy chọn, SOC bắt đầu/mục tiêu/dự trữ và bán kính (`mobile/src/features/trips/components/TripSetupForm.tsx:...`). `toSuggestionInput` kiểm tra phương tiện và tọa độ đã chọn, đổi phần trăm thành phân số và tạo JSON snake_case (`mobile/src/features/trips/utils/tripSuggestionInput.ts:7-21`). `tripWorkflowService.suggest` gửi request với timeout 60 giây và kiểm tra bằng Zod (`mobile/src/features/trips/services/tripWorkflowService.ts:10-31`). Controller kiểm tra body rồi ủy quyền xử lý (`backend/src/main/java/com/smart/evcharging/backend/controller/TripWorkflowController.java:22-26`). Workflow chọn weights mặc định `.4/.3/.3`, tải phương tiện thuộc sở hữu người dùng, gọi service gợi ý và lưu phiên tính toán (`TripWorkflowServiceImpl.java:45-70`).

Màn hình kết quả hiển thị phiên đã lưu trong cache; màn hình phân biệt `MULTI_STOP_REQUIRED` và điều khiển xem trước tuyến/lập kế hoạch thủ công (`mobile/src/features/trips/screens/TripSuggestionResultsScreen.tsx:47-52`). Các lời gọi preview/save/progress tiếp theo là những thao tác workflow riêng.

## 4. Phân tích đầu vào

| UI / đầu vào | Field JSON / DTO | Kiểu, bắt buộc và kiểm tra hợp lệ | Nguồn/sử dụng |
|---|---|---|---|
| Phương tiện | `user_vehicle_id` / `userVehicleId` | UUID, bắt buộc | Mobile chọn; quyền sở hữu kiểm tra tại `StationSuggestionRepository.fromOwnedVehicle` |
| Điểm xuất phát | `origin` | tọa độ bắt buộc, lat [-90,90], lng [-180,180], address tối đa 200 | UI/GPS hoặc vị trí chọn; dùng cho tuyến và bounds tìm kiếm |
| Điểm đến | `destination` | tùy chọn, tọa độ hợp lệ | UI; vắng mặt thì vào chế độ nearby |
| Pin ban đầu | `initial_soc` / `initialSoc` | phân số [0,1], bắt buộc | người dùng chỉnh slider; phạm vi ban đầu còn dùng được |
| SOC mục tiêu | `target_soc` / `targetSoc` | phân số [0,1], tùy chọn | UI; backend mặc định 0.85 |
| SOC dự trữ | `reserve_soc` / `reserveSoc` | phân số [0,0.5], tùy chọn | UI; backend mặc định 0.10 |
| Trọng số | `weights` | object tùy chọn `d,t,c` không âm; nếu có object thì cả ba field bắt buộc | backend mặc định `.4,.3,.3`, chuẩn hóa tổng bằng 1 |
| Bán kính tìm kiếm | `search_radius_km` / `searchRadiusKm` | số tùy chọn; workflow chỉ nhận 5,10,15,20 | chip UI; cấu hình mặc định 10 nếu thiếu |
| Top K | `top_k` / `topK` | số nguyên tùy chọn 1..20 | request; cấu hình mặc định 5, tối đa 20 |

DTO: `backend/src/main/java/com/smart/evcharging/backend/dto/request/StationSuggestionRequest.java:8-20`; ánh xạ UI: `mobile/src/features/trips/utils/tripSuggestionInput.ts:7-21`; mặc định/cấu hình: `backend/src/main/java/com/smart/evcharging/backend/config/StationSuggestionProperties.java:9-18`, `TripWorkflowServiceImpl.java:45-50`.

Dung lượng pin kWh, phạm vi NEDC, mức tiêu thụ kWh/km, công suất AC/DC tối đa, brand và loại đầu nối được tải từ phương tiện/catalog thuộc sở hữu người dùng, không gửi trực tiếp trong request. Cấu hình nội bộ gồm hệ số an toàn, SOC/bán kính/topK mặc định, giới hạn số ứng viên matrix/kích thước batch và sai số khoảng cách. `corridorWidthKm`, `qMax`, `qRes`, `socStart` KHÔNG phải field của request DTO. Tên DB cũ `q_max`/`soc_start` xuất hiện trong truy vấn trip đã lưu, không thuộc phép tính request hiện tại.

## 5. Các tình huống nghiệp vụ

| Tình huống | Implementation và kết quả |
|---|---|
| Tìm gần (không có điểm đến) | Mode `NEARBY`, trừ khi SOC ban đầu <= reserve thì là `INSUFFICIENT_INITIAL_RANGE`; tìm cổng tương thích gần đó, đánh giá matrix từ điểm xuất phát rồi xếp hạng. `StationSuggestionServiceImpl.java:130-145` |
| Đi thẳng | `distance <= initialRange` => `NO_CHARGE_REQUIRED`; bộ lọc gần đúng địa lý dùng khoảng cách ứng viên tới điểm đến và không trả kết quả matrix đường bộ. |
| Một điểm dừng | `distance <= initialRange + postChargeRange` => `SINGLE_STOP_POSSIBLE`; ứng viên phải trong tầm từ điểm xuất phát và tầm sau sạc tới điểm đến; VietMap matrix kiểm tra các chặng rồi mới xếp hạng. Nếu không có kết quả xếp hạng, mode đổi thành `NO_FEASIBLE_SINGLE_STOP`. |
| Cần nhiều điểm dừng | Vượt ngưỡng một điểm dừng => `MULTI_STOP_REQUIRED`; không xếp hạng chuỗi, trả ứng viên hành lang cùng điểm dự trữ pin và cờ lập kế hoạch thủ công. |
| Không tới được ứng viên / chặng đường không tới được | Kiểm tra năng lượng loại ứng viên; chặng matrix null làm tăng bộ đếm unreachable. |
| Tương thích đầu nối | SQL join với loại đầu nối phương tiện; đầu nối không tương thích bị loại trước khi chấm điểm ứng dụng. |
| Trạm/đầu nối/quyền truy cập không hoạt động | SQL yêu cầu trạm open, loại đầu nối active, đầu nối available/occupied, operator active và quyền truy cập hợp lệ. Trạng thái occupied vẫn được nhận; occupancy hiện tại không dự báo trạng thái lúc xe đến. |
| Nằm ngoài hành lang/bán kính | SQL lọc sơ bộ bằng bounding box, sau đó chiếu hình học tuyến và lọc theo bán kính. |
| Phương tiện không hợp lệ / không có loại đầu nối | `SUGGESTION_VEHICLE_INVALID` hoặc `SUGGESTION_COMPATIBILITY_UNKNOWN`, HTTP 400. |
| VietMap lỗi | map unavailable/auth/timeout/invalid/unreachable được ánh xạ thành business exception và HTTP status; client không thể hiện retry. |
| Request/bán kính/weights không hợp lệ | Bean validation hoặc workflow validation; bán kính phải là một trong 5/10/15/20. |

Không có trạng thái implementation tên `battery_dead_point`; response dùng `batteryReservePoint`. Enum chính xác: `StationSuggestionResponse.java` (xem source). Multi-stop không phải kế hoạch có thứ tự do backend tạo; chọn trạm/theo dõi tiến độ về sau thuộc workflow riêng.

## 6. Thuật toán và công thức toán học

### Năng lượng và phạm vi di chuyển

`RangeCalculator.calculate` dùng mức tiêu thụ của phương tiện nếu dương; nếu không thì dùng `batteryKWh / NEDCkm`. Mức tiêu thụ sau hệ số an toàn là `c = base * (1 + safetyFactor)`. Với pin `B` kWh, SOC bắt đầu `s`, dự trữ `r`, mục tiêu `t`:

\[R_0=\max(0,(s-r)B/c),\qquad R_1=(t-r)B/c.\]

Đơn vị: kWh/km và km. Mặc định hệ số an toàn 10%, dự trữ 10%, mục tiêu 85%. Không có hệ số tốc độ, tải trọng, độ dốc, giao thông hoặc thời tiết. Nguồn `RangeCalculator.java:10-26`.

Phân loại mode: không đủ nếu phạm vi ban đầu bằng 0 và SOC <= reserve; đi thẳng nếu khoảng cách tuyến <= R0; một điểm dừng nếu khoảng cách <= R0+R1; ngoài ra là nhiều điểm dừng (`StationSuggestionServiceImpl.java:194-209`). Số điểm dừng tối thiểu là `ceil(max(0, routeKm-R0)/R1)` (`StationSuggestionServiceImpl.java:75-80`).

SOC sau khi đi quãng `x` tuân theo implementation `Energy.socAfter` trong `SuggestionData.java` (đối chiếu source); kiểm tra khả thi từng trạm yêu cầu inbound <= R0+tolerance và outbound <= R1+tolerance (`FeasibilityChecker.java:22-29`).

### Tìm ứng viên và tính khả thi đầu nối/sạc

Bounds là bounding box lat/lon mở rộng gần đúng; tiếp đó chiếu lên tuyến và tính khoảng cách haversine (bán kính Trái Đất 6371.0088 km) để xác định khoảng cách đến tuyến (`CorridorFilter.java:25-38,41-59,79-85`). Bán kính tìm kiếm lấy từ request/cấu hình; không có field `corridorWidthKm`. SQL yêu cầu loại đầu nối tương thích và các điều kiện hoạt động/quyền truy cập (`StationSuggestionRepository.java:...`). Mặc định tối đa 30 ứng viên, batch size 9.

Công suất hiệu dụng là `min(vehicle AC/DC max kW, connector kW)` khi cả hai đều dương. Năng lượng sạc là `max(0, departureSOC-arrivalSOC)*batteryKWh`; thời gian phút = năng lượng/công suất hiệu dụng*60; chi phí = năng lượng*giá trạm (`FeasibilityChecker.java:31-42`). Đây là ước lượng công suất không đổi; không mô hình hóa đường cong sạc/tổn hao. Không dự báo occupancy.

### Xếp hạng và trọng số

Trọng số được chuẩn hóa theo tổng. Mỗi tiêu chí đang bật phải khác null. Chuẩn hóa min-max trên tập ứng viên là `(x-min)/(max-min)`, hoặc bằng 0 nếu tất cả bằng nhau. Điểm được tối thiểu hóa: `wd*distanceNorm + wt*timeNorm + wc*costNorm`; thứ tự phụ khi hòa là time, cost, distance, station UUID và connector UUID; sau đó loại trùng station và giới hạn topK (`StationRanker.java:10-63`). Thiếu metric có trọng số khiến phương án không đủ điều kiện. Với một điểm dừng, một cổng tham chiếu được chọn theo thứ tự ưu tiên công suất hiệu dụng trước khi xếp hạng (`StationSuggestionServiceImpl.java:...`).

### qMax / qRes

KHÔNG TÌM THẤY trong request hoặc thuật toán đang hoạt động dưới tên `qMax`/`qRes`. Không nên khẳng định chúng là tham số thuật toán. `q_max` được lưu từ legacy thuộc dữ liệu trip; nó khác `postChargeRange` hiện được tính toán.

## 7. Tích hợp VietMap

Base URL là `https://maps.vietmap.vn/api/`; key được tiêm từ cấu hình và không được ghi vào báo cáo. Routing: GET `route/v4`, `vehicle=car`, `points_encoded=false`, lặp tham số `point=lat,lng`; response `paths[0].distance` (mét), `time` (mili giây), `points` (hình học) được đổi sang km/phút và danh sách tọa độ (`VietMapClient.java:...`). Matrix: GET `matrix/v4` với endpoint + các trạm, `sources`/`destinations`, `annotation=distance`; nếu thiếu duration thì gửi request duration thứ hai. Chặng inbound và outbound được chia batch; mã unreachable trở thành chặng null. Giới hạn ứng viên và batch size là cấu hình ứng dụng. Timeout request được cấu hình; client này không có retry/cache. Workflow có route-leg cache cho các lời gọi preview, tách biệt với recommendation matrix.

Client có các method tìm kiếm/resolve địa điểm (`search/v4`, `place/v4`) nhưng không thuộc luồng gợi ý dựa trên tọa độ được quan sát. Giới hạn API và quota nhà cung cấp có thể dẫn đến unavailable. Nguồn `VietMapClient.java`.

## 8. Kiến trúc Backend theo tầng

| Tầng | Class / method | Trách nhiệm |
|---|---|---|
| Controller | `TripWorkflowController.suggest` | POST request, principal, validation |
| Workflow | `TripWorkflowServiceImpl.suggest` | giá trị mặc định, tải phương tiện sở hữu, session/cache |
| Service | `StationSuggestionServiceImpl.compute/calculate/evaluate` | rẽ nhánh tình huống, đánh giá ứng viên, tạo response |
| Repository | `StationSuggestionRepository.fromOwnedVehicle/ports` | tải phương tiện và lọc trạm/đầu nối bằng SQL |
| Integration | `VietMapClient.route/matrix/direction/get` | gọi HTTP route/matrix và ánh xạ lỗi |
| Algorithm | `RangeCalculator`, `FeasibilityChecker`, `CorridorFilter`, `StationRanker` | phạm vi, tính khả thi, hình học, chấm điểm |
| Config | `StationSuggestionProperties`, `VietMapProperties` | mặc định/timeout |

Xác thực dùng `Principal`; endpoint nằm dưới `/api/v1`; chi tiết cấu hình security chưa được mở rộng tại đây. Wrapper phản hồi là `ApiResponse<Suggestion>`.

## 9. Phân tích cơ sở dữ liệu

Repository gợi ý đọc `user_vehicles`, `users`, `vehicle_info` (thông qua `VehicleInfoRepository`), `vehicle_connector_types`, `stations`, `connectors`, `connector_types`, `operator_profiles`, `operator_allowed_brands`. SQL native lọc trạng thái trạm/operator, trạng thái/loại connector, bounding box và quyền theo brand. Không thấy thao tác ghi kết quả gợi ý trong `ports`; workflow lưu phiên tính toán tạm thời trong bộ nhớ ứng dụng. Cần đối chiếu schema với migration `V1`, `V4`, `V5`, `V12`, `V13`, `V14`; danh sách chính xác toàn bộ cột cuối cùng ngoài các cột truy vấn KHÔNG được tái hiện đầy đủ ở đây.

## 10. Phân tích Frontend

Màn hình mobile cung cấp phương tiện, điểm đi/đến, điều khiển SOC và bán kính 5/10/15/20 km; bước chuyển đổi kiểm tra điểm xuất phát/phương tiện bắt buộc và target>reserve. API dùng `axiosClient` dùng chung, timeout 60 giây, Accept-Language tiếng Việt và kiểm tra response bằng Zod (`tripWorkflowService.ts:10-31`). React Query/session state được màn hình kết quả sử dụng; bản đồ và sheet phối hợp trạm đang chọn và preview. Hiển thị tuyến dùng các component bản đồ trip. Ánh xạ đầy đủ từng field ra UI CHƯA ĐƯỢC XÁC MINH trong báo cáo tóm lược này.

## 11. Cấu trúc Output và Response

Success shape bên ngoài là `ApiResponse` chứa `data: {suggestion_id, result}`. Các field result: `tripId`, `mode`, `message`, `manualPlanningRequired`, `tripSummary`, `polyline`, `batteryReservePoint`, `stations`, `corridorStations`, `effectiveWeights`, `metadata` (DTO `StationSuggestionResponse.java`). Field của station gồm định danh/vị trí, danh sách/số connector, connector được chọn, công suất, khoảng cách đường bộ/địa lý, thời gian, năng lượng, SOC, chi phí, rank, score, tiêu chí thô/chuẩn hóa và nhãn khả thi/nguồn. Quy tắc bỏ field null áp dụng cho `tripId`; cách serialize null của DTO khác theo cấu hình Jackson.

```json
{
  "success": true,
  "data": {
    "suggestion_id": "<uuid>",
    "result": {
      "mode": "SINGLE_STOP_POSSIBLE",
      "manualPlanningRequired": false,
      "tripSummary": {"directDistanceKm": 180.0, "initialSoc": 0.8, "targetSoc": 0.85},
      "polyline": [], "batteryReservePoint": null,
      "stations": [], "corridorStations": [],
      "effectiveWeights": {"d": 0.4, "t": 0.3, "c": 0.3},
      "metadata": {}
    }
  }
}
```

Đây là ví dụ minh họa, không phải output runtime được ghi lại; xem các record chính xác để biết schema lồng đầy đủ. Các mode gồm `NO_CHARGE_REQUIRED`, `SINGLE_STOP_POSSIBLE`, `MULTI_STOP_REQUIRED`, `NO_FEASIBLE_SINGLE_STOP`, `INSUFFICIENT_INITIAL_RANGE` và `NEARBY` (`StationSuggestionResponse.java`).

## 12. Độ bao phủ kiểm thử và bằng chứng

Các test liên quan hiện có: `SuggestionAlgorithmsTest`, `StationSuggestionServiceTest`, `VietMapClientTest`, `StationRoutePreviewTest`, `RouteLegCacheTest`. Test chưa được chạy trong lần rà soát này; số lượng pass và coverage thực tế CHƯA ĐƯỢC XÁC MINH. Không tìm thấy test tự động riêng cho trip mobile trong các đường dẫn đã tìm. Không báo tỷ lệ pass nếu không có bằng chứng thực thi.

## 13. Hạn chế và đánh giá kỹ thuật

Xếp hạng dùng giá trị min-max tương đối trong batch ứng viên đủ điều kiện hiện tại, nên score phụ thuộc kịch bản. Kiểm tra khả thi đường bộ giới hạn ở các chặng matrix. Multi-stop là quy trình ứng viên hành lang cần lập kế hoạch thủ công, không phải chuỗi tuyến đã được giải. Thời gian sạc giả định công suất hiệu dụng không đổi và bỏ qua taper/tổn hao; occupancy lúc xe đến chưa biết; trạng thái trạm là ảnh chụp vận hành. Khoảng cách tuyến và hình học ứng viên phụ thuộc nhà cung cấp; mô hình năng lượng dùng mức tiêu thụ catalog/NEDC dự phòng cùng hệ số an toàn cố định. Vì vậy khả năng sẵn sàng production bị giới hạn bởi độ mới dữ liệu, mô hình sạc đơn giản, khả dụng/quota nhà cung cấp, phiên workflow lưu trong bộ nhớ và việc chưa chứng minh khả dụng vận hành trực tiếp.

## 14. Ví dụ tính toán

Chỉ nhằm minh họa, không phải kết quả runtime/test. Giả sử B=60 kWh, mức tiêu thụ=0.20 kWh/km, an toàn=10%, dự trữ=10%, mục tiêu=85%, SOC ban đầu=80%. `c=.22` sau điều chỉnh; `R0=(.8-.1)*60/.22=190.91 km`; `R1=(.85-.1)*60/.22=204.55 km`.

**Minh họa một điểm dừng:** tuyến 300 km. Quãng đường vượt R0 nhưng nhỏ hơn R0+R1 (395.46), nên được phân loại một điểm dừng. Ứng viên chỉ khả thi nếu chặng matrix từ điểm xuất phát <=190.91 km và từ trạm tới điểm đến <=204.55 km, trong phạm vi sai số. SOC đến được tính bằng `Energy.socAfter`; SOC rời trạm là max(arrival, .85). Sau đó áp dụng xếp hạng khoảng cách/thời gian/chi phí đã chuẩn hóa. Số liệu ứng viên là giả định.

**Minh họa nhiều điểm dừng:** tuyến 500 km. Tuyến vượt 395.46 km; số điểm dừng tối thiểu `ceil((500-190.91)/204.55)=2`. Backend trả mode lập kế hoạch thủ công và ứng viên hành lang/điểm dự trữ; backend không tính SOC qua hai lần dừng thành một hành trình tối ưu. Số liệu ứng viên là giả định.

## 15. Bảng thuật ngữ

- SOC: trạng thái sạc của pin, API biểu diễn dưới dạng phân số 0..1.
- NEDC: phạm vi catalog chỉ được dùng làm dự phòng để suy ra mức tiêu thụ.
- Corridor (hành lang): hình học tuyến cộng bán kính tìm kiếm ngang tuyến.
- Matrix: các chặng khoảng cách/thời gian đường bộ VietMap giữa điểm đi/đến và trạm ứng viên.
- WSM: mô hình tổng có trọng số dùng xếp hạng tiêu chí đã chuẩn hóa.
- Công suất hiệu dụng: giá trị dương nhỏ hơn giữa công suất phương tiện và connector.

## 16. Danh mục tham chiếu source code

- Request/controller: `backend/src/main/java/com/smart/evcharging/backend/dto/request/StationSuggestionRequest.java`; `.../controller/TripWorkflowController.java`
- Workflow/service/repository: `.../service/impl/TripWorkflowServiceImpl.java`; `.../service/impl/StationSuggestionServiceImpl.java`; `.../repository/StationSuggestionRepository.java`
- Thuật toán/nhà cung cấp: `.../service/suggestion/RangeCalculator.java`; `FeasibilityChecker.java`; `CorridorFilter.java`; `StationRanker.java`; `VietMapClient.java`
- Mobile: `mobile/src/features/trips/components/TripSetupForm.tsx`; `utils/tripSuggestionInput.ts`; `services/tripWorkflowService.ts`; `screens/TripSuggestionResultsScreen.tsx`
- Test: `backend/src/test/java/com/smart/evcharging/backend/service/suggestion/`

## 17. QUY TRÌNH XỬ LÝ CHI TIẾT TỪ INPUT ĐẾN OUTPUT

### 17.1. Sơ đồ thực thi

```mermaid
flowchart TD
  A[DriverHomeScreen và TripSetupForm] --> B[toSuggestionInput]
  B --> C[POST suggestions/stations]
  C --> D[TripWorkflowServiceImpl.suggest]
  D --> E[StationSuggestionRepository.fromOwnedVehicle]
  E --> F[computeForDriver và compute]
  F --> G[RangeCalculator và kiểm tra connector]
  G --> H{Có điểm đến?}
  H -->|Không| I[nearby]
  H -->|Có| J[VietMap route]
  J --> K[classify]
  K --> L[Lọc và đánh giá hoặc trả hành lang]
  I --> M[StationSuggestionResponse]
  L --> M
  M --> N[Lưu phiên và trả suggestion_id]
  N --> O[Zod và màn hình kết quả]
```

```mermaid
sequenceDiagram
  participant M as Mobile
  participant C as TripWorkflowController
  participant W as TripWorkflowServiceImpl
  participant R as StationSuggestionRepository
  participant S as StationSuggestionServiceImpl
  participant V as VietMapClient
  M->>C: POST /api/v1/suggestions/stations
  C->>W: suggest(email, request, locale)
  W->>R: fromOwnedVehicle
  R-->>W: Trip
  W->>S: computeForDriver
  S->>S: compute, calculate
  opt Có điểm đến
    S->>V: route
  end
  S->>R: ports theo vùng
  opt Có ứng viên cần matrix
    S->>V: matrix
  end
  S-->>W: StationSuggestionResponse
  W-->>M: suggestion_id và result qua Controller
```

```mermaid
flowchart TD
  A[Kiểm tra request và dữ liệu xe] --> B{Có điểm đến?}
  B -->|Không| C{SOC ban đầu <= dự trữ?}
  C -->|Có| D[INSUFFICIENT_INITIAL_RANGE]
  C -->|Không| E[NEARBY]
  B -->|Có| F[Gọi route]
  F --> G{R0 = 0 và SOC <= dự trữ?}
  G -->|Có| D
  G -->|Không| H{D <= R0?}
  H -->|Có| I[NO_CHARGE_REQUIRED]
  H -->|Không| J{D <= R0 + R1?}
  J -->|Có| K[Đánh giá một điểm dừng]
  K --> L{Có phương án được xếp hạng?}
  L -->|Có| M[SINGLE_STOP_POSSIBLE]
  L -->|Không| N[NO_FEASIBLE_SINGLE_STOP]
  J -->|Không| O[MULTI_STOP_REQUIRED]
```

### 17.2. Giai đoạn 1 — Mobile thu thập dữ liệu

`DriverHomeScreen` dùng `useTripDraft` và `TripSetupForm`. `TripPointField.resolve` lấy GPS qua `useCurrentPosition.locate` khi chọn GPS. Khi nhập địa chỉ, `resolveTripPoint` nhận cặp tọa độ hợp lệ hoặc dùng `Location.geocodeAsync` trên Android/iOS; Android yêu cầu quyền vị trí. Sửa văn bản sẽ xóa tọa độ đã giải. Nguồn `mobile/src/features/trips/components/TripPointField.tsx:29-76`, `mobile/src/features/trips/services/tripGeocoding.ts:8-30`.

`TripSetupForm` cho chỉnh SOC bằng slider, bật điểm đến và chọn bán kính. `initialTripDraft` đặt 100/85/10 cho SOC ban đầu/mục tiêu/dự trữ. Xe được chọn qua giao diện hồ sơ xe. `tripDraftSchema` kiểm tra UUID, tọa độ, phần trăm nguyên và bán kính. `toSuggestionInput` yêu cầu xe, tọa độ điểm xuất phát, tọa độ điểm đến nếu bật, và target > reserve. Mobile gửi SOC chia 100. Nguồn `mobile/src/features/trips/schemas/tripDraftSchema.ts:1-29`, `mobile/src/features/trips/utils/tripSuggestionInput.ts:7-23`.

| Bước | Thành phần | Input | Xử lý | Điều kiện kiểm tra | Output |
|---|---|---|---|---|---|
| 1 | `TripPointField.resolve` | GPS hoặc văn bản | Lấy tọa độ | Quyền GPS, phạm vi tọa độ | `TripPoint` |
| 2 | `TripSetupForm` | Xe, SOC, bán kính | Cập nhật draft | Slider giới hạn, lựa chọn bán kính | `TripDraft` |
| 3 | `TripRecommendations.suggest` | draft | Gọi `toSuggestionInput` rồi `mutateAsync` | Lỗi nhập liệu dừng gửi | Request |
| 4 | `tripWorkflowService.suggest` | Request | POST, kiểm tra Zod | Timeout 60 giây, schema hợp lệ | `TripSuggestion` |

Nguồn `mobile/src/features/trips/components/TripRecommendations.tsx:29-63`, `mobile/src/features/trips/services/tripWorkflowService.ts:10-31`.

Ví dụ JSON giả định, UUID minh họa. Mobile không gửi weights/topK trong hàm chuyển đổi này.

```json
{"user_vehicle_id":"00000000-0000-4000-8000-000000000001","origin":{"latitude":21.03,"longitude":105.85,"address":"A"},"destination":{"latitude":20.95,"longitude":106.68,"address":"B"},"initial_soc":0.8,"target_soc":0.85,"reserve_soc":0.1,"search_radius_km":10}
```

### 17.3. Giai đoạn 2 và 3 — Tiếp nhận và chuẩn bị

| Bước | Thành phần | Input | Xử lý | Điều kiện kiểm tra | Output |
|---|---|---|---|---|---|
| 1 | `TripWorkflowController.suggest` | JSON, `Principal` | `@Valid`, lấy email | DTO kiểm tra UUID, tọa độ, SOC, topK | Gọi workflow |
| 2 | `TripWorkflowServiceImpl.suggest` | Request | Kiểm tra bán kính, chọn weights | Chỉ 5/10/15/20; mặc định .4/.3/.3 | Trọng số |
| 3 | `StationSuggestionRepository.fromOwnedVehicle` | Email, UUID xe | SQL kiểm tra sở hữu, driver active | Không thấy trả NOT_FOUND 404 | ID mẫu xe |
| 4 | `withVehicle` | ID mẫu | `VehicleInfoRepository.findOne`, lấy brand, pin, NEDC, tiêu thụ, AC/DC | Mẫu chưa xóa; thiếu mẫu dẫn đến vehicle invalid | `Trip` |
| 5 | `StationSuggestionServiceImpl.compute` | `Trip` | Áp dụng topK và bán kính mặc định, đọc/chuẩn hóa weights | topK hợp lệ, tọa độ và bán kính hợp lệ | Dữ liệu đã kiểm tra |
| 6 | `RangeCalculator.calculate` | Thông số xe, SOC, cấu hình | Tính c, R0, R1 | Pin và c dương, target > reserve | `Energy` |
| 7 | `hasConnectorTypes` | modelId | Kiểm tra bảng loại đầu nối | Không có thì HTTP 400 | Kiểm tra hạn mức rồi tính |
| 8 | `calculate` | `Energy`, `Trip` | Chọn nearby hoặc gọi route | destination null hay có | Nhánh xử lý |

Nguồn `backend/src/main/java/com/smart/evcharging/backend/controller/TripWorkflowController.java:18-26`, `TripWorkflowServiceImpl.java:56-72`, `StationSuggestionRepository.java` (`fromOwnedVehicle`, `withVehicle`), `StationSuggestionServiceImpl.java:59-86`, `RangeCalculator.java:10-26`. `Principal` được sử dụng ở Controller. Chi tiết bộ lọc bảo mật toàn hệ thống tại đây `NOT VERIFIED`.

Năng lượng sử dụng trên chặng là \(E=d\,c\) kWh. SOC sau chặng \(s'=s-dc/B\), theo `SuggestionData.Energy.socAfter:35-39`. Năng lượng khả dụng trước mức dự trữ là \(\max(0,s-r)B\). Các công thức R0 và R1 ở mục 6. Hệ số và giá trị mặc định lấy từ `StationSuggestionProperties.java:9-18`.

### 17.4. Phân biệt các phép đo khoảng cách

| Tiêu chí | Đường chim bay / hình học | Đường bộ VietMap |
|---|---|---|
| Nguồn | Tọa độ từ request và DB | Route hoặc Matrix từ VietMap |
| Phương pháp | Haversine và phép chiếu trên đoạn polyline | Mạng đường do VietMap xử lý |
| Đầu vào | Vĩ độ, kinh độ | Các điểm và hồ sơ `vehicle=car` |
| Đơn vị | km | API trả mét và thời gian, đổi sang km/phút |
| Mục đích | Lọc sơ bộ, khoảng cách đến tuyến, chọn sơ bộ | Phân loại tuyến và kiểm tra chặng khi có Matrix |
| Vị trí | `CorridorFilter`, `withinOriginRadius`, `candidate` | `VietMapClient.route/matrix` |
| Phản ánh đường xe đi | Không | Ước lượng theo mạng đường |

```mermaid
flowchart LR
  P[Tọa độ trạm] --> G[Haversine và phép chiếu]
  G --> F[Lọc sơ bộ theo bán kính]
  F --> M[VietMap Matrix khi cần]
  M --> E[Kiểm tra năng lượng theo chặng đường bộ]
```

| Vị trí | Hai điểm | Loại | Nguồn | Mục đích |
|---|---|---|---|---|
| `CorridorFilter.bounds:25-38` | Biên tọa độ | Hộp bao gần đúng | Tọa độ, bán kính km | Lọc SQL sơ bộ |
| `CorridorFilter.distance:79-85` | Hai tọa độ | Haversine | Bán kính Trái Đất 6371.0088 km | Khoảng cách địa lý |
| `CorridorFilter.project:41-59` | Trạm và từng đoạn tuyến | Chiếu cục bộ rồi Haversine | Polyline route | Chọn điểm chiếu gần nhất |
| `withinOriginRadius:192-200` | Xuất phát và trạm | Haversine | Tọa độ | Lọc bán kính |
| `candidate:319-324` | Trạm và điểm đến | Haversine | Tọa độ | Lọc sơ bộ |
| `calculate:86-111` | A → B | Đường bộ | Route | Phân loại D |
| `evaluate:209-246` | A → S, S → B | Đường bộ khi có Matrix | VietMap | Kiểm tra R0/R1 |
| `evaluate:238-266` | Tổng chặng và tuyến gốc | Tổng khoảng cách | Matrix hoặc xấp xỉ nhánh direct | Tiêu chí xếp hạng |
| `view:325-347` | Tổng chặng trừ D | Độ vòng đường | Kết quả đánh giá | `detourKm` khi có dữ liệu đường bộ |

Phép chiếu tính tỷ lệ trên từng đoạn bằng tọa độ có hiệu chỉnh cos vĩ độ, chặn tỷ lệ trong [0,1], nội suy điểm rồi chọn khoảng cách Haversine nhỏ nhất. Khoảng cách đến polyline không phải quãng đường lái xe tới tuyến. Khoảng cách dọc tuyến được quy đổi theo tỷ lệ chiều dài hình học với `route.distanceKm`. SQL dùng điều kiện lat/lng BETWEEN, không thấy phép tính khoảng cách không gian trong `ports`.

### 17.5. Điểm phân nhánh

**NEARBY.** `calculate` gọi `nearby` khi không có destination. Nếu initialSoc <= reserveSoc thì `INSUFFICIENT_INITIAL_RANGE`, không truy vấn nhóm trạm. Nếu đủ, tìm theo hộp quanh origin, lọc Haversine <= radius, kiểm tra tầm ban đầu, gọi Matrix một chiều cho ứng viên đã giới hạn, tính SOC và sạc rồi xếp hạng. Không gọi Route. Nguồn `StationSuggestionServiceImpl.java:153-170,209-246`.

**NO_CHARGE_REQUIRED.** `classify` so D từ Route với R0. Khi D <= R0, tìm trạm tùy chọn gần destination. Điều kiện sơ bộ và đánh giá dùng `D + khoảng cách địa lý S→B <= R0 + tolerance`. Đây là xấp xỉ, không kiểm tra đường bộ A→B→S bằng Matrix. Danh sách không có nghĩa xe cần sạc. Khi chọn trạm, `stationRoute` có thể lấy Route từ B đến S để xem trước. Nguồn `StationSuggestionServiceImpl.java:85-115,202-244`, `TripWorkflowServiceImpl.java:102-122`.

**SINGLE_STOP_POSSIBLE.** Khi R0 < D <= R0+R1, tìm trạm trong bán kính origin giới hạn bởi R0. Lọc địa lý A→S <= R0 và S→B <= R1, có sai số. `preselect` giới hạn ứng viên trước Matrix nếu cần. Matrix trả hai chặng có hướng. `FeasibilityChecker.evaluate` kiểm tra lại khoảng cách đường bộ, tính SOC đến, SOC rời và SOC đích. Mỗi connector được tính sạc; chọn connector có công suất hiệu dụng cao nhất và hòa theo UUID. Sau đó WSM xếp hạng trạm. Không có phương án đủ điều kiện xếp hạng thì đổi thành `NO_FEASIBLE_SINGLE_STOP`. Nguồn `StationSuggestionServiceImpl.java:192-307`, `FeasibilityChecker.java:20-42`.

```mermaid
flowchart TD
  A[Trạm trong bán kính A] --> B[Lọc tầm địa lý]
  B --> C[Chọn tối đa maxMatrixCandidates]
  C --> D[Matrix A tới S và S tới B]
  D --> E{Đủ chặng và đủ pin?}
  E -->|Không| F[Loại ứng viên]
  E -->|Có| G[Tính sạc từng connector]
  G --> H[Chọn công suất hiệu dụng cao nhất]
  H --> I[Kiểm tra tiêu chí và xếp hạng WSM]
  I --> J{Có kết quả?}
  J -->|Không| K[NO_FEASIBLE_SINGLE_STOP]
  J -->|Có| L[SINGLE_STOP_POSSIBLE]
```

**MULTI_STOP_REQUIRED.** Khi D > R0+R1, Route cung cấp polyline. `CorridorFilter` tạo hộp bao tuyến, chiếu từng trạm lên đoạn gần nhất, lọc khoảng cách tới tuyến <= bán kính, sắp theo khoảng cách dọc tuyến rồi UUID. `reservePoint(R0)` nội suy trên polyline theo tỷ lệ chiều dài hình học/đường bộ. Đây là `batteryReservePoint`, không có field `battery_dead_point`. Gợi ý trả `corridorStations`, không gọi Matrix cho nhánh này, không tự thêm trạm hay cập nhật SOC tuần tự. Số điểm tối thiểu là ước lượng `ceil(max(0,D-R0)/R1)`, chưa chứng minh có trạm phù hợp.

```mermaid
flowchart TD
  A[D > R0 + R1] --> B[Polyline từ Route]
  B --> C[Hộp bao và SQL lọc]
  C --> D[Chiếu và lọc theo bán kính]
  D --> E[Sắp theo vị trí dọc tuyến]
  E --> F[Tính batteryReservePoint]
  F --> G[Trả corridorStations và manualPlanningRequired]
  G --> H[Người dùng chọn trạm trong luồng riêng]
  H --> I[POST trips/progress hoặc preview]
  I --> J[Kiểm tra từng chặng được chọn]
```

### 17.6. Vòng lặp và tính toán

Mã giả dưới đây tóm tắt `StationSuggestionServiceImpl.evaluate:209-276`.

```text
lọc sơ bộ ứng viên theo tầm địa lý
chọn danh sách giới hạn nếu cần
nếu không direct và danh sách không rỗng, lấy Matrix
với mỗi ứng viên được chọn:
    bỏ nếu thiếu chặng đường bộ cần thiết
    kiểm tra khoảng cách với R0, R1 và sai số
    tính SOC đến và rời trạm
    với mỗi connector tương thích:
        tính công suất, năng lượng, thời gian và chi phí
    nếu một điểm dừng: chọn connector có công suất cao nhất
    giữ phương án nếu đủ dữ liệu cho tiêu chí có trọng số
chuẩn hóa và xếp hạng, loại trùng trạm, lấy topK
```

`StationRanker.rank:33-53` chuẩn hóa từng tiêu chí bằng min-max trên tập đủ điều kiện. Tổng có trọng số càng nhỏ càng tốt. Khi hòa so thời gian, chi phí, khoảng cách, UUID trạm và connector. Với trọng số 0, tiêu chí null không loại phương án. `FeasibilityChecker.evaluate:22-29` dùng \(s_{arr}=s_0-d_{in}c/B\), \(s_{dep}=\max(s_{arr},t)\), \(s_{end}=s_{dep}-d_{out}c/B\).

Vòng lặp nhiều điểm người dùng chọn nằm ở `TripWorkflowServiceImpl.calculatePlan:172-228`. Mỗi lượt tải connector tại trạm, lấy Route từ điểm trước, kiểm tra dự trữ, tính SOC đến, chọn connector có công suất và giá hợp lệ, cộng thời gian/chi phí và cập nhật SOC rời. Sau vòng lặp kiểm tra chặng cuối. `checkProgress:155-170` cho phép kết quả một phần; `partial:230-244` trả điểm giới hạn nếu chặng vượt tầm. `preview` yêu cầu kế hoạch hợp lệ. `save:252-268` lưu phương án thủ công đã xác minh. Đây là vòng kiểm tra thứ tự đã chọn, không phải thuật toán tự tìm thứ tự trạm.

### 17.7. Thời điểm gọi VietMap

| Thời điểm | Nhánh | API | Dữ liệu gửi | Dữ liệu dùng | Mục đích |
|---|---|---|---|---|---|
| Tạo gợi ý | Có destination | `route/v4` | A, B | distance, time, points | D, hình học tuyến |
| Đánh giá | Nearby | `matrix/v4` | A và các S | distances, durations | A→S |
| Đánh giá | Một điểm | `matrix/v4` | A và các S; B và các S | distances, durations | A→S và S→B |
| Gợi ý | Direct hoặc multi | Không gọi Matrix | — | — | Direct dùng xấp xỉ địa lý; multi trả hành lang |
| Chọn trạm | Nearby/direct | Route qua `stationRoute` | A→S hoặc B→S | Chặng đường bộ | Xem trước |
| Xem trước / cập nhật | Một điểm hoặc thủ công | Route qua `calculatePlan` | Các cặp điểm liên tiếp | Chặng đường bộ | Kiểm tra SOC |
| Lưu | Phương án đã xác minh | Không gọi VietMap trong `save` | planId | Preview đã lưu tạm | Ghi phương án |

`VietMapClient.route:99-130` đọc `paths[0]`, đổi mét/1000 và mili giây/60000. `matrix:132-151` chia nhóm, `direction:153-183` yêu cầu khoảng cách và gửi thêm yêu cầu thời gian nếu thiếu durations. Với n ứng viên, batch mặc định 9 và tối đa 30 ứng viên, số nhóm là ceil(n/9). Nearby có một hướng, một điểm có hai hướng. Mỗi hướng có một hoặc hai HTTP request tùy durations trong phản hồi. Số phần tử được đếm theo n cho mỗi truy vấn khoảng cách/thời gian, khác số HTTP request. Nguồn `StationSuggestionProperties.java:9-18`. Không có cache Matrix trong client. `TripWorkflowServiceImpl.route:48-50` dùng `RouteLegCache` cho các chặng xem trước, và `suggest:66-70` nạp tuyến gốc vào cache phiên.

Thiếu distances hoặc sai kích thước matrix gây lỗi dữ liệu; phần tử null hoặc mã không tìm được đường có thể trở thành chặng null và bị loại. Route thiếu hình học hợp lệ gây lỗi phía nhà cung cấp. Xem `VietMapClient.java:103-130,153-183,217-293`.

### 17.8. Chuỗi gọi Backend và Mobile

```mermaid
flowchart TD
  C[TripWorkflowController.suggest] --> W[TripWorkflowServiceImpl.suggest]
  W --> R[StationSuggestionRepository.fromOwnedVehicle]
  R --> V[VehicleInfoRepository.findOne]
  W --> S[StationSuggestionServiceImpl.computeForDriver]
  S --> E[RangeCalculator.calculate]
  S --> P[StationSuggestionRepository.hasConnectorTypes và ports]
  S --> M[VietMapClient.route và matrix theo nhánh]
  S --> F[FeasibilityChecker và StationRanker]
  S --> O[StationSuggestionResponse]
```

Các mũi tên thể hiện quan hệ gọi theo nhánh, không phải tất cả đều xảy ra ở mọi yêu cầu. Thứ tự thực thi chi tiết nằm ở mục 17.3 và 17.5. `StationSuggestionRepository.withVehicle` ánh xạ dữ liệu entity sang `Trip`; `StationSuggestionServiceImpl.view` ánh xạ kết quả sang DTO (`StationSuggestionRepository.java`, `StationSuggestionServiceImpl.java:325-353`).

Mobile đi từ `DriverHomeScreen` → `TripSetupForm` / `TripPointField` → `TripRecommendations.suggest` → `toSuggestionInput` → React Query `useMutation` → `tripWorkflowService.suggest` → `axiosClient` → `tripSuggestionResponseSchema.safeParse`. Khi thành công, `setQueryData` lưu phiên theo suggestion_id và mở `TripSuggestionResultsScreen`. Màn hình phối hợp `TripRouteMap`, `TripResultsSheet`, `TripResultsPanel` và lựa chọn trạm. `useStationPreview` lấy tuyến xem trước; giao diện định dạng và phối hợp lựa chọn, còn SOC và xếp hạng do backend tính. Nguồn `mobile/src/features/profile/screens/DriverHomeScreen.tsx:35-65`, `mobile/src/features/trips/components/TripRecommendations.tsx:29-63`, `mobile/src/features/trips/screens/TripSuggestionResultsScreen.tsx:32-52,112-127`.

### 17.9. Ba ví dụ mô phỏng

Các ví dụ dưới đây dùng dữ liệu giả định, không phải kết quả gọi VietMap hay chạy hệ thống. Tọa độ A=(21.03,105.85), B=(20.95,106.68) chỉ minh họa đầu vào. Khoảng cách đường bộ được giả định độc lập để diễn giải nhánh. Xe giả định B=60 kWh, tiêu thụ 0.20 kWh/km, hệ số 0.10, SOC đầu 0.80, dự trữ 0.10, mục tiêu 0.85. Sau điều chỉnh c=0.22 kWh/km, năng lượng dùng trước dự trữ =42 kWh, R0=190.91 km, R1=204.55 km.

**Ví dụ 1 — Không cần sạc.** Giả sử Route trả D=150 km. DTO và quyền sở hữu hợp lệ. D <=190.91 nên mode `NO_CHARGE_REQUIRED`. Năng lượng 150×0.22=33 kWh, SOC đích =0.80−33/60=0.25. Nếu trạm S cách B theo địa lý 5 km, D+5=155 <=190.91, trạm qua kiểm tra năng lượng gần đúng; giá và công suất còn quyết định khả năng xếp hạng. Không gọi Matrix. Response có tóm tắt tuyến, SOC đích và danh sách tùy chọn nếu đủ tiêu chí.

**Ví dụ 2 — Một điểm sạc.** Giả sử D=300 km. Vì 190.91<300<=395.46, tìm trong bán kính origin và lọc tầm địa lý trước Matrix. Giả sử S qua lọc và Matrix trả A→S=150 km, S→B=160 km. SOC đến =0.80−150×0.22/60=0.25. SOC rời=0.85, năng lượng sạc=(0.85−0.25)×60=36 kWh. Xe DC tối đa 100 kW, cổng 80 kW nên công suất hiệu dụng 80 kW, thời gian 36/80×60=27 phút. Giá giả định 3000/kWh, chi phí 108000. SOC đích =0.85−160×0.22/60≈0.2633. Giả sử thời gian lái 180 phút, tổng 207 phút và tổng 310 km. Nếu có ứng viên thứ hai với tổng 320 km, 220 phút, chi phí 120000, chuẩn hóa hai bộ thành (0,0,0) và (1,1,1). Với weights .4/.3/.3, điểm là 0 và 1. S đứng trước nếu cả hai đủ điều kiện. Response `SINGLE_STOP_POSSIBLE` chứa các trạm đã xếp hạng.

**Ví dụ 3 — Nhiều điểm sạc.** D giả định 500 km >395.46. Mode `MULTI_STOP_REQUIRED`, số dừng tối thiểu ceil((500−190.91)/204.55)=2. Route cung cấp polyline và hệ thống trả các trạm trong hành lang, điểm dự trữ tương ứng R0. Giả sử người dùng chọn hai trạm có chặng đường bộ lần lượt 160, 180, 170 km. SOC đến trạm 1 =0.80−160×0.22/60≈0.2133, sạc tới 0.85 cần 38.2 kWh. SOC đến trạm 2 =0.85−180×0.22/60=0.19, sạc tới 0.85 cần 39.6 kWh. SOC đích =0.85−170×0.22/60≈0.2267. Tổng 510 km gồm đường vòng giả định. Mỗi chặng vượt ngưỡng dự trữ. Nếu chặng 2 dài 210 km, SOC đến =0.85−210×0.22/60=0.08 <0.10, `progress` trả kết quả một phần tại giới hạn. Cổng được chọn theo công suất hiệu dụng và yêu cầu có giá trong `calculatePlan`. Hệ thống kiểm tra thứ tự người dùng gửi, chưa tự tìm hai trạm này.

| Lần lặp giả định | Điểm | Chặng đường bộ | Năng lượng tiêu thụ | SOC đến | Xử lý |
|---|---|---:|---:|---:|---|
| 1 | Trạm 1 | 160 km | 35.2 kWh | 0.2133 | Sạc 38.2 kWh, SOC rời 0.85 |
| 2 | Trạm 2 | 180 km | 39.6 kWh | 0.19 | Sạc 39.6 kWh, SOC rời 0.85 |
| Chặng cuối | B | 170 km | 37.4 kWh | 0.2267 | Đủ dự trữ |

### 17.10. Trường hợp lỗi và giới hạn xác minh

| Điều kiện | Hành vi | Nguồn |
|---|---|---|
| Request không hợp lệ | `@Valid` kiểm tra DTO trước khi gọi workflow | `StationSuggestionRequest.java:8-20`, `TripWorkflowController.java:22-26` |
| Không sở hữu xe hoặc xe không tồn tại | `NOT_FOUND`, HTTP 404 | `StationSuggestionRepository.fromOwnedVehicle`, `TripWorkflowServiceImpl.java:62-64` |
| Thiếu loại đầu nối của mẫu xe | `SUGGESTION_COMPATIBILITY_UNKNOWN`, HTTP 400 | `StationSuggestionServiceImpl.java:76` |
| Không có trạm đủ điều kiện | Danh sách có thể rỗng; riêng nhánh một điểm đổi sang `NO_FEASIBLE_SINGLE_STOP` | `StationSuggestionServiceImpl.java:112-115,153-170` |
| Thiếu chặng Matrix | Loại ứng viên và tăng bộ đếm unreachable | `StationSuggestionServiceImpl.java:230-237` |
| Route/Matrix lỗi hoặc dữ liệu sai | Ánh xạ lỗi nhà cung cấp trong `VietMapClient.get`, kiểm tra hình học ở `readRoute` | `VietMapClient.java:114-137,156-183,240-293` |
| Chặng thủ công vượt dự trữ | `progress` có thể trả phần đi được và điểm giới hạn; `preview` kiểm tra nghiêm ngặt | `TripWorkflowServiceImpl.java:137-170,181-226,230-244` |

Chi tiết bộ lọc xác thực và toàn bộ ánh xạ lỗi HTTP toàn hệ thống vẫn `NOT VERIFIED` trong phần mở rộng này. Các số liệu ví dụ là giả định. Chưa chạy thử với VietMap hoặc dữ liệu vận hành thực tế.
