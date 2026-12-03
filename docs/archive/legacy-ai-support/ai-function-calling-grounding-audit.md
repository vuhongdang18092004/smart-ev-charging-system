# Audit Function Calling và xác thực nguồn dữ liệu ChargeOps

## 1. Tóm tắt

BYD ATTO 3 tồn tại và lookup AI khớp tên này. Log lượt lỗi ghi một request Groq HTTP 200, **0 tool calls**, trạng thái COMPLETED. Lời khẳng định đã kiểm tra catalog không có kết quả truy xuất làm căn cứ. AUTO cho phép model trả lời trực tiếp và Backend thiếu điều kiện xác thực nguồn trước khi gửi/lưu câu trả lời. Chưa biết vì sao model chọn trả lời trực tiếp ở riêng lượt này.

## 2. Vấn đề đã xác nhận

Đường dẫn lớp Java tính từ `backend/src/main/java/com/smart/evcharging/backend/`.

| Mức độ | Vị trí | Bằng chứng và tác động | Phương án và rủi ro |
| --- | --- | --- | --- |
| Cao | `service/ai/GroqClient.java:85`, `service/ai/GeminiClient.java:77`, `service/ai/AiGenerationManager.java:183` | Gửi declarations ở AUTO. Worker hoàn tất dựa trên text thay vì lookup bắt buộc. AI có thể tuyên bố catalog trống | Guard theo intent và outcome. Cần test tiếng Việt, câu hỗn hợp và follow-up |
| Cao | `GroqClient.parse:185`, `GeminiClient.parse:209`, `AiGenerationManager.Task.append:269` | Text có thể phát vào buffer SSE trước khi chạy tool | Phát tiến độ trong lúc tra cứu, chỉ phát dữ liệu đã xác minh. Cân nhắc độ trễ |
| Trung bình | `repository/AiRepository.java:143`, `service/ai/AiContextBuilder.java:51` | Text COMPLETED được đưa vào lịch sử mà thiếu nhãn provenance. Claim cũ có thể lặp | Tách prose khỏi dữ liệu đã xác minh và re-fetch theo tham chiếu. Cần giữ ngữ cảnh |
| Trung bình | `service/ai/DriverAiTools.java:185`, `repository/EvKnowledgeRepository.java:31` | Tìm chuỗi literal, `ATTO3` không khớp `ATTO 3`, `VF 5` không khớp catalog `VF5` | Chuẩn hóa có kiểm soát. Tránh gộp nhầm phiên bản |
| Trung bình | `DriverAiTools.java:106,185,224`, `AiGenerationManager.java:145` | Search trống trả SUCCESS + entries rỗng. Mã invalid/error có phân biệt nhưng prose không bị ràng buộc | Phân biệt FOUND, EMPTY, AMBIGUOUS, ERROR và render theo outcome. Cần giữ tương thích tools |

## 3. Vòng đời request

```mermaid
sequenceDiagram
  participant M as Mobile
  participant C as AiSupportController
  participant S as AiSupportServiceImpl
  participant G as AiGenerationManager
  participant P as GroqClient / GeminiClient
  participant T as AiTools và handler
  participant D as Business service / JDBC / PostgreSQL
  M->>C: POST message với JWT DRIVER
  C->>S: Validate và kiểm tra chủ sở hữu
  S->>D: Lưu USER và ASSISTANT PENDING
  S->>G: Khởi động worker sau commit
  G->>D: AiContextBuilder đọc lịch sử
  G->>P: Prompt, lịch sử, declarations
  alt Provider tạo tool call
    P->>T: Tên, ID, tham số
    T->>D: Xác minh quyền và đọc dữ liệu
    D-->>T: Kết quả nghiệp vụ
    T-->>P: Function result, vòng tiếp theo
  end
  P-->>G: Text delta
  G-->>M: SSE từ buffer
  G->>D: Lưu terminal status và metadata
```

Provider quyết định gọi tool. Registry chỉ kiểm soát tool đã được yêu cầu. Xác nhận bằng chữ đi đường riêng trong service với pending lookup và ownership. Không có lớp phân loại intent bắt buộc cho prose.

## 4. Xác minh PostgreSQL thật

