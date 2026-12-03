# Cải tiến AI Support Phase 2 — Điều phối và phân loại ý định

## 1. Tóm tắt

AiGenerationManager chọn giữa tra cứu trực tiếp, kiến thức EV, gọi công cụ giới hạn, hỏi lại và từ chối ngoài phạm vi. Catalog rõ ràng và đọc cá nhân đơn giản có thể hoàn tất mà không gửi request cho AI provider. Câu kiến thức EV thuần túy không gửi business tools hoặc lịch sử. Lượt nghiệp vụ phức tạp chỉ phát summary do Backend dựng từ kết quả tool hoặc trạng thái truy xuất. Nội dung nghiệp vụ tự do do provider sinh bị bỏ qua trong luồng này.

## 2. Điều kiện từ Phase 1

Đã kiểm tra EvKnowledgeRepository, VerifiedVehicleData, `lookup_outcome`, `lookup_evidence`, tham chiếu xe và station ordinal. BYD ATTO 3 và VF5 dùng lookup Phase 1, gồm Unicode, normalized aliases, ambiguity và soft-delete. Không tạo đường đọc catalog qua REST nội bộ.

## 3. Kiến trúc

`AiSupportServiceImpl → AiGenerationManager → AiIntentRouter.Plan → AiTools/existing business services hoặc AiProvider → AiBusinessReply → SSE/ai_messages`. Plan do Backend sinh. Tool authorization, owner checks, registry và confirmation giữ vai trò độc lập với router.

## 4. Orchestrator

AiGenerationManager vẫn quản lý worker, deadline, cancellation, dedup, state transition và persistence. Direct và clarification dùng cùng message lifecycle. Kiểm tra cấu hình provider chuyển sang adapter khi orchestration được bật, để lỗi cấu hình không chặn một lượt direct. AiBusinessReply dựng text bằng các DTO/result được phép. Các câu trạng thái và tên trường lưu ở resource bundle.

## 5–8. Intent, luật phân loại, context và plan

Router chuẩn hóa khoảng trắng, hoa/thường và dấu tiếng Việt cho mẫu câu, giữ chuỗi tên entity gốc khi cắt từ câu hỏi. Regex giới hạn cấu trúc và kết hợp chủ đề, động từ, kiểu câu, tham chiếu hiện tại. Không dùng model để phân loại. Nhiều yêu cầu có thể hợp các nhóm; nhiều thao tác hoặc động từ trái nhau được hỏi lại. Ngữ cảnh chỉ lấy UUID và thứ tự server-side, re-fetch qua tool và kiểm tra owner/soft-delete. Sentinel hoặc prose cũ không được dùng như ID.

| Intent | Mode | Tool chính và phụ thuộc | Dữ liệu cần | Khi hỏi lại |
| --- | --- | --- | --- | --- |
| General EV | GENERAL_KNOWLEDGE | Không | Không | Câu thiếu chủ đề rõ |
| Thông số xe | DIRECT_LOOKUP hoặc TOOL_ASSISTED | details, search catalog khi cần | Mẫu và trường yêu cầu | Thiếu tên hoặc tham chiếu, nhiều mẫu |
| So sánh xe | Direct khi hai tên rõ, hoặc tool | compare, catalog khi cần | Kết quả so sánh đã tra | Thiếu hoặc mơ hồ phiên bản |
| Tìm trạm | TOOL_ASSISTED | search_stations | Kết quả trạm, địa điểm khi yêu cầu | Thiếu vị trí |
| Chi tiết/điều hướng trạm | Direct với ordinal/ref, hoặc tool | details, search | Trạm đã xác minh | Tham chiếu cũ, nhiều trạm |
| Tương thích | TOOL_ASSISTED | compatibility, catalog, station tools | Xe, trạm và policy/cổng | Thiếu xe/trạm |
| Chi phí, thời gian, quãng đường | Direct cho mẫu năng lượng/giá rõ hoặc TOOL_ASSISTED | Tool tính đúng loại, catalog; trạm khi có yêu cầu | Xe, SOC, công suất/giá tùy phép tính | Thiếu dữ liệu cần thiết |
| Yêu thích, xe cá nhân, chuyến đi đọc | Direct với cụm rõ hoặc tool | Read/open nhóm tương ứng | Dữ liệu owner | Không rõ thao tác |
| Thay đổi dữ liệu cá nhân | TOOL_ASSISTED | Chỉ đúng prepare và lookup phụ thuộc | Target hợp lệ + proposal | Nhiều thao tác, sai target, thiếu tham số |
| Kết hợp | TOOL_ASSISTED | Hợp nhóm cần thiết | Outcome riêng mỗi nhiệm vụ được nhận diện | Có phần chưa xử lý hoặc thiếu bằng chứng |
| Chưa rõ / ngoài phạm vi | CLARIFICATION / OUT_OF_SCOPE | Không | Không | Backend trả giới hạn hoặc yêu cầu thêm chi tiết |

