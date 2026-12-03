# Trace AI Support — Giai đoạn 0

## Phạm vi và mức bằng chứng

Năm câu mẫu được phân tích theo code hiện tại. Báo cáo dùng mã nguồn, kết quả JUnit có sẵn. Không có request ID, tool arguments hoặc SSE log của một lần lỗi thật. Vì vậy các điểm rớt ở tầng provider/VietMap/DB được đánh dấu theo điều kiện, không suy diễn thành sự cố đã xác nhận. Yêu cầu GĐ0 vừa đề cập thêm JSON logging vừa cấm sửa code. Tôi ưu tiên giữ nguyên code, đối chiếu các log sẵn có và ghi rõ khoảng trống.

## Kết quả theo câu

| Câu | Router và tool | Trace tiếp theo | Điểm rớt và kết quả |
| --- | --- | --- | --- |
| “Tìm trạm VinFast quanh Đại học Phenikaa trong 5km” | TOOL_ASSISTED / STATION_SEARCH, chỉ search_stations | Guard kiểm location_name/area, tên và số; tool giải địa danh qua VietMap nếu có location_name; StationService.search áp filter vào DB | Cụm “trong 5km” không khớp mẫu bắt buộc bán kính `RADIUS` (hiện nhận “bán kính”, “trong vòng”, “radius”). Số 5 vẫn có thể được kiểm qua `KM` nếu model điền. Mẫu `LOCATION` cũng không dùng “trong 5km” làm dấu kết thúc địa danh. Nếu model bỏ radius, guard không chặn riêng lỗi đó. Nếu gộp phần khoảng cách vào tên, VietMap có thể không resolve. Nếu đưa VinFast vào brand_names thay vì operator_names, áp chính sách lọc khác. Runtime cụ thể UNKNOWN. |
| “Tìm trạm sạc vinfast gần đại họ phenikaa bán kính 5km” | TOOL_ASSISTED / STATION_SEARCH, chỉ search_stations | Model có thể chép “đại họ phenikaa” hoặc sửa thành “đại học phenikaa”. Guard `mentions` đối chiếu chuỗi token liền nhau theo lời user. | **Lỗi điều kiện xác định được từ source.** Args `location_name=Đại học Phenikaa` không xuất hiện nguyên token trong câu sai chính tả, sẽ trả ARGUMENTS_NOT_GROUNDED trước VietMap/DB. Giữ nguyên typo thì guard có thể cho qua; VietMap resolve được hay không UNKNOWN. |
| “Cho tôi xem danh sách xe của tôi” | TOOL_ASSISTED / MY_VEHICLES_READ, chỉ get_my_vehicles | Mẫu direct không bao phủ cụm này. Model được cấp tool cụ thể, Manager phải nhận verified result mới render danh sách. Handler gọi UserVehicleService theo driver. | Câu hỏi đi qua provider dù tác vụ chỉ đọc xe cá nhân. Provider không gọi tool, lỗi admission hoặc args sai có thể dẫn đến incomplete/error trước khi lấy danh sách. Chỉ khi handler xác nhận entries rỗng mới kết luận EMPTY. Không có bằng chứng DB thật rỗng. |
| “Xe của tôi” | DIRECT_LOOKUP / MY_VEHICLES_READ, get_my_vehicles, args rỗng | Manager gọi handler trực tiếp, UserVehicleService đọc page của owner; guard kiểm evidence rồi Java render. | Không gửi model. Nếu câu 3 lỗi còn câu 4 đọc được với cùng tài khoản, điều đó khoanh vùng sự khác biệt ở nhánh provider/args, nhưng hiện chưa có cặp kết quả runtime để xác nhận. |
| “Sạc BYD ATTO 3 từ 20% lên 80% hết bao nhiêu tiền nếu giá 3500đ/kWh” | TOOL_ASSISTED / CHARGING_COST_ESTIMATION. Required estimate_charging_cost; thêm search_vehicle_models và get_vehicle_model_details. | Model cần điền tên, initial_soc=0.2, target_soc=0.8, price_vnd_per_kwh=3500. Mẫu direct yêu cầu cấu trúc câu giá khác. Guard kiểm chữ đ sau fold, giá theo regex PRICE và SOC. Tool đọc EV catalog và tính chi phí từ giá giả định. | Kiểm tra điều kiện code: fold “đ” thành “d”, regex giá nhận 3500d ngay trước slash. Không có căn cứ rằng cách viết giá này tự nó bị từ chối. Có thể thất bại nếu model không cung cấp đúng args, danh mục thiếu xe/pin, hoặc mới có điện năng nhưng thiếu chi phí bắt buộc. Actual outcome UNKNOWN. |

## Root cause analysis