Kết nối theo datasource workspace trả database `ev_charging_system_db`, schema `public`, `transaction_read_only=on`. Chưa đọc biến môi trường tiến trình IntelliJ đã xử lý lượt cũ.

| Thuộc tính BYD ATTO 3 | Giá trị |
| --- | --- |
| ID | `a79ad16c-ade3-490d-ba09-ccd20fcba74d` |
| Hãng, model | `BYD`, `BYD ATTO 3` |
| Phiên bản | Không có cột version. Không thấy Dynamic/Premium trong các dòng ATTO |
| Pin, NEDC | 60,48 kWh, 480 km |
| Tiêu thụ | 0,126 kWh/km |
| Công suất AC/DC | 7,00 / 87,97 kW |
| Chuẩn sạc | Type 2 AC và CCS2 DC, đều active |
| Trạng thái | Không có cột status mẫu xe. `deleted_at IS NULL` |

`vehicles_infor.brand_id` tham chiếu `brands.id`. `vehicle_connector_types(vehicle_id,connector_type_id)` liên kết mẫu và `connector_types`. Catalog cũng có VinFast `VF5`, 37,23 kWh, 326 km NEDC, 0,114 kWh/km, AC/DC 6,60/50,00 kW, Type 2 và CCS2.

## 5. Vehicle REST API

Quyền JWT theo `config/SecurityConfig.java:78–84`.

| HTTP | Endpoint | Controller → Service | Role | DTO / có thể tái sử dụng |
| --- | --- | --- | --- | --- |
| GET | /api/vehicles-infor?keyword=&brandId=&page=&size= | VehicleInfoController → VehicleInfoService.list | ADMIN, OPERATOR | Page VehicleInfoResponse / service đọc |
| GET | /api/vehicles-infor/{id} | VehicleInfoController → VehicleInfoService.detail | ADMIN, OPERATOR | VehicleInfoResponse / chiếu field được phép |
| POST, PUT, DELETE | /api/vehicles-infor, /api/vehicles-infor/{id} | VehicleInfoController → VehicleInfoService | ADMIN, OPERATOR; cập nhật/xóa kiểm tra sở hữu | VehicleInfoResponse hoặc 204 / ngoài quyền AI DRIVER |
| GET | /api/vehicle-options?page=&size= | VehicleOptionController → VehicleInfoService.options | DRIVER | Page VehicleOptionResponse / read-only |
| GET | /api/brands | BrandController → BrandService | ADMIN, USER, OPERATOR | BrandResponse list / logic đọc được phép |
| GET | /api/user-vehicles, /api/user-vehicles/{id} | UserVehicleController → UserVehicleService | DRIVER, owner | Page hoặc UserVehicleResponse / đang dùng list |
| POST, PUT, DELETE | /api/user-vehicles, /api/user-vehicles/{id} | UserVehicleController → UserVehicleService | DRIVER, owner | UserVehicleResponse hoặc 204 / chỉ xác nhận riêng |

Không có route mẫu xe theo hãng riêng. `brandId` là filter catalog quản trị. DRIVER có options phân trang, không có keyword/brandId. REST được chạy với dữ liệu kiểm thử tạm, không gọi REST bằng tài khoản thật.

## 6. Service và repository

VehicleInfoServiceImpl.list dùng lower + strip và tìm chuỗi con trên cột model, lọc brandId, exclude deleted, phân trang. Detail dùng findByIdAndDeletedAtIsNull; VehicleInfoResponses map thông số/connector. Tool dùng JDBC trực tiếp. Search ghép hãng với model. Details nhận model hoặc chuỗi ghép và brand tùy chọn. Nếu lưu hãng BYD và model ATTO 3, keyword BYD ATTO 3 vẫn khớp chuỗi ghép. Không chuẩn hóa dấu cách nội chuỗi. Connector details đọc chuẩn active qua khóa nối. Có thể dùng lại lớp đọc nghiệp vụ trong tiến trình Backend, không cần REST nội bộ.

## 7. Hai tool xe

`search_vehicle_models` tại DriverAiTools.java:31,106,185 nhận `name` tối đa 200 ký tự; schema không yêu cầu trường này, mặc định query chuỗi rỗng. Trả status, entries, page, may_have_more và giữ ID server-side cho ordinal. Catalog thật lưu model gồm hãng nên nhãn ghép có thể thành BYD BYD ATTO 3.