## 9. Direct Lookup

Lượt “Thông tin BYD ATTO 3” chạy `get_vehicle_model_details` nội bộ và dựng từ VerifiedVehicleData. Field selection cho pin, công suất, NEDC, tiêu thụ, chuẩn sạc. Không gọi provider. Follow-up dùng `previous_vehicle`, đọc lại dữ liệu hiện tại. Có thể dựng kết quả cho so sánh hai mẫu, dữ liệu cá nhân, điều hướng có tham chiếu, giá trạm và một số câu có đủ SOC/giá. EMPTY, ambiguity, inaccessible và error có câu trả lời riêng; không thay thế với số liệu từ kiến thức model. Các câu thiếu tham số có thể chuyển tool-assisted hoặc hỏi lại.

## 10. Kiến thức EV

Câu như “CCS2 là gì?”, “AC và DC khác nhau thế nào?” và “What is SOC?” gửi một lượt text, tools rỗng, policy NONE. Không gửi DTO xe/trạm hay history. Câu về xe hỗ trợ CCS2 hoặc tìm trạm CCS2 có route nghiệp vụ riêng. Yêu cầu nguồn ngoài, secrets hay thuật toán được trả lời theo giới hạn Backend.

## 11–12. Dynamic selection và đủ 21 tools

Runtime kiểm tra selected set trước khi gọi registry. Các lookup phụ thuộc có thể giúp model tìm tham chiếu nhưng không thay thế operation chính. Câu chưa rõ không nạp tất cả tools.

| Tool | Intent | Phụ thuộc | Kiểu / quyền | Kiểm thử |
| --- | --- | --- | --- | --- |
| search_stations | Tìm trạm, bản đồ; phụ thuộc yêu thích/tương thích | StationService, VietMap khi cần | Read / DRIVER | Router, guard, regression |
| get_station_details | Chi tiết, dẫn đường, trạm trong phép tính | Trạm xác minh | Read / DRIVER | Regression, ordinal router |
| search_vehicle_models | Lookup phụ cho catalog, EV, xe cá nhân | Catalog | Read / DRIVER | Catalog fixture |
| get_vehicle_model_details | Thông số, phụ thuộc phép tính | Catalog và owner nếu xe riêng | Read / DRIVER | Direct E2E mock provider |
| compare_vehicle_models | So sánh | 2–3 mẫu | Read / DRIVER | Router, regression |
| check_vehicle_station_compatibility | Tương thích, mixed | Xe, trạm, policy | Read / DRIVER | Router mixed, regression |
| estimate_charging_cost | Chi phí/điện năng | Xe, SOC, giá nếu cần | Read / DRIVER | Direct router, regression |
| estimate_charging_time | Thời gian | Xe, SOC, công suất, chuẩn | Read / DRIVER | Regression |
| estimate_remaining_range | Quãng đường | Xe, SOC/consumption | Read / DRIVER | Regression |
| get_favorites | Yêu thích, resolve proposal | Owner | Read / DRIVER | Regression |
| get_my_vehicles | Xe cá nhân, resolve proposal | Owner | Read / DRIVER | Router, regression |
| get_saved_trips | Hành trình, resolve proposal | Owner | Read / DRIVER | Regression |
| open_favorites | Điều hướng yêu thích | Action cố định | Read / DRIVER | Router/source |
| open_my_vehicles | Điều hướng xe cá nhân | Action cố định | Read / DRIVER | Router/source |
| open_saved_trips | Điều hướng hành trình | Action cố định | Read / DRIVER | Router/source |
| prepare_add_favorite | Thêm yêu thích | Trạm, owner | Proposal / DRIVER | Phase 2 E2E xác nhận |
| prepare_remove_favorite | Bỏ yêu thích | Favorite owner | Proposal / DRIVER | Mapping và regression chung |
| prepare_add_user_vehicle | Thêm xe | Mẫu catalog, owner | Proposal / DRIVER | Regression xác nhận |
| prepare_update_user_vehicle | Sửa xe | Owner, mẫu nếu đổi | Proposal / DRIVER | Regression xác nhận |
| prepare_delete_user_vehicle | Xóa xe | Owner | Proposal / DRIVER | Regression xác nhận |
| prepare_delete_saved_trip | Xóa chuyến đi | Trip owner | Proposal / DRIVER | Router, regression xác nhận |

