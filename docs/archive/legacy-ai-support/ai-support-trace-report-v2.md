# Runtime Trace Report v2 — GĐ0.5

## Phương pháp

- Harness `AiSupportIntegrationTests.runtimeTraceHarnessAcrossHttpAndSse` đi qua Spring Boot cổng HTTP ngẫu nhiên bằng JDK HttpClient. Mỗi turn gọi POST, đọc SSE đến terminal, rồi đọc canonical message qua GET. Kiểm tra header tương quan và terminal event thật.
- Spring thay `AiProvider` và `VietMapClient` bằng Mockito. Tool callback, Guard, Renderer, SQL và SSE dùng implementation thật. Fixture PostgreSQL tạm có 3 trạm VinFast, 2 trạm BYD, 2 xe thuộc cùng Driver, mẫu ATTO 3 có pin và công suất AC/DC. Danh mục thực tế là `vehicles_infor`.
- Chạy 9 kịch bản bắt buộc, gồm 10 chat turns và một phép so sánh kết quả của hai turn đã gửi. Có thêm hai ca đối chứng EMPTY. “Pass/Fail” trong bảng là mức đạt yêu cầu nghiệp vụ của câu hỏi. HTTP 202 và SSE COMPLETED chỉ cho thấy vòng đời đã hoàn thành, có thể với clarification hoặc fallback.
- Mock nhận các tool arguments theo kịch bản. Khi router trả lời trực tiếp hoặc yêu cầu làm rõ, provider mock không thể can thiệp. Kết quả vì vậy xác nhận hành vi Backend với args định trước. Cách model live tự chọn tool/args chưa được xác minh.

## Kết quả tổng quan

| Ca | Kết quả nghiệp vụ | Điểm chặn hoặc dữ liệu xác nhận |
| --- | --- | --- |
| 1. VinFast quanh Đại học Phenikaa trong 5km | Pass | search_stations tìm 3 bản ghi, Guard pass, 2 actions |
| 2. Sai chính tả “đại họ Phenikaa” | Fail | Guard từ chối `location_name` đã được mock sửa chính tả. Không có verified result |
| 3. “Cho tôi xem danh sách xe của tôi” | Pass | Tool-assisted; get_my_vehicles tìm 2 xe |
| 4. “Xe của tôi” | Pass | Direct Lookup; get_my_vehicles tìm cùng 2 xe, 0 lượt gọi provider |
| 5. ATTO 3, từ 20% đến 80%, 3500đ/kWh | Pass | estimate_charging_cost và verified result. Canonical content có 126.000 đồng |
| 6. VinFast rồi “Thế còn BYD thì sao?” | Pass lượt 1, fail lượt 2 | Lượt 1 có 3 trạm; lượt 2 router chọn CLARIFICATION, danh sách tool rỗng |
| 7. Thông tin ATTO 3 rồi “Xe này sạc DC được không?” | Pass lượt 1, fail lượt 2 | Lượt 1 Direct Lookup có dữ liệu. Lượt 2 router chọn CLARIFICATION trước provider |
| 8. So sánh 3 và 4 | Pass | Cùng Driver, cùng fixture, canonical content bằng nhau. Route khác nhau |
| 9. “Tìm trạm VinFast gần đây và xe tôi có sạc được không” | Fail | Hai required operations. Guard từ chối args GPS và xe sở hữu theo cách diễn đạt này. Cả hai retrieval chưa hoàn tất |
| 10a–10b. Địa danh không resolve và query không có trạm | Xác nhận bug | Hai status nguồn khác nhau đi vào EMPTY và cùng template |

## Phân tích nguyên nhân

1. **Ca 2 dừng trước handler.** `AiGroundingGuard.argumentsAllowed` đối chiếu tên với chuỗi token trong lời user. Mock dùng tên đã sửa chính tả nên phát `ARGUMENTS_NOT_GROUNDED`. Đây là lỗi kiểm chứng được với tham số mock. Chưa biết Groq/Gemini thật sẽ sửa, giữ nguyên hay hỏi lại.
2. **Ca 6b và 7b dừng tại router.** Cả hai có dữ liệu ở lượt trước, nhưng cách diễn đạt follow-up không khớp rule hiện tại. Không có tool call, vì vậy không thể quy lỗi sang VietMap, catalog, DB hoặc Guard.
3. **Ca 9 dừng tại người kiểm args.** Search yêu cầu GPS bằng `use_current_location`, trong khi “gần đây” không khớp whitelist cụm từ chỉ định vị hiện tại. Compatibility yêu cầu `own_vehicle` với câu “xe tôi”, trong khi mẫu hiện tại chờ cách gọi như “xe của tôi”. Dữ liệu về trạm và xe chưa được truy xuất bởi hai operation đó.
4. **EMPTY không đủ để phân biệt nguyên nhân.** Đối chứng 10a–10b giữ `status` gốc của handler và `lookup_outcome` riêng. Khi resolver không cho kết quả và khi query hợp lệ ra 0 trạm, Backend có thể trả cùng câu empty. Ca 2 ra `incomplete`, là một nhánh khác.
5. **Không xác nhận race SSE.** Harness nhận terminal event rồi GET canonical message cho mọi turn. Ở ca hoàn tất sớm, `started` có thể mang trạng thái COMPLETED rồi vẫn nhận `completed`. Chưa có trace trên điện thoại thật.