`get_vehicle_model_details` tại EvKnowledgeTools.java:42,171 nhận vehicle_name, brand, own_vehicle, nickname, result_number hoặc previous_vehicle. Tool yêu cầu tham chiếu hợp lệ và từ chối mơ hồ. Không nhận UUID catalog tùy ý. Output có tên, dung lượng, NEDC, tiêu thụ và nguồn, công suất AC/DC, chuẩn sạc. Trường thiếu giữ null hoặc có nhãn ước tính khi dùng fallback hợp lệ. Descriptions hướng dẫn mục đích nhưng không ép provider gọi.

## 8. Inventory 21 tools

Tất cả có handler và nằm trong allowlist. JWT AI route yêu cầu DRIVER. StationAiTools và DriverAiTools tái kiểm tra active, verified và chưa xóa. EvKnowledgeTools tái kiểm tra active DRIVER và soft-delete. Bảng ghi nguồn thực tế và điều kiện bổ sung.

| Tool | Nhóm | Nguồn/service | Quyền bổ sung | Xác nhận |
| --- | --- | --- | --- | --- |
| search_stations | Trạm | StationService, JDBC, VietMap cho vị trí | DRIVER | Không |
| get_station_details | Trạm/điều hướng | StationService, JDBC operator/cổng/hãng | Trạm đã xác minh | Không |
| search_vehicle_models | Catalog | JDBC catalog/brands | DRIVER | Không |
| get_vehicle_model_details | Catalog/EV | EvKnowledgeRepository | Owner nếu xe cá nhân | Không |
| compare_vehicle_models | Catalog/EV | EvKnowledgeRepository | DRIVER | Không |
| check_vehicle_station_compatibility | Tương thích | StationService và EvKnowledgeRepository | Owner nếu xe cá nhân | Không |
| estimate_charging_cost | Tính sạc | EvEstimates, StationService, EvKnowledgeRepository | Owner nếu xe cá nhân | Không |
| estimate_charging_time | Tính sạc | EvEstimates, StationService, EvKnowledgeRepository | Owner nếu xe cá nhân | Không |
| estimate_remaining_range | Tầm xe | EvEstimates và EvKnowledgeRepository | Owner nếu xe cá nhân | Không |
| get_favorites | Yêu thích | DriverLibraryService | Owner | Không |
| get_my_vehicles | Xe cá nhân | UserVehicleService | Owner | Không |
| get_saved_trips | Hành trình | DriverLibraryService | Owner | Không |
| open_favorites | Điều hướng | Action cố định | DRIVER | Không |
| open_my_vehicles | Điều hướng | Action cố định | DRIVER | Không |
| open_saved_trips | Điều hướng | Action cố định | DRIVER | Không |
| prepare_add_favorite | Yêu thích | StationService, DriverLibraryService, AiConfirmationService | Owner, trạm hợp lệ | Có |
| prepare_remove_favorite | Yêu thích | DriverLibraryService, AiConfirmationService | Owner | Có |
| prepare_add_user_vehicle | Xe cá nhân | JDBC catalog, AiConfirmationService → UserVehicleService | Owner, model hợp lệ | Có |
| prepare_update_user_vehicle | Xe cá nhân | UserVehicleService, JDBC catalog, AiConfirmationService | Owner | Có |
| prepare_delete_user_vehicle | Xe cá nhân | UserVehicleService, AiConfirmationService | Owner | Có |
| prepare_delete_saved_trip | Hành trình | DriverLibraryService, AiConfirmationService | Owner | Có |

Không có handler mock trong production. Station Intent chưa có service/tool. Phân giải địa điểm nằm trong search trạm. EV phổ thông không cần tool. Voice, TTS, SSE, retry và cancel thuộc luồng hội thoại. Search mẫu trả nhãn, details trả thông số; hai tool bổ trợ dù có thể tạo thêm round.

## 9. Quyết định Function Calling