1. **Đã xác định nhánh hay mất thông tin trước khi truy vấn VietMap/DB.** Tên được chỉnh lỗi chính tả có thể bị từ chối bởi điều kiện exact token của `AiGroundingGuard.argumentsAllowed`. Guard trả trạng thái về adapter, Manager chưa gọi handler. Do đó không thể dùng phản hồi thiếu kết quả để suy ra không có trạm. Với câu radius đầu, heuristic bắt buộc giữ điều kiện của người dùng thiếu một mẫu diễn đạt.
2. **Đã xác định trường hợp “không có” dù chưa chạy truy vấn trạm.** `StationAiTools.search` có thể trả LOCATION_NOT_FOUND trước `stations.search`. Bộ phân loại `LookupEvidence.outcome` quy cả LOCATION_NOT_FOUND, UNKNOWN_OPERATOR, UNKNOWN_BRAND, UNKNOWN_CONNECTOR và NO_RESULTS thành EMPTY. `AiBusinessReply.render` dùng cùng thông báo empty cho outcome đó. Đây là nhầm lẫn giữa không resolve được đầu vào và truy vấn trạm hợp lệ trả 0 hàng. MAP_UNAVAILABLE/ERROR đã có nhóm ERROR riêng. Thiếu kết quả hoặc guard chặn có thể dẫn đến incomplete, khác EMPTY.
3. **Đã xác định phụ thuộc vào wording.** Hai câu đọc xe vào hai mode khác nhau dù cùng handler nghiệp vụ. Chưa có bằng chứng lỗi UserVehicleService, sai owner hoặc danh mục DB thực sự rỗng.
4. **SSE chưa xác nhận có race.** Luồng có snapshot và canonical GET phía Mobile. Không có request ID/app event timeline tương ứng với lỗi. Các test hiện có bao phủ late subscriber/replay, chưa chứng minh có lỗi mất terminal ở ca đang điều tra.

## Đối chiếu structured logging hiện có

| Bước | Có sẵn | Dữ liệu còn thiếu |
| --- | --- | --- |
| Router | `[AI_ROUTE] intent_resolved`, `tools_selected` | Reason code chỉ rõ rule đã match |
| Tool/guard | `arguments_rejected`, log outcome trong luồng lookup, token audit shape/count nếu bật | Field/constraint nào bị từ chối; nguồn lỗi resolve địa danh vs filter vs query |
| Required | `completion_guard` với required/completed/fallback | Operation và field còn thiếu có reason |
| Render / SSE | `generation_terminal`, mã lỗi, message ID | Renderer template ID và evidence outcome; receive/reconcile timeline phía Mobile |

Nếu được làm ở GĐ1, ưu tiên log JSON bằng mã lý do, tên operation, outcome, count và correlation ID. Với args chỉ ghi key, kiểu, field bị chặn, kích thước hoặc số lượng; tránh exact coordinates, địa chỉ riêng, UUID khách hàng, prompt và credential. Không cần nới grounding để chẩn đoán.

## Kiểm thử, rủi ro và bước kế tiếp

- Dựa trên báo cáo JUnit hiện có: `AiSupportIntegrationTests` có 19 pass, không fail/error. Đây là kết quả trước đó của dự án. Phép chạy độc lập router không cho kết quả trong phiên này, nên cả năm trace được suy từ source. Không sử dụng production DB hay provider thật.
- GĐ0 chỉ thêm báo cáo, không thêm log instrumentation, đổi prompt, API, DB, flags hoặc component. Không có thay đổi runtime cần rollback.
- GĐ1 nên ưu tiên tái hiện bằng provider mock với args có/không sửa typo, giữ nguyên bán kính, xác minh trường hợp resolve địa danh thất bại khác hoàn toàn query trả 0. Sau đó kiểm thử hai wording đọc xe với cùng dữ liệu và chỉ sửa trường hợp đã có bằng chứng. Giữ chính sách xác thực và confirmation. Chưa đủ dữ liệu để đề xuất sửa SSE.

## Source đối chiếu

- [AiIntentRouter.route/direct](../../../backend/src/main/java/com/smart/evcharging/backend/service/ai/AiIntentRouter.java), [AiGroundingGuard.argumentsAllowed/searchConstraints](../../../backend/src/main/java/com/smart/evcharging/backend/service/ai/AiGroundingGuard.java).
- [StationAiTools.search](../../../backend/src/main/java/com/smart/evcharging/backend/service/ai/StationAiTools.java), [LookupEvidence.outcome](../../../backend/src/main/java/com/smart/evcharging/backend/service/ai/LookupEvidence.java), [AiBusinessReply.render](../../../backend/src/main/java/com/smart/evcharging/backend/service/ai/AiBusinessReply.java).
- [AiGenerationManager.toolAssisted/completedRetrieval](../../../backend/src/main/java/com/smart/evcharging/backend/service/ai/AiGenerationManager.java), [DriverAiTools](../../../backend/src/main/java/com/smart/evcharging/backend/service/ai/DriverAiTools.java), [EvKnowledgeTools](../../../backend/src/main/java/com/smart/evcharging/backend/service/ai/EvKnowledgeTools.java), [useAIStream](../../../mobile/src/features/ai-chat/hooks/useAIStream.ts).