## Logging và rollback

`AI_RUNTIME_TRACE=true` bật JSON sau prefix `[AI_TRACE]`, mặc định tắt. Mỗi dòng mang `timestamp`, `correlation_id`, `message_id`, `conversation_id`, `step`. Dùng UUID của ASSISTANT được tạo qua transaction send làm correlation ID và trả header `X-Correlation-Id`. Replay idempotent giữ mã của cùng generation. Worker gắn MDC để đánh dấu trường Guard từ chối, SSE sử dụng ID canonical nên nối được cả khi stream đăng ký muộn và không cần lưu thêm schema hoặc map các UUID.

Các bước có log gồm router, tool call/result, grounding, required retrieval, renderer và SSE. `reason_code` của router phản ánh mode/operation; chưa phân biệt tất cả regex nội bộ. `field_rejected` gắn được cho các nhánh tên, GPS và xe sở hữu đang điều tra. Các nhánh Guard khác có thể hiện `UNCLASSIFIED`. Local clarification không chạy tool/guard. `args_keys` chỉ lấy key thuộc schema đã đăng ký, không ghi values, text, vị trí, địa chỉ, UUID user, prompt, API key hay provider response. Header HTTP mang thêm ID để truy vết, response body giữ nguyên. Tắt log bằng biến môi trường và restart. Các chất lượng nghiệp vụ vẫn nằm ở GĐ1 trở đi.

## Files, kiểm thử và bước tiếp theo

- Backend: thêm AiRuntimeTrace, nối AiGenerationManager, AiGroundingGuard, AiEventStream và header AiSupportController; cấu hình mặc định OFF trong application.yaml và .env.example.
- Tests: mở rộng AiSupportIntegrationTests với harness HTTP/SSE và fixture có cleanup. Lần đầu harness chạy đủ nhưng suite cũ lộ va chạm fixture ATTO 3. Đã tách cleanup fixture trước lần regression cuối.
- Đề xuất GĐ1 ưu tiên phân biệt resolve/filter failure với 0 kết quả, rồi giữ khả năng kiểm chứng tên và sửa hai kiểu follow-up được tái hiện. Dùng ca 1, 3–5, 8 làm regression. Chưa có bằng chứng để sửa SSE.

Maven clean verify: **104 test pass**, 0 failure/error/skip. Flyway test database lên V18.

## Trace đã thu

Các timeline dưới trích theo correlation ID. Nội dung user và values của tool args không xuất hiện trong JSON. “Ops” ghi số operation đã hoàn tất / số required.