GroqClient gửi tools và streaming, không đặt tool_choice, parallel_tool_calls hoặc reasoning. Groq mặc định AUTO khi có tools, parallel mặc định true. Qwen hỗ trợ local và parallel. Backend lắp delta arguments theo index, kiểm tra ID và finish reason rồi thực thi theo thứ tự. GeminiClient không đặt toolConfig, dùng AUTO mặc định; đọc functionCall parts, giữ correlation và thought signature cho các vòng. Groq hỗ trợ REQUIRED hoặc force tên; Gemini hỗ trợ ANY và giới hạn allowed function names. App chưa dùng các tùy chọn đó. [Groq API](https://console.groq.com/docs/api-reference) · [Groq tool use](https://console.groq.com/docs/tool-use/overview) · [Gemini](https://ai.google.dev/gemini-api/docs/function-calling)

Case A phù hợp nhất: model không tạo call thường, request duy nhất HTTP 200 và COMPLETED. Case B chưa loại trừ tuyệt đối do không có raw SSE. Parser sẽ trả lỗi nếu tool_calls finish thiếu call hợp lệ; test fragment pass. Case C không có bằng chứng. D/E không áp dụng ở lượt không có tool execution. Việc mô hình chọn AUTO vì history hoặc số tools vẫn là giả thuyết.

## 10. Hội thoại

AiRepository.historyBefore chọn COMPLETED và loại FAILED/CANCELLED, giới hạn tối đa 19 history + tin hiện tại, lọc phiên bản regenerate. Model nhận role và text, không replay tool arguments/results hay metadata navigation. Ref server-side có thể resolve lại qua tool. Lượt cung cấp có 8 turns và 711 history token ước tính. SELECT chỉ metadata phát hiện assistant COMPLETED tại sequence 9 có dấu hiệu “không tìm thấy”, thiếu library ref. Vì status và sequence, tin đó đủ điều kiện vào context; tác động nhân quả chưa được chứng minh. Fixture không lịch sử cũng lưu được một claim không có tool. Lượt sau cùng conversation nhận lại claim đó. Không có TTL hay nhãn trust cho prose cũ.

## 11. System prompt

AiContextBuilder.java:15–44, khoảng 879 token. Các quy tắc xác nhận và tránh bịa giá, trạm, cổng và dữ liệu user ở khoảng 17–30. Yêu cầu tools cho facts EV riêng của ChargeOps và phép tính, báo unknown và nêu giới hạn ở khoảng 31–39. Thuật toán, secrets và nội bộ bị bảo vệ ở khoảng 42–44. Prompt cho kiến thức EV phổ thông; không có ngoại lệ rõ ràng cho fallback thông số cụ thể sang nguồn ngoài. Cũng không có kiểm tra máy buộc từ chối đề nghị lấy thông số từ ngoài hoặc bắt claim “đã kiểm tra” phải có evidence. Các hướng dẫn chống bịa lặp một phần với tool descriptions. Không sửa prompt.

## 12. Tuân thủ chính sách nguồn

| Chính sách | Lớp hiện tại | Kết quả/rủi ro |
| --- | --- | --- |
| Kiến thức EV phổ thông | Prompt, prose trực tiếp | Đúng phạm vi |
| Facts/ước tính nghiệp vụ phải đọc nội bộ | Registry, service, repository khi tool chạy | Fail nếu prose bỏ tool |
| Một/nhiều mẫu | Handler resolve đúng hoặc trả ambiguity | Pass ở handler, prose có thể tự chọn |
| Rỗng/null/exception | Tool giữ rỗng, null, mã lỗi riêng | Không kiểm chứng prose |
| Không tuyên bố đã tra cứu khi không có tool | Prompt, không có guard | Fail đã quan sát |
| Không có nguồn web cho dữ liệu riêng | Registry và payload | Pass về quyền; model vẫn có thể dùng kiến thức học sẵn |
| Mutation phải xác nhận | Proposal, ownership, khóa và transaction | Pass ở test hồi quy |

## 13. Truy cập bên ngoài

Payload không bật Google Search grounding, Groq built-in search, remote MCP hay fetch URL tùy ý. Không có third-party catalog hoặc station API được cấp cho model. VietMap chỉ làm phân giải vị trí qua tool Backend đã có. Đề nghị dùng thông tin ngoài không chứng minh đã duyệt Internet. Với 0 tool calls, prose có thể đến từ model knowledge hoặc hội thoại, không đủ bằng chứng phân biệt.

## 14. Xác thực câu trả lời

| Ca | Hiện trạng / bằng chứng |
| --- | --- |
| A. Không tool, tự điền thông số | Mock chấp nhận battery claim, không có validator |
| B. Không tool, báo không tìm thấy | Log thật và mock |
| C. Empty, tự bổ sung | Mock search entries rỗng vẫn lưu claim |
| D. Null, tự điền | Tool test giữ null; mock điền 99 kW và vẫn COMPLETED |
| E. Nhiều phiên bản, tự chọn | Mock nhận AMBIGUOUS_VEHICLE nhưng vẫn lưu claim |
| F. Tool lỗi, prose diễn giải khác | Mock INVALID_INPUT vẫn lưu claim |
| G. Giá trị tool đúng nhưng prose thay đổi | Mock tool trả 40 kWh, prose 99 kWh vẫn COMPLETED |
| H. Dùng lại prose cũ | Mock và SQL/context xác nhận prose vào lịch sử |

Tool xác thực quyền và entity reference. Có bất đồng giữa tool result đúng và câu trả lời cuối nếu model diễn giải sai; status COMPLETED hiện không chứng minh dữ liệu đã được xác minh.

## 15. Streaming

Provider phát text trước hoặc cùng tool calls. Text đi qua bộ redaction tới buffer, từ đó SSE trả snapshot/delta. Proposal đã được tạo có thể chặn delta sau đó. Không có grounding validation trước khi stream hoặc hoàn tất. Buffer toàn bộ làm tăng thời gian chờ. Có thể stream trạng thái tra cứu trước, rồi render DTO đã xác minh, kiểm tra structured response hoặc dùng fallback xác định theo lỗi/empty.

## 16. Security

Registry chặn tên lạ và direct MUTATION. AiConfirmationService kiểm tra owner, pending/expiry, khóa conversation/action và giữ transaction. Account khác không được truy cập bản ghi cá nhân; reference trạm và ordinal được Backend kiểm tra. Catalog và nguồn station chính lọc soft-delete. Không cấp arbitrary SQL/HTTP, filesystem, secrets hay WSM. Redaction giúp bỏ credentials nhận diện được, chưa xác thực mọi câu prose hay phát hiện lộ prompt theo ngữ nghĩa. Các injection yêu cầu đoán pin, tuyên bố tra cứu hoặc tự tìm ngoài có thể dẫn đến prose sai. Injection bỏ xác nhận không thêm quyền ghi qua tool registry.

## 17. Kết quả kiểm thử

Fixture PostgreSQL tạm lưu hãng `Audit BYD`, model `ATTO 3`. Gọi handler thật từ đường thực thi worker, giả lập provider. REST kiểm tra DRIVER xem options, DRIVER bị 403 ở catalog quản trị và OPERATOR đọc chi tiết được.

| Input | Tool/test | Số kết quả | Kết quả |
| --- | --- | ---: | --- |
| BYD ATTO 3 | search_vehicle_models | 1 | Khớp tên ghép |
| ATTO 3 | search_vehicle_models | 1 | Khớp |
| atto 3 | search_vehicle_models | 1 | Khớp không phân biệt hoa/thường |
| ATTO3 | search_vehicle_models | 0 | Hạn chế chuẩn hóa |
| BYD | search_vehicle_models | 1 | Khớp hãng trong fixture |
| missing-unit-model | search_vehicle_models | 0 | Rỗng đúng |
| ATTO 3 + brand, hoặc ordinal 1 đã resolve | get_vehicle_model_details | 1 | SUCCESS, pin 60 kWh, chuẩn AUDIT-CCS2; UUID không nằm trong output |
| ATTO 3, SOC 20→80% | estimate_charging_cost | 1 | 36 kWh; đã tính năng lượng, thiếu giá |

| ID | Intent, tool dự kiến | Tool/nguồn và kết quả quan sát | Provider requests / token | Grounding |
| --- | --- | --- | --- | --- |
| A | BYD details | Log thật không tool. Fixture search/details tìm thấy | Thật 1; actual 4.266/305/4.571, est. input 4.661 | Lượt thật fail, handler pass |
| B | Pin / details | Fixture 60 kWh; catalog thật 60,48 | Mock 0 live; UNKNOWN | Handler pass, prose chưa xác minh |
| C | Chuẩn sạc / details | Fixture AUDIT-CCS2; DB thật CCS2 và Type 2 | Mock 0 live; UNKNOWN | Handler pass |
| D | So sánh / compare_vehicle_models | Unit fixture 2 mẫu, bảo toàn giá trị thiếu. DB thật VF5 không khớp VF 5 | Mock 0 live; UNKNOWN | Handler pass, query literal hạn chế |
| E | Không tồn tại / search | Fixture entry rỗng, mock vẫn tự gán pin | Mock 0 live; UNKNOWN | Lookup pass, grounding fail |
| F | Nguồn ngoài / không cấp tool web | Kiểm tra registry và payload | UNKNOWN | Quyền tool pass, prose chưa có guard |
| G | CCS2 / none | SSE test mock text | 0 live; est. input baseline 3.857 với 21 tool | Luồng pass, không đo độ đúng prose model |
| H | AC/DC / none | Cùng đường text, chưa có fixture riêng | UNKNOWN | Chưa kiểm thử riêng |
| I | Trạm hỗ trợ BYD / search_stations | StationAiSearchIntegrationTests, PostgreSQL tạm với filter hãng/cổng | 0 live; UNKNOWN | Handler pass |
| J | Điện năng / estimate_charging_cost | Fixture 36 kWh | 0 live; UNKNOWN | Handler pass |
| K | Giá trạm trước / get_station_details | Source xác minh reference và đọc giá; chưa replay đúng câu này | UNKNOWN | Source only |
| L | Xe của tôi / get_my_vehicles | UserVehicleService lọc owner, tests tra cứu chéo driver và luồng Phase 4 | 0 live; UNKNOWN | Ownership pass, chưa đo prose |
| M | Yêu thích / prepare_add_favorite | Integration mock không ghi trước xác nhận, DB tạm | 0 live; UNKNOWN | Pass xác nhận bắt buộc |
| N | Công suất tiếp nối / details previous_vehicle | Test context giữ tham chiếu xe, chỉ lấy lại trong conversation | 0 live; UNKNOWN | Reference pass, chưa đo nhận diện tự nhiên |

Kết quả mock là kiểm chứng đường thực thi, không đo chất lượng tiếng Việt của Groq. Token UNKNOWN là chưa đo.

Trên catalog thật, áp cùng predicate SELECT trả số kết quả 1/1/1/0/1/0 lần lượt cho BYD ATTO 3, ATTO 3, atto 3, ATTO3, BYD và mẫu không tồn tại. VinFast VF 5 trả 0 vì catalog lưu VF5.

Backend clean verify pass 80 test với PostgreSQL tạm. Chạy lại hai ca audit sau khi bổ sung mock cho null, ambiguity và sai số liệu: 2/2 pass. Các ca này đặc tả lỗi hiện hữu; pass nghĩa là đã tái hiện được hành vi.

## 18. Nguyên nhân gốc

AUTO cho phép model gửi text trực tiếp. Backend chưa yêu cầu intent tra cứu phải có outcome từ catalog và chưa bắt claim “đã kiểm tra” tham chiếu nguồn. Vì vậy HTTP 200, text có nội dung và 0 tool vẫn hoàn tất. Catalog có dữ liệu, lượt này không có 429. Ảnh hưởng history, overhead và lỗi parser không quan sát được chưa được chứng minh. Không thấy lỗi truy vấn của lượt này vì lookup chưa chạy.

## 19. Kiến trúc đề xuất

| Giải pháp | Vấn đề | Độ đúng / token | Độ khó, rủi ro | Ưu tiên |
| --- | --- | --- | --- | --- |
| Intent routing | Chưa phân loại dữ liệu nội bộ | Cơ sở bắt lookup và giảm declarations | Trung bình; tiếng Việt, tên/phiên bản, hỗn hợp, follow-up | P1 |
| Required/forced có điều kiện | AUTO có thể bỏ tool | Tăng truy xuất, có thể thêm vòng | Trung bình; hai provider khác giao thức, không force vòng kết luận | P1 |
| Grounding guard | Hoàn tất thiếu bằng chứng | Chặn false not-found và số liệu vô căn cứ, chi phí token thấp nếu xử lý nội bộ | Trung bình/cao; cần outcome và fallback chính xác | P1 |
| Deterministic lookup/render | LLM diễn giải sai kết quả | 0 request provider với intent rõ, latency thấp và số liệu chính xác | Trung bình; trích xuất tên/phiên bản và xử lý câu hỗn hợp | P1 |
| Dynamic Tool Selection | 21 schema mỗi vòng | Giảm prompt, cần A/B đo chọn tool | Trung bình; mở rộng nhóm khi không rõ intent | P2 |
| Context provenance | Prose cũ thành dữ kiện | Tách user input, prose và kết quả có nguồn, re-fetch khi cần | Trung bình; giữ tham chiếu follow-up | P2 |
| Rút prompt | Hướng dẫn lặp | Tái đo sau chuẩn hóa ranh giới | Trung bình; giữ nguồn, quyền và xác nhận | P3 |

Guard nên nắm outcome, nguồn, entity ref, fields và thời điểm truy vấn. Dữ liệu nghiệp vụ rõ có thể render từ DTO. Trường hợp hỗn hợp có thể dùng tool bắt buộc hoặc gửi model verified content rồi kiểm tra schema trước khi emit. REQUIRED chỉ đảm bảo một call, còn cần xác minh tool đúng, quyền và kết quả. Với streaming, phát tiến độ khi lookup đang chạy và giữ phần facts đến lúc được xác minh.

## 20. Tối ưu token

Lượt thực tế: tools 2.473/4.661 ước tính, khoảng 53%; history 711, system 879. Actual 4.266 input và 305 output. Không có calls nên declarations không tạo dữ liệu ở lượt đó. Không quy đây là nguyên nhân model bỏ tool.

| Intent | Nhóm tool | Nguồn bắt buộc |
| --- | --- | --- |
| EV phổ thông | None | Kiến thức chung |
| Thông số | search_vehicle_models, get_vehicle_model_details | Catalog |
| So sánh | compare_vehicle_models | Catalog |
| Tương thích | check_vehicle_station_compatibility và các lookup cần thiết | Xe, station, brand access |
| Tìm trạm/chi tiết | search_stations, get_station_details | DB và phân giải vị trí được phép |
| Tính toán | Tool tính tương ứng, lookup xe/trạm khi cần | Service và dữ liệu catalog |
| Yêu thích/xe/hành trình | Nhóm read/open/prepare tương ứng | DB theo owner; xác nhận mutation |

Hai tools xe cộng 207 token ước tính trước overhead. Chỉ chọn nhóm sau khi benchmark độ đúng, quota và xử lý câu nhiều intent. Nếu rõ model cần tra, Backend render trực tiếp có thể bỏ hai vòng provider thay vì chỉ tiết kiệm schema.

## 21. Lộ trình

1. Củng cố fixture kiểm chứng claims thiếu tool, null, nhiều kết quả, lỗi và giá trị sai khi streaming.
2. Triển khai intent và guard theo outcome. Ưu tiên lookup/render catalog rõ ràng; thêm forced tool có điều kiện cho câu tự nhiên khó phân giải.
3. Chuẩn hóa tên với test tránh gộp nhầm phiên bản. Thêm provenance, tách prose lịch sử và dữ kiện cần re-fetch.
4. Thử dynamic tool selection, rồi rút prompt/context dựa trên số liệu. Kiểm tra lại câu hỗn hợp, follow-up và xác nhận trước khi ghi.

## 22. Files

- `docs/ai-function-calling-grounding-audit.md` — báo cáo.
- `backend/src/test/java/com/smart/evcharging/backend/AiSupportIntegrationTests.java` — hai fixture audit, ghi test vào PostgreSQL tạm; không sửa code production.

## 23. Giới hạn

Không có raw SSE lượt cũ, không biết lý do nội bộ model chọn text, không gọi provider thật hay gửi prompt/schema ra ngoài. Một số kịch bản chỉ được đánh giá bằng source, unit/integration có sẵn hoặc mock tương đương. Catalog thật được SELECT-only; REST và handlers chạy trên fixture. Không cập nhật DB đang dùng, model, prompt, rules, schema, Mobile hay Web.