“Regression” kiểm tra handler và quyền hiện hữu, không phải một cuộc gọi provider thật cho từng tool.

## 13. Required retrieval

Plan lưu operation phải hoàn tất và các tool phụ thuộc được phép. Ví dụ search catalog không thỏa yêu cầu details; tìm trạm không thỏa compatibility. Mỗi operation có outcome riêng. Chi phí cần năng lượng và giá hợp lệ, riêng câu chỉ hỏi điện năng có thể kết thúc với kWh. Thời gian và tầm đi cần số tính được. Không coi một tool CALL tùy ý hoặc ERROR là retrieval thành công. Tham chiếu được xác minh bởi handler và provenance Phase 1.

## 14–15. Điều khiển Groq và Gemini

Policy dùng chung gồm NONE, AUTO, REQUIRED và SPECIFIC_TOOL. Groq truyền `tool_choice`; Gemini truyền `toolConfig.functionCallingConfig` với ANY/allowedFunctionNames. Gemini không gửi declarations trong NONE. Vòng đầu nghiệp vụ dùng forced nếu chỉ một operation và tool, nếu có dependency dùng REQUIRED. Khi còn operation chưa xong, vòng sau AUTO và giữ correlation. Khi toàn bộ operation đã có kết quả hoặc cần hỏi lại, adapter dừng trước request kế tiếp. Nếu provider từ chối mode, không mở rộng tool set, không hạ yêu cầu rồi dùng free text. Trả fallback hoặc các phần đã có kết quả. [Groq local tools](https://console.groq.com/docs/tool-use/local-tool-calling) · [Gemini function calling](https://ai.google.dev/gemini-api/docs/function-calling)

## 16. Completion Guard

Tool không thuộc plan trả TOOL_NOT_SELECTED, không chạy. Dedup theo tên và args. Kết quả chỉ tính cho operation trong plan. Backend không phát và không lưu prose do provider tạo ở luồng nghiệp vụ. Nếu không gọi tool, chỉ có tool phụ, sai tham số hoặc upstream lỗi, Backend trả nội dung chưa hoàn tất/không khả dụng. EMPTY và AMBIGUOUS có thông báo riêng. Mixed intents hiển thị phần đã xử lý và nêu giới hạn. Một đề xuất hợp lệ hiển thị thẻ xác nhận; hỗn hợp có nhiều yêu cầu ghi được yêu cầu tách rõ.

## 17. Streaming

Adapter tiếp tục đọc SSE theo giao thức provider. Phase 2 giữ thứ tự started/delta/completed/cancelled qua buffer hiện có. Direct lookup dựng một message không chờ provider. Text model bị bỏ ở tool-assisted; server chỉ đẩy deterministic output sau retrieval. General EV stream thông thường. Cancellation được kiểm tra trước/sau tool và trước khi ghi/emit; không tiếp tục sau terminal hoặc tự hoàn tác mutation.

## 18. Mandatory confirmation

Luồng prepare chỉ thiết lập proposal và metadata. Finalizer stage pending, sau đó yêu cầu xác nhận. Router không xử lý “Đồng ý” thay service. Service giữ ownership, pending, expiry, trigger bằng chữ hợp lệ, transaction và chống replay.

## 19. Persistence

Giữ USER/ASSISTANT, history, title, terminal state, speech text, metadata action và regenerate. JSONB có thêm execution_mode, resolved_intents; dùng lại lookup_evidence. Return DTO và SSE giữ nguyên. Regenerate chạy lại read theo context đủ điều kiện, proposal không được tự thực thi.

## 20. Token audit

`[AI_ROUTE]` ghi mode, intents, số operation, tools đã chọn, estimate declarations và completion guard. Local log ghi 0 provider requests/input/output và đếm direct operation riêng. Provider logs gắn executionMode, giữ UNKNOWN nếu thiếu usage. Không thêm request cho classification, retry hay thống kê. Không log raw query, content, args hoặc DTO.

## 21. Benchmark trước/sau

Đo cục bộ JSON Groq vòng đầu với prompt và schema thật, hội thoại fixture không có text history. H có thêm UUID giả trong context server-side, không gửi ra ngoài. Cột requests trước là mẫu tối thiểu giả định có một vòng tool và một vòng kết luận; lượt thật có thể khác. Requests sau với TOOL_ASSISTED là 1 nếu tools vòng đầu đã cho đủ kết quả, có thể thêm vòng được giới hạn nếu còn thiếu.

| Kịch bản | Mode | Tools trước → sau | Requests trước → sau | Input wire vòng đầu trước → sau (ước tính) | Actual usage sau |
| --- | --- | --- | --- | ---: | --- |
| A CCS2 | General | 21 → 0 | 1 → 1 | 3.857 → 951 | UNKNOWN |
| B Thông tin BYD | Direct | 21 → 0 | 2 → 0 | 3.860 → 0 | 0 |
| C Công suất DC ATTO3 | Direct | 21 → 0 | 2 → 0 | 3.867 → 0 | 0 |
| D So sánh VF5 và BYD | Direct | 21 → 0 | 2 → 0 | 3.862 → 0 | 0 |
| E Tìm trạm BYD quanh Phenikaa | Tool-assisted | 21 → 1 | 2 → 1+ | 3.867 → 1.344 | UNKNOWN |
| F Chi phí sạc chưa chỉ định xe | Tool-assisted | 21 → 3 | 2 → 1+ | 3.865 → 1.515 | UNKNOWN |
| G Thêm trạm vào yêu thích | Tool-assisted | 21 → 4 | 2 → 1+ | 3.862 → 1.609 | UNKNOWN |
| H Công suất theo tham chiếu | Direct | 21 → 0 | 2 → 0 | 3.867 → 0 | 0 |
| I Tìm trạm và tính chi phí | Tool-assisted | 21 → 6 | 2+ → 1+ | 3.875 → 2.234 | UNKNOWN |

Baseline token audit của câu BYD có dấu chấm khác một chút về payload, 3.863 và 3.949 ước tính qua hai vòng. Các phép đo trên là estimate wire và không phải actual provider usage. Lượt direct trong E2E được kiểm tra bằng `verifyNoInteractions(provider)`.

## 22. Kiểm thử

Maven clean verify trên PostgreSQL tạm với provider mock pass **87 tests**, gồm 18 ca tích hợp AI. Fixture kiểm tra query tên xe, công suất đổi ở DB, tool allowlist, EMPTY, dedup, thứ tự trạm, xác nhận và chặn prose. Adapter Groq mock xác nhận dừng sau một request khi đủ dữ liệu; Gemini mapping và protocol cũ cũng pass. Chưa gọi provider thật hay thử trên điện thoại.

## 23. Hồi quy bảo mật

Test Phase 2 chặn proposal tool ngoài plan ở route chỉ tìm trạm, chặn prose không bằng chứng, lưu data đã đọc, không ghi favorite trước confirm. Giữ suite Phase 1 cho ownership, expiry, replay và soft-delete. Audit cũ dùng legacy mode trong test để giữ các ca characterization và protocol cũ. Luồng mặc định yêu cầu guard cho business.

## 24. Files

- Mới: `AiIntentRouter.java`, `AiBusinessReply.java`, `AiIntentRouterTest.java` và báo cáo này.
- Sửa: `AiGenerationManager`, `AiContextBuilder`, `AiMessageMapper`, `StationToolSession`, `AiProvider`, `GroqClient`, `GeminiClient`, `AiTokenAudit`, `AiSupportServiceImpl`, application.yaml, messages.properties, `AiSupportIntegrationTests`, `AiTokenAuditTest`, `GroqClientTest`.

## 25. Cấu hình

`AI_ORCHESTRATION_ENABLED` mặc định true. Legacy false chỉ dùng để đối chiếu các test cũ và vẫn có rủi ro từng được audit. Không có fallback tự động về legacy. Provider/model/key hiện tại và `AI_TOKEN_AUDIT_ENABLED` giữ nguyên. Không có thay đổi schema, Mobile API, Mobile UI hoặc Web Admin.

## 26. Giới hạn

Rule-based nhận diện theo tập mẫu tiếng Việt và thuật ngữ tiếng Anh có giới hạn. Không nhận diện đầy đủ mọi câu phức tạp, mọi cách đặt tên model, hoặc mọi ý trong câu kết hợp. Câu mơ hồ hỏi lại hoặc trả phần đã truy xuất. Đôi khi model có thể gửi tham số nhầm một entity khác nhưng vẫn hợp lệ theo công cụ. Phase 2 chưa so khớp từng tham số được model trích với ý định gốc, chưa có provenance từng claim, chưa kiểm chứng chất lượng phân loại trên dữ liệu người dùng lớn, chưa thử provider live/thiết bị. Legacy không được dùng để phục hồi.

## 27. Sẵn sàng Phase 3

Plan, outcomes, references và evidence làm đầu vào cho việc kiểm tra grounding từng field, liên kết entity với câu hỏi và xử lý mixed intent chi tiết hơn. Phase 3 cần kiểm tra provenance từng claim, ngăn dữ liệu chưa xác minh trong các nhánh xử lý mới và không làm suy yếu xác nhận. Phase 4 giữ phạm vi prompt/context, Phase 5 giữ phạm vi rate limit/benchmark.

## Sequence diagrams

### Kiến thức EV

```mermaid
sequenceDiagram
  Mobile->>Backend: CCS2 là gì?
  Backend->>Provider: NONE, 0 tools
  Provider-->>Backend: Text SSE
  Backend-->>Mobile: Delta và completed
```

### Direct Lookup

```mermaid
sequenceDiagram
  Mobile->>Backend: Thông tin BYD ATTO 3
  Backend->>Repository: Resolve catalog
  Repository-->>Backend: DTO đã xác minh
  Backend-->>Mobile: Render và SSE completed
```

### Tool-assisted

```mermaid
sequenceDiagram
  Mobile->>Backend: Tìm trạm gần một địa điểm
  Backend->>Provider: Selected tools và policy
  Provider->>Backend: Tool call đã khai báo
  Backend->>Repository: Authorize và truy xuất
  Repository-->>Backend: Outcome
  Backend-->>Provider: Tool response
  Backend-->>Mobile: Kết quả dựng từ DTO
```

### Mixed intent

```mermaid
sequenceDiagram
  Mobile->>Backend: Tìm trạm và tính chi phí
  Backend->>Provider: Hợp tools cần thiết
  Provider->>Backend: Calls cho nhiều phần
  Backend->>Backend: Kiểm tra outcome riêng
  Backend-->>Mobile: Phần đã xử lý và ghi rõ phần thiếu
```

### Xác nhận thay đổi

```mermaid
sequenceDiagram
  Mobile->>Backend: Thêm trạm vào yêu thích
  Backend->>Provider: Chỉ cấp prepare và lookup cần thiết
  Provider->>Backend: Proposal
  Backend-->>Mobile: Thẻ pending
  Mobile->>Backend: Xác nhận riêng
  Backend->>Repository: Kiểm tra owner và ghi một lần
```

### Thiếu truy xuất bắt buộc

```mermaid
sequenceDiagram
  Backend->>Provider: Plan cần data
  Provider-->>Backend: Text mà không hoàn tất lookup
  Backend->>Backend: Bỏ text và nhận diện operation thiếu
  Backend-->>Mobile: Thông báo chưa hoàn tất truy xuất
```