| Ca / turn | Correlation ID | Trace log compact |
| --- | --- | --- |
| 1 | `3fa60ffa-ba67-4d42-87f0-52b9508b3be8` | TOOL_ASSISTED [search_stations] → SSE started → search_stations keys=location_name,operator_names,radius_km SUCCESS/FOUND n=3 → PASS VERIFIED → render:search_stations → Ops 1/1 → SSE completed |
| 2 | `efb97c3b-1de4-480a-86cd-0b95d70af8a4` | TOOL_ASSISTED [search_stations] → FAIL ARGUMENTS_NOT_GROUNDED location_name → search_stations keys=location_name,operator_names,radius_km ARGUMENTS_NOT_GROUNDED → incomplete → Ops 0/1 → SSE started → SSE completed |
| 3 | `83fbd13c-e4f6-4e9a-b2f6-6159f0fa4e0c` | TOOL_ASSISTED [get_my_vehicles] → SSE started → get_my_vehicles keys= SUCCESS/FOUND n=2 → PASS VERIFIED → render:get_my_vehicles → Ops 1/1 → SSE completed |
| 4 | `8b9541b3-4e33-4793-a010-0fb32dbc71d9` | DIRECT_LOOKUP [get_my_vehicles] → SSE started → get_my_vehicles keys= SUCCESS/FOUND n=2 → PASS VERIFIED → Ops 1/1 → render:get_my_vehicles → SSE completed |
| 5 | `5393e821-9ff4-46d3-b7d4-c77549fc2a58` | TOOL_ASSISTED [estimate_charging_cost, get_vehicle_model_details, search_vehicle_models] → estimate_charging_cost keys=initial_soc,price_vnd_per_kwh,target_soc,vehicle_name SUCCESS/FOUND → PASS VERIFIED → SSE started → render:estimate_charging_cost → Ops 1/1 → SSE completed |
| 6a | `f951f4fb-c81f-4d8c-bdf8-50d8478acbc5` | TOOL_ASSISTED [search_stations] → SSE started → search_stations keys=location_name,operator_names,radius_km SUCCESS/FOUND n=3 → PASS VERIFIED → render:search_stations → Ops 1/1 → SSE completed |
| 6b | `a8760c50-505c-442d-ab2e-1404d038f695` | CLARIFICATION [] → Ops 0/0 → clarify → SSE started → SSE completed |
| 7a | `e98263af-f6a6-493b-b719-a499aef7f258` | DIRECT_LOOKUP [get_vehicle_model_details] → get_vehicle_model_details keys=vehicle_name SUCCESS/FOUND → PASS VERIFIED → Ops 1/1 → render:get_vehicle_model_details → SSE started → SSE completed |
| 7b | `a3c1a03f-2dd9-4f27-81cd-111f9d8af5de` | CLARIFICATION [] → Ops 0/0 → clarify → SSE started → SSE completed |
| 9 | `6ee80cec-ef1f-4edc-a3ca-7cce100f1d2d` | TOOL_ASSISTED [check_vehicle_station_compatibility, get_station_details, get_vehicle_model_details, search_stations, search_vehicle_models] → FAIL ARGUMENTS_NOT_GROUNDED use_current_location → search_stations keys=operator_names,use_current_location ARGUMENTS_NOT_GROUNDED → FAIL ARGUMENTS_NOT_GROUNDED own_vehicle → check_vehicle_station_compatibility keys=own_vehicle ARGUMENTS_NOT_GROUNDED → incomplete → incomplete → Ops 0/2 → SSE started → SSE completed |
| 10a | `a6409661-493b-4351-b076-e0cac4b7f4fc` | TOOL_ASSISTED [search_stations] → search_stations keys=location_name,radius_km LOCATION_NOT_FOUND/EMPTY → PASS VERIFIED → empty → Ops 0/1 → SSE started → SSE completed |
| 10b | `d88ccb11-18db-44db-a830-dc07a532fa5a` | TOOL_ASSISTED [search_stations] → SSE started → search_stations keys=location_name,operator_names,radius_km NO_RESULTS/EMPTY n=0 → PASS VERIFIED → empty → Ops 0/1 → SSE completed |
| 8 | ID của ca 3 và 4 | `equivalent=true` trong test runtime |

JSON gốc của verdict ở ca 2:

```json
{"correlation_id": "efb97c3b-1de4-480a-86cd-0b95d70af8a4", "timestamp": "2026-12-02T08:45:38.778798800Z", "step": "grounding", "message_id": "efb97c3b-1de4-480a-86cd-0b95d70af8a4", "conversation_id": "5390af31-dc81-4d76-8674-cbf418e33c9f", "field_rejected": "location_name", "reason_code": "ARGUMENTS_NOT_GROUNDED", "verdict": "FAIL"}
```

## Điểm đối chiếu trong code

- [AiGenerationManager](../../../backend/src/main/java/com/smart/evcharging/backend/service/ai/AiGenerationManager.java), [AiIntentRouter](../../../backend/src/main/java/com/smart/evcharging/backend/service/ai/AiIntentRouter.java), [AiGroundingGuard](../../../backend/src/main/java/com/smart/evcharging/backend/service/ai/AiGroundingGuard.java).
- [StationAiTools](../../../backend/src/main/java/com/smart/evcharging/backend/service/ai/StationAiTools.java), [LookupEvidence](../../../backend/src/main/java/com/smart/evcharging/backend/service/ai/LookupEvidence.java), [AiBusinessReply](../../../backend/src/main/java/com/smart/evcharging/backend/service/ai/AiBusinessReply.java).
- [AiSupportIntegrationTests](../../../backend/src/test/java/com/smart/evcharging/backend/AiSupportIntegrationTests.java), [AiRuntimeTrace](../../../backend/src/main/java/com/smart/evcharging/backend/service/ai/AiRuntimeTrace.java), [AiEventStream](../../../backend/src/main/java/com/smart/evcharging/backend/service/ai/AiEventStream.java).
