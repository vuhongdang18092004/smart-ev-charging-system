# Kiến trúc AI Support hiện tại của ChargeOps

## 1. Executive Summary

Driver gửi tin từ Mobile. Java lưu tin, quyết định intent và chọn đường chạy. Nếu đủ thông tin để tra cứu trực tiếp, Backend có thể trả lời mà không gọi model. Với câu phức tạp, Groq hoặc Gemini chọn tool trong danh sách được cấp và điền tham số. Java kiểm quyền, truy xuất dữ liệu, kiểm chứng và dựng kết quả cuối. Đây là mô tả AS-IS dựa trên source. Các ví dụ suy từ code được phân biệt với bằng chứng từ test.

## 2. AI Support Overview

Driver có thể hỏi kiến thức EV, tra xe, tìm trạm, xem hoặc mở điều hướng, ước tính sạc, xem dữ liệu cá nhân và đề xuất thay đổi. Tìm trạm dùng StationService và có thể phân giải địa danh qua VietMap. Thuật toán xếp hạng gợi ý trạm thuộc tính năng riêng. Thay đổi yêu thích, xe hoặc hành trình cần một quyết định xác nhận riêng. Voice recognition và TTS chạy phía Mobile, Backend nhận transcript.

## 3. High-level Architecture

```mermaid
flowchart LR
  M["Mobile chat + voice/TTS"] -->|"REST và SSE với JWT"| C["Spring MVC controllers"]
  C --> S["AiSupportServiceImpl"]
  S --> G["AiGenerationManager"]
  S --> E["AiEventStream"]
  S --> DB[("PostgreSQL")]
  E -->|"Snapshot, delta, terminal"| M
  G --> R["Router + prompt builder"]
  G --> P["GroqClient hoặc GeminiClient"]
  P --> A["AiProviderAdmission"]
  A --> L["Provider HTTP SSE"]
  P -->|"Tool callback"| G
  G --> T["AiTools và handlers"]
  T --> B["Business services/JDBC"]
  B --> DB
  T --> V["VietMap resolvePlace nếu cần"]
  T --> X["Grounding + Java renderer"]
  C --> F["AiConfirmationService"]
  F --> DB
  F --> B
```

## 4. Technology Stack

React Native/Expo Router, TypeScript, TanStack Query, Axios, Zod, expo/fetch cho SSE, expo-speech và expo-speech-recognition. Spring Boot MVC/Java, Spring Security JWT, Jakarta Validation, Jackson và Java HttpClient. PostgreSQL/Flyway/JDBC với JSONB metadata. Worker, queue, watchdog và quota trong JVM.

## 5. Component Inventory

Gốc đường dẫn trong bảng: **M** = `mobile/src/features/ai-chat`; **B** = `backend/src/main/java/com/smart/evcharging/backend`. Các class AI trong bảng Backend ở `B/service/ai` trừ nơi ghi khác. Ví dụ cụ thể cho từng nhóm có ở phần 8, 11 và 17.

| Component / file | Responsibility | Input | Output | Called By | Calls | Execution Condition |
| --- | --- | --- | --- | --- | --- | --- |
| M/screens/AIChatScreen.tsx | Soạn và trình bày chat | Text/transcript, session, GPS tùy chọn | Submit, UI | Expo tab | Chat/audio hooks | Mở chat |
| M/hooks/useAIChat.ts và M/utils/submission.ts | State, history, retry id theo submission | Draft, owner, foreground | Message và request UUID | Screen | aiChatService, useAIStream | Khi dùng chat |
| M/services/aiChatService.ts | REST, parse DTO bằng Zod | IDs, body, page | Conversation, accepted, message | Chat hook | Axios | REST |
| M/hooks/useAIStream.ts, M/services/aiStreamService.ts, M/utils/streamProtocol.ts | Kết nối SSE, frame, reconnect và terminal reconcile | Assistant ID, event, AbortSignal | Snapshot/partial/terminal | Chat hook | expo/fetch, GET message | Theo dõi assistant |
| M/hooks/useChatAudio.ts | Recognition + TTS | Mic, text | Transcript/âm thanh | Screen | Native modules | Khi dùng mic/đọc |
| M/components/ChatMessage.tsx, AIActionButton.tsx, AIConfirmationCard.tsx, ConversationHistory.tsx | Nội dung, action, lịch sử, thẻ | DTO | UI hoặc REST/navigation | Screen | Schema, routes, query cache | Theo loại tin |
| B/config/SecurityConfig | Role DRIVER/JWT | HTTP/session | Principal hoặc từ chối | MVC | Auth stack | REST và SSE |
| B/controller/AiSupportController và AiConfirmationController | HTTP mappings | Principal, DTO, UUID | REST envelope hoặc SSE | Mobile | Support/Confirmation | Theo endpoint |
| B/service/impl/AiSupportServiceImpl | Ownership, CRUD, transaction nhận tin | Email, IDs, Send | Accepted/chat records | Controller | Repo, Manager, Confirmation, Stream | REST |
| B/repository/AiRepository | JDBC conversation/message | IDs, state | Records, refs, metadata | Service, Manager | PostgreSQL | Chat persistence |
| AiGenerationManager | Worker, orchestrate, terminal state | USER/ASSISTANT, owner/GPS | Final record hoặc partial | Service | Router, tools, provider, grounding, renderer | Send/regenerate thường |
| AiIntentRouter và Plan | Normalize, mode, required, selected tools | Text + StationToolSession | Plan và directArgs | Manager | Regex/rules | Worker |
| StationToolSession | Giữ references và generation state | Saved refs, GPS | Targets, filters, proposal/evidence | Manager/handlers | Đọc/ghi state | Mỗi task |
| AiContextBuilder, AiSecrets | Prompt và lọc credential | Intent, current text, refs | Provider context | Manager | Token estimator | Tool-assisted |
| AiTools, StationAiTools, DriverAiTools, EvKnowledgeTools | Declarations, validate/authorize/dispatch | Args, Invocation | Result/action | Manager | Business services, JDBC | Direct/tool-assisted |
| B/repository/EvKnowledgeRepository, CatalogVehicleNames, VerifiedVehicleData, EvEstimates | Resolve và tính toán | Name/variant, ownership, số liệu | Catalog fields/estimates | Tool handlers | DB và phép tính | EV/catalog |
| LookupEvidence, AiGroundingGuard | Provenance, kiểm args và scope | Request, result, refs | Verdict/verified snapshot | Registry/Manager | Validator | Tool-result grounding |
| AiToolProjection | Chiếu kết quả gửi model | VerifiedLookup | Kết quả JSON thu gọn | Manager | Jackson | Tool-assisted |
| AiBusinessReply | Dựng text, glossary, fallback | Verified result/field | Text trả lời | Manager | Resource bundle | Các mode worker |
| AiConfirmationService | Stage/decide action có expiry, owner, idempotency | Proposal hoặc decision | Canonical action result | Manager/service/controller | JDBC, Library/Vehicle services | Mutation |
| AiMessageMapper và AiEventStream | Map metadata; emit snapshot/terminal | DB record, partial buffer | Message DTO và event | Service | Schema validation/scheduler | Read, SSE |
| AiProvider, GroqClient, GeminiClient | Adapter HTTP, đọc stream và ghép calls | Context, token | Callback args hoặc lỗi | Manager | Admission, HttpClient, TokenAudit | Tool-assisted |
| AiProviderAdmission, AiProviderLimits, CancellationToken | Admission, reservation, queue, retry/breaker, hủy | Estimate, headers, deadline | Permit hoặc lỗi | Adapter/Manager | Clock, timed wait | HTTP và cancellation |
| AiTokenAudit, AiDiagnostics | Estimate, preflight, log/usage | Wire JSON, usage, metrics | Số liệu và lỗi chuẩn hóa | Adapter/Manager | Jackson, logging | Budget mỗi round, audit tùy config |
| B/config/AiConfig, AiProperties, AiAdmissionProperties | Bind và validate config | YAML/env | Settings | Spring | Jakarta Validation | Khởi động |

## 6. Component Responsibilities

Ví dụ câu tra BYD, router lấy tên từ regex, EV repo tìm bản ghi, Guard kiểm snapshot gắn scope và renderer định dạng trường catalog. Controller chỉ giao tiếp HTTP. Phần hiểu câu và lập plan ở Java, phần linh hoạt trong chọn tool/args ở provider. Voice gửi cùng đường text với `input_type=VOICE`. Lịch sử chỉ đọc qua API, không chạy lại thao tác.

## 7. Component Dependencies

```mermaid
flowchart TD
  C["Controller"] --> S["Service"]
  S --> D["AiRepository"]
  S --> G["GenerationManager"]
  S --> F["ConfirmationService"]
  S --> E["AiEventStream"]
  G --> R["AiIntentRouter.Plan"]
  G --> K["AiContextBuilder"]
  G --> P["AiProvider"]
  P --> A["Admission + HTTP"]
  P -->|"tool callback"| G
  G --> T["Registry + handler"]
  T --> B["Business service / JDBC"]
  F --> B
  G --> V["Grounding Guard"]
  V --> O["AiBusinessReply"]
  V --> X["AiToolProjection"]
  G --> D
```

Normalizer, planner, required retrieval và tool selector là logic trong Router/Manager. Không có orchestrator framework riêng.

## 8. End-to-end Message Lifecycle

1. `AIChatScreen.submit → useAIChat.submit → prepareSubmission` nhận text/transcript, gắn UUID và GPS nếu đủ điều kiện. Lần retry dùng lại UUID của submission.
2. `aiChatService.create/send` tạo conversation nếu cần, rồi POST `/api/v1/ai/conversations/{id}/messages` với `content,input_type,client_request_id,current_location?`. Spring kiểm DRIVER. `AiSupportController.send` nhận principal và DTO, trả 202 với user/assistant DTO.
3. `AiSupportServiceImpl.send` resolve driver từ principal, clean content, lock hội thoại đúng owner. Trùng UUID cùng content/type trả reply gốc, khác thì conflict. Trong transaction insert USER `COMPLETED`, cập nhật conversation và insert ASSISTANT `PENDING` cùng recovery deadline.
4. Nếu `AiConfirmationService.fromUserText` nhận decision, service xử lý pending action đúng hội thoại qua `completeDecision`, không qua model. Tin thường `launch` sau commit, chịu trần tài xế và queue. Khi chạy, `run` ghi `PROCESSING`, nạp `latestLibraryContext/latestEvInputs/latestStationContext` vào session.
5. `AiIntentRouter.route` normalize NFKC, whitespace và fold dấu. `direct` trích tham số bằng regex khi mẫu rõ. Plan chứa mode, intents, required tools, selected tools, args và field nếu cần.
6. `orchestrate` dùng nhánh cục bộ hoặc `toolAssisted`; `planningInput` ghép prompt và Manager lọc declarations. Adapter dựng JSON, kiểm token budget trước `AiProviderAdmission.execute`, rồi gửi HTTP streaming.
7. Adapter parse SSE và ghép tool call. Manager kiểm allowlist, dedup và grounding đối số. `AiTools.execute` validate/authorize rồi gọi handler. Handler đọc service/JDBC, tạo evidence. `verifiedTool` xác minh và `AiToolProjection` trả kết quả thu gọn cho adapter.
8. `retrievalSettled` kiểm required operations/field. Nếu đủ, dừng trước round mới. Nếu chưa, gửi call/result tương quan ở round tới trong giới hạn. Manager bỏ prose provider và dựng phần verified, thông báo làm rõ hoặc lỗi.
9. `finish` ghi nội dung cuối, status, metadata/action hoặc mã lỗi. Proposal được stage cùng transaction với assistant final. Cancellation/timeout không ghi đè trạng thái đã terminal.
10. `AiEventStream.subscribe` phát `started,status,delta,completed,cancelled,error` và heartbeat từ snapshot/partial buffer, qua `GET /api/v1/ai/messages/{id}/stream`. Mobile kiểm message ID/sequence, lấy canonical message REST để đồng bộ actions/metadata, rồi hiển thị.

```mermaid
sequenceDiagram
  actor D as Driver
  participant M as Mobile
  participant S as API Service
  participant DB as PostgreSQL
  participant W as Manager
  participant P as Provider
  participant E as SSE
  D->>M: Send
  M->>S: POST message
  S->>DB: Lock owner, insert USER + ASSISTANT
  S->>W: Launch sau commit
  S-->>M: 202 Accepted
  M->>E: Follow assistant stream
  W->>DB: PROCESSING + load verified refs
  W->>W: Java route and plan
  alt Tool-assisted
    W->>P: Selected tools, qua admission
    P-->>W: Parsed calls
    W->>W: Execute and verify required tool results
  else Local
    W->>W: Direct lookup / glossary / clarification
  end
  W->>DB: Persist canonical terminal message
  E-->>M: SSE trạng thái
  M->>S: GET canonical message
  S-->>M: Content và actions
```

## 9. Execution Paths

| Nhánh | Điều kiện | Components riêng | Provider, DB và đáp án |
| --- | --- | --- | --- |
| Direct Lookup | Mẫu `direct` khớp | Registry → handler → guard → renderer | 0 HTTP, 1 tool cục bộ; đọc nghiệp vụ nếu cần; Java render |
| General EV | `genericKnowledge`, không có tác vụ nghiệp vụ | Glossary | 0 HTTP/tool; DB cho lifecycle; Java |
| Tool-assisted | Nhận ra tác vụ nhưng cần model điền args | Prompt → adapter/admission → registry/guard → renderer | Đọc DB/service theo tool; Java render; có thể lỗi quota/schema/grounding |
| Clarification | Không nhận ra, phủ định mutation, thiếu context, nhiều yêu cầu ghi | Router → mẫu Java | 0 HTTP/tool; DB lifecycle |
| Out-of-scope | Yêu cầu Internet, nội dung được bảo vệ hoặc giả dữ liệu | Rule Java → mẫu Java | 0 HTTP/tool |
| Proposal | Có required `prepare_*` | Tool-assisted và stage confirmation | Resolve đối tượng, insert pending action; Java tạo thẻ |
| Confirmation | Action REST hoặc decision text đủ điều kiện | AiConfirmationService → canonical service | 0 HTTP/tool; lock row, ghi nghiệp vụ nếu hợp lệ |
| Mixed | Tập intents hoặc mẫu phối hợp | Direct đặc thù hoặc nhiều required retrieval | Có thể chỉ trả phần verified nếu một ý chưa đủ |
| Failure | Lỗi provider, thiếu dữ liệu, timeout | Admission/adapter/guard/Manager | Retry theo loại; lưu lỗi hoặc trả phần đã xác minh |
| Cancellation | Stop/delete/watchdog | Manager/token/worker/DB | Cắt stream/chờ; canonical terminal không tự hoàn tác nghiệp vụ đã commit |

```mermaid
flowchart TD
  M["Tin được lưu"] --> C{"Decision text?"}
  C -->|Có| X["Resolve và quyết định action"]
  C -->|Không| R{"Java router chọn mode"}
  R -->|Direct| D["Tool cục bộ"]
  R -->|General| A["Glossary"]
  R -->|Clarification hoặc out-of-scope| B["Mẫu Java"]
  R -->|Tool-assisted| T["Provider và tool callback"]
  T --> E{"Đủ evidence / outcome?"}
  E -->|Còn thiếu và còn lượt| T
  E -->|Đủ hoặc dừng| F["Render phần verified / stage proposal / lỗi"]
  D --> F
  A --> S["Persist và SSE"]
  B --> S
  X --> S
  F --> S
```

## 10. Intent Routing & Natural Language Understanding

Java `AiIntentRouter.route` quyết định mode và intent bằng keyword, regex và rule có thứ tự. Intents gồm GENERAL_EV_KNOWLEDGE, VEHICLE_INFORMATION, VEHICLE_COMPARISON, VEHICLE_COMPATIBILITY, STATION_SEARCH, STATION_DETAILS, CHARGING_COST_ESTIMATION, CHARGING_TIME_ESTIMATION, REMAINING_RANGE_ESTIMATION, các cặp FAVORITES/MY_VEHICLES/SAVED_TRIPS với READ/MUTATION, NAVIGATION, MIXED_INTENT, UNKNOWN, OUT_OF_SCOPE.

Direct trích tên, SOC, ordinal, giá nếu đủ pattern. Tool-assisted để model chọn operation trong danh sách được cấp và điền tham số. Model không thể đưa mode đã dừng ở clarification vào provider, tự thêm intent hoặc mở rộng allowlist. Nếu router nhận sai, model chỉ có thể chọn giữa những tool đã cấp. Follow-up dùng `previous_vehicle`, `previous_station`, `result_number`, `refine`, `previous_calculation` từ metadata đã xác minh, thay vì suy từ lời assistant cũ. Clarification có thể do router, handler trả ambiguity hoặc renderer thiếu kết quả.

## 11. Function Calling Architecture

Ba factory đăng ký `@Bean AiTools.Tool` với schema JSON. V = `vehicle_name,brand,own_vehicle,nickname,result_number,previous_vehicle`. S = `station_name,previous_station`. Trường được liệt kê là trường schema, các tổ hợp bắt buộc được handler kiểm tra.

| Tool | Purpose | Parameters | Business Service / Data Source | Read/Mutation | Confirmation |
| --- | --- | --- | --- | --- | --- |
| search_stations | Lọc hoặc refine | refine, keyword, area, location_name, use_current_location, radius_km, limit, operator_names, brand_names, connector_codes, statuses, min_power_kw, max_power_kw, min_price_per_kwh, max_price_per_kwh, min_price_exclusive, max_price_exclusive, available_connector_only | StationService, JDBC, VietMap resolvePlace | Read | Không |
| get_station_details | Chi tiết/chỉ đường | name, station_id, result_number, previous_station, navigate | StationService/JDBC | Read | Không |
| get_vehicle_model_details | Thông số | V | EvKnowledgeRepository, catalog/owned vehicle | Read | Không |
| compare_vehicle_models | So sánh 2–3 mẫu | vehicle_names | EvKnowledgeRepository | Read | Không |
| check_vehicle_station_compatibility | Tương thích/quyền sạc | V + S | EV repo, StationService | Read | Không |
| estimate_charging_cost | Điện năng và giá | V + S + initial_soc, target_soc, price_vnd_per_kwh, previous_calculation | EV repo, StationService, EvEstimates | Read | Không |
| estimate_charging_time | Thời gian | V + S + initial_soc, target_soc, charging_type, connector_power_kw, connector_code, connector_standard, previous_calculation | EV repo, station connectors, EvEstimates | Read | Không |
| estimate_remaining_range | Quãng đường | V + current_soc, reserve_soc | EV repo, EvEstimates | Read | Không |
| search_vehicle_models | Tìm danh mục | name | EvKnowledgeRepository | Read | Không |
| get_my_vehicles | Xe cá nhân | page | UserVehicleService | Read | Không |
| get_favorites | Trạm yêu thích | page | DriverLibraryService | Read | Không |
| get_saved_trips | Hành trình đã lưu | name, origin, destination, saved_on, page | DriverLibraryService | Read | Không |
| open_favorites | Mở màn yêu thích | — | Action DTO | Read | Không |
| open_my_vehicles | Mở màn xe | — | Action DTO | Read | Không |
| open_saved_trips | Mở màn hành trình | — | Action DTO | Read | Không |
| prepare_add_favorite | Đề xuất thêm | name, result_number, previous_station | StationService/refs; Library khi confirm | Proposal | Có |
| prepare_remove_favorite | Đề xuất bỏ | name, result_number, previous_station | Library/refs; Library khi confirm | Proposal | Có |
| prepare_add_user_vehicle | Đề xuất thêm xe | name, new_name, result_number | Catalog; UserVehicleService khi confirm | Proposal | Có |
| prepare_update_user_vehicle | Đề xuất sửa xe | name, result_number, new_name, model_name | Owned vehicle/catalog; UserVehicleService khi confirm | Proposal | Có |
| prepare_delete_user_vehicle | Đề xuất xóa xe | name, result_number | Owned vehicle; UserVehicleService khi confirm | Proposal | Có |
| prepare_delete_saved_trip | Đề xuất xóa chuyến | name, origin, destination, saved_on, result_number | Owned trip; Library khi confirm | Proposal | Có |

```mermaid
sequenceDiagram
  participant A as Provider adapter
  participant M as Manager callback
  participant T as Registry / handler
  participant D as Business service / DB
  participant G as Grounding
  A->>M: name / call ID / args
  M->>M: Allowlist, dedup, grounding args
  M->>T: Execute authorized operation
  T->>D: Validate + read/resolve target
  D-->>T: Canonical result
  T-->>M: Data / action / evidence
  M->>G: Capture and verify
  G-->>M: VerifiedLookup
  M-->>A: Projected result
  A->>M: retrievalSettled?
  Note over A,M: Đủ thì kết thúc, thiếu thì cân nhắc round tiếp
```

Manager trả TOOL_NOT_SELECTED hoặc ARGUMENTS_NOT_GROUNDED khi phạm điều kiện; schema sai có thể bị tool từ chối. Hết provider rounds hoặc không có tool call vẫn cần required retrieval, prose model không thay thế bằng chứng. Giới hạn tối đa 5 round và 8 call được xử lý phía adapter. Lượt cuối đòi tool tiếp có thể bị từ chối. Retry HTTP không chạy lại tool ở round đã hoàn thành.

## 12. Prompt & Context Management

`planningInput` ghép prompt một lần mỗi generation tool-assisted: Core + các module EV, Catalog, Station, Estimate, Library, Proposal, Navigation. Có thể thêm hai chỉ dẫn về tham chiếu xe/trạm có sẵn. Context có **một USER turn hiện tại**, **0 historical prose**. Ordered refs, dữ liệu xác nhận và input tính toán cũ giữ trong Backend.

Declarations lấy từ `plan.tools` và giữ qua các round. Round tiếp nối thêm tool call/result đã chiếu, kèm call ID và Gemini thought signature cần thiết cho protocol. Vượt budget preflight thì từ chối trước HTTP, không cắt JSON hoặc bỏ required pairs. Giới hạn input mặc định 6.000 token ước tính. Output 768 cho một tool ở round đầu, mặc định tối đa 1.024 cho round khác.

Ví dụ JSON đã lược nội dung và schema:

```json
{
  "model": "<configured-model>",
  "stream": true,
  "max_completion_tokens": 768,
  "messages": [
    {"role":"system","content":"<Core + Station>"},
    {"role":"user","content":"Tìm trạm quanh địa điểm mẫu"}
  ],
  "tools":[{"type":"function","function":{"name":"search_stations","description":"<description>","parameters":{"type":"object"}}}],
  "tool_choice":{"type":"function","function":{"name":"search_stations"}}
}
```

Gemini dựng `systemInstruction`, `contents`, `functionDeclarations`, `toolConfig` và `generationConfig`. Ví dụ trên minh họa, không phải traffic capture.

## 13. Data Retrieval

`CatalogVehicleNames` và `EvKnowledgeRepository` chuẩn hóa tên và phân biệt exact/candidates, brand/model/variant. Handler trạm có thể resolve theo tên hoặc ordered reference. Handler cá nhân giới hạn theo owner. Vị trí có thể phân giải qua VietMap, dữ liệu trạm và xe vẫn từ ChargeOps. Nếu không tìm thấy hoặc có nhiều lựa chọn, outcome riêng được giữ.

Router xác định operation bắt buộc. Manager dùng `completedRetrieval` kiểm operation và trường mà user hỏi. Tool phụ có thể resolve thực thể nhưng không thay cho required operation. Khi đủ evidence hoặc outcome dừng an toàn như EMPTY/AMBIGUOUS/NOT_ACCESSIBLE, predicate `retrievalSettled` giúp adapter kết thúc sớm. Khi còn thiếu, model có thể đề nghị tool khác trong phạm vi plan.

## 14. Grounding & Response Generation

`LookupEvidence.attach` gắn provenance. `AiGroundingGuard.argumentsAllowed` kiểm args bám câu hỏi và tham chiếu đã xác minh; `canRender` kiểm snapshot đúng scope và operation. `AiToolProjection.project` giữ outcome, count/trang và số tính toán cần thiết; dữ liệu render đầy đủ nằm phía Backend. `renderVerified` và `AiBusinessReply` dựng đáp án, clarification hoặc incomplete. Consumer truyền vào provider bỏ prose model trong nhánh nghiệp vụ. Handler tạo typed navigation action, guard/mapper validate, Mobile kiểm lại trước khi mở route.

## 15. Provider & Rate Limit Management

Adapter Spring được chọn theo `app.ai.provider`, YAML mặc định Gemini, không tự fallback. `AiTokenAudit.enforceInputBudget` chạy trước admission, sau đó `AiProviderAdmission.acquire` kiểm deadline, queue FIFO, quota, cooldown, concurrency và breaker. Permit giữ request quota và input ước tính/output reservation. HTTP timeout dùng thời gian còn lại. Khi nhận headers, Groq remaining/reset có thể siết local state. Khi release, usage đã biết thay estimate; usage thiếu tiếp tục giữ dự trữ bảo thủ.

| Cơ chế | Giá trị mặc định hiện tại |
| --- | --- |
| Manager | 4 workers, queue 16, 1 generation/driver |
| Provider | 2 HTTP đồng thời, queue 8, chờ 6 giây mỗi admission |
| Deadline | 60 giây từ lúc tạo generation; watchdog dọn task/stream hết hạn |
| Local quota | RPM, TPM, RPD, TPD, ITPM, OTPM tùy provider, ngưỡng mặc định 0 nghĩa là chưa đặt. Safety factor 0,90 |
| Retry | 2 attempts/round gồm lần đầu; backoff có jitter, tối đa 3 giây |
| Breaker | 4 lỗi khả dụng, mở 15 giây, một recovery probe |

429 tạm thời có thể retry theo Retry-After/Gemini RetryInfo và deadline; cạn quota dài hạn được phân loại riêng. 503 trước SSE có thể retry và tính vào breaker. Lỗi sau khi stream đã bắt đầu không tự nối response mới. Cancel ngắt worker/queue, đánh thức backoff và đóng stream nếu có. Một generation khác một round và một HTTP attempt. Direct Lookup bỏ qua admission provider, nhưng vẫn dùng worker và persistence; continuation vẫn qua preflight/admission.

## 16. Database & Persistence

| Bảng | Lưu gì | Khi đọc/ghi |
| --- | --- | --- |
| ai_conversations, V17 | User, title, timestamps, deleted_at | CRUD, khóa/kiểm owner và touch khi send |
| ai_messages, V17 | Role, sequence, content, status, input type, request ID, reply, deadline, metadata JSONB | Insert USER/ASSISTANT cùng transaction, start/finish, history và SSE snapshot |
| ai_pending_actions, V18 | Owner, conversation, assistant ID duy nhất, operation, payload, expiry, status, execution result | Stage cùng finish; lock khi confirm/reject/cancel; expire và persist kết quả |

USER luôn COMPLETED. ASSISTANT `PENDING → PROCESSING → COMPLETED/FAILED/CANCELLED`, có thể hủy hoặc fail ngay từ pending. Index unique giữ một active assistant mỗi conversation và idempotency theo conversation/request ID. Regenerate tạo assistant mới trỏ về USER gốc. Pending action có PENDING_CONFIRMATION, COMPLETED, REJECTED, CANCELLED, EXPIRED, FAILED. Không lưu audio, raw provider stream, API key hoặc prompt nguyên văn trong schema AI. Tọa độ request cấp cho task nếu đủ mới; metadata của search/action có thể chứa tọa độ bộ lọc.

```mermaid
erDiagram
  USERS ||--o{ AI_CONVERSATIONS : owns
  USERS ||--o{ AI_PENDING_ACTIONS : owns
  AI_CONVERSATIONS ||--o{ AI_MESSAGES : contains
  AI_CONVERSATIONS ||--o{ AI_PENDING_ACTIONS : contains
  AI_MESSAGES ||--o{ AI_MESSAGES : replies_to
  AI_MESSAGES ||--o| AI_PENDING_ACTIONS : proposes
```

## 17. Concrete Execution Examples

Tất cả ví dụ text đi qua lưu USER/ASSISTANT và stream kết quả như phần 8. Các bước dưới là trace tĩnh, đối chiếu bằng test có sẵn khi được ghi rõ. Chưa có kết quả gọi provider thật cho các lời nhắc này.

| Ví dụ nguyên văn | Routing, args, components | Tool, data và output | Evidence |
| --- | --- | --- | --- |
| A · “CCS2 là gì?” | GENERAL_EV_KNOWLEDGE → GENERAL_KNOWLEDGE → AiBusinessReply.glossary | 0 provider/tool. DB chỉ cho chat. Java giải thích | Test orchestration local |
| B · “Cho tôi thông tin xe BYD ATTO 3.” | VEHICLE_INFORMATION → VEHICLE_PREFIX trích tên → DIRECT_LOOKUP → EV handler | Required get_vehicle_model_details. 0 provider. EvKnowledgeRepository đọc catalog, Guard/renderer tạo spec hoặc kết quả thiếu | Test tra catalog và direct với fixture |
| C · “Tìm trạm VinFast quanh Đại học Phenikaa trong 5 km.” | STATION_SEARCH → TOOL_ASSISTED → chỉ search_stations, cũng là required | Model có thể điền location_name, radius_km và bộ lọc VinFast. Guard → VietMap resolvePlace → StationService/DB → kết quả và action. Có thể 1 round khi đủ | Station search có integration. Cách model hiểu VinFast và exact args NOT VERIFIED |
| D · “Sạc BYD ATTO 3 từ 20% lên 80% hết bao nhiêu tiền nếu giá điện là 3.500 đồng/kWh?” | CHARGING_COST_ESTIMATION → TOOL_ASSISTED vì cú pháp giá không khớp direct regex. Args mong đợi: tên, 0,2/0,8, 3500 VND/kWh | Required estimate_charging_cost; phụ trợ search_vehicle_models/get_vehicle_model_details. EV repo + EvEstimates; 1+ rounds nếu args hợp lệ. Giá là giả định từ user; Java render | Test phép tính và grounding, exact wording/format NOT VERIFIED |
| E · Sau B, “Xe này có công suất sạc DC tối đa bao nhiêu?” | VEHICLE_POWER → named → previous_vehicle nếu có ref, field dc_max_power_kw | DIRECT_LOOKUP, required get_vehicle_model_details, 0 provider; đọc lại thực thể đã xác minh. Thiếu tham chiếu thì clarification | Suy từ regex; exact câu chưa chạy |
| F · “Cho tôi xem danh sách xe của tôi.” | MY_VEHICLES_READ → TOOL_ASSISTED vì mẫu direct hẹp không khớp câu này | Required/selected get_my_vehicles, page nếu cần. UserVehicleService truy xuất xe thuộc driver; Java render; có thể một round. “Xe của tôi” đi direct | Suy từ source, test properties của scope/lookup |
| G · “Thêm trạm sạc này vào danh sách yêu thích.” | FAVORITES_MUTATION → prepare_add_favorite required; phụ trợ get_favorites/search_stations/get_station_details | Nếu resolve được ref, tool chỉ tạo proposal. Finish stage pending row. Card POST /actions/{id}/confirm hoặc decision text đủ điều kiện. Confirmation lock, verify owner/expiry/target, DriverLibraryService ghi favorites; replay trả kết quả cũ | Test ownership, thẻ và xác nhận đồng thời. Không có ref an toàn thì làm rõ |
| H · “Tìm trạm sạc vinfast gần đại họ phenikaa bán kính 5km” | STATION_SEARCH vẫn nhận theo keyword; AI router không tự sửa lỗi gõ | Required/selected search_stations; khả năng resolve địa danh tùy args đã validate và VietMap. Có thể thất bại hoặc cần hỏi lại | Exact typo NOT VERIFIED |
| I · Tool xong, HTTP round sau trả 429 | Vẫn TOOL_ASSISTED vì ít nhất một retrieval chưa đủ | Retry cùng wire round sau khi 429 tạm thời và còn budget/deadline; không replay tool của round trước. Nếu hết retry, có thể render phần verified hoặc báo lỗi | Groq test chứng minh round hai **503** không lặp tool, admission test chứng minh **429** và Retry-After riêng. Kết hợp round hai–429 là suy từ code |

## 18. Architecture Complexity Statistics

Phạm vi đo: 25 file dưới service/ai và 15 file controller/config/repository/DTO/entity/service/helper trực tiếp phục vụ AI (gồm EV catalog repo, VerifiedVehicleData và CatalogVehicleNames). Tổng **40 kiểu top-level qua 40 file Java**, trong đó **2 interface top-level** là AiProvider và AiSupportService; phần còn lại gồm class/record. **5.435 dòng vật lý**, gồm comment và dòng trống, đếm bằng Get-Content. Không cộng nested types, Mobile, test, migration hay code dùng chung của StationService, UserVehicleService, DriverLibraryService và SecurityConfig.

| Phép đếm | Kết quả |
| --- | --- |
| Tools | 21: Station 2, Driver 13, EV 6 |
| Intents / modes | 19 Intent enum, 5 Mode enum |
| Prompt | 8 phần: Core, 7 module |
| Tables | 3 bảng AI trong V17/V18 |
| Config | 36 leaf keys dưới app.ai trong application.yaml; không tính logging ngoài prefix |
| Errors | 19 hằng AI_* trong ErrorCodes; không tính mã nghiệp vụ dùng chung |

Bảng sau đếm nhóm chức năng Backend, gộp service/repository, Manager, mapper và SSE thành 4 nhóm chung. Số nhóm là đường đi điển hình, thay đổi theo lỗi và loại handler.

| Execution Path | Components Involved | Decision Points | Provider Requests | Tool Calls | Response Generator |
| --- | --- | --- | --- | --- | --- |
| General / Clarification / Out-of-scope | 4 chung + router, renderer | Intent/scope | 0 | 0 | Java |
| Direct | 4 chung + router, registry/handler, guard, renderer | Regex, refs, evidence | 0 | 1 local tool | Java |
| Tool-assisted | 4 chung + router, builder, adapter, admission, registry/handler, guard, projection, renderer | Mode, quota, allowlist, required, verdict | 0 nếu chặn trước send; tối đa 5 rounds, 10 HTTP attempts theo mặc định | Tối đa 8 calls được adapter xử lý | Java |
| Proposal | Như tool-assisted + confirmation | Resolve, stage | Như tool-assisted | Theo plan | Java + card |
| Confirmation | Service/repo, confirmation, service nghiệp vụ, mapper | Ownership, expiry, target, state | 0 | 0 | Java |
| Failure / Cancel | Task/watchdog, DB, mapper/SSE, adapter nếu đã gọi | Retry, deadline, terminal | Tùy giai đoạn | Tùy giai đoạn | Java canonical result |

## 19. Responsibility Overlap Observations

- Router chọn allowlist, adapter đưa vào payload, Manager chặn tên ngoài plan và Registry chặn tool chưa đăng ký. Model không được thay thế plan.
- Argument grounding tại Guard xác minh nguồn; handler validate schema; service kiểm quyền và trạng thái nghiệp vụ. Một UUID hợp lệ về cú pháp vẫn có thể bị chặn vì thiếu provenance.
- Guard kiểm evidence có thể dùng; completion predicate kiểm required operation đã đủ field; renderer dựng thông báo. Các lớp tác động khác nhau tới một kết quả thiếu.
- Action được kiểm khi tạo, khi đọc metadata và trước Mobile navigation. Confirmation kiểm lại owner, trạng thái, expiry và target lúc chuẩn bị ghi.
- Manager kiểm per-driver/generation; Admission kiểm HTTP và quota. Deadline tồn tại ở DB/watchdog và ở timeout của mỗi HTTP. Trong tool-assisted có sáu điểm có thể chặn đường chạy: router, admission, parser, manager callback, handler và grounding/completion.

## 20. Current Implementation Limitations

- Tài liệu Phase 1 mô tả đưa lịch sử vào prompt và stream text Gemini. Production hiện tại gửi **0 historical prose turns**, bỏ prose tự do của model và dùng Java dựng câu trả lời nghiệp vụ.
- Các tài liệu chức năng nói đến voice/TTS, nhưng xử lý speech ở phía Mobile. Backend nhận transcript. Khả năng native trên thiết bị cụ thể chưa kiểm thử trong đợt này.
- SSE của model và SSE Mobile là hai kết nối khác nhau, qua cơ chế snapshot/DB. Action cuối lấy qua REST canonical message.
- Rule-based routing không bao phủ mọi cách diễn đạt và mixed intent. Tools của plan được giữ qua mọi rounds. Provider quota/quality/latency thật **NOT VERIFIED**.
- Queue, dedup trong generation, breaker và quota là local theo tiến trình; state quota mất khi restart. Watchdog và row recovery xử lý messages quá hạn theo trạng thái DB.
- Benchmark trước có test giả lập và PostgreSQL tạm. Các test đó không xác nhận mọi lời nhắc sẽ thành công trên model và dữ liệu thật.

## 21. Source Code References

- [AiSupportController](../../../backend/src/main/java/com/smart/evcharging/backend/controller/AiSupportController.java), [AiSupportServiceImpl](../../../backend/src/main/java/com/smart/evcharging/backend/service/impl/AiSupportServiceImpl.java), [SecurityConfig](../../../backend/src/main/java/com/smart/evcharging/backend/config/SecurityConfig.java).
- [AiGenerationManager](../../../backend/src/main/java/com/smart/evcharging/backend/service/ai/AiGenerationManager.java), [AiIntentRouter](../../../backend/src/main/java/com/smart/evcharging/backend/service/ai/AiIntentRouter.java), [AiContextBuilder](../../../backend/src/main/java/com/smart/evcharging/backend/service/ai/AiContextBuilder.java), [AiGroundingGuard](../../../backend/src/main/java/com/smart/evcharging/backend/service/ai/AiGroundingGuard.java), [AiBusinessReply](../../../backend/src/main/java/com/smart/evcharging/backend/service/ai/AiBusinessReply.java).
- [GroqClient](../../../backend/src/main/java/com/smart/evcharging/backend/service/ai/GroqClient.java), [GeminiClient](../../../backend/src/main/java/com/smart/evcharging/backend/service/ai/GeminiClient.java), [AiProviderAdmission](../../../backend/src/main/java/com/smart/evcharging/backend/service/ai/AiProviderAdmission.java), [application.yaml](../../../backend/src/main/resources/application.yaml).
- [AiRepository](../../../backend/src/main/java/com/smart/evcharging/backend/repository/AiRepository.java), [AiEventStream](../../../backend/src/main/java/com/smart/evcharging/backend/service/ai/AiEventStream.java), [AiConfirmationService](../../../backend/src/main/java/com/smart/evcharging/backend/service/ai/AiConfirmationService.java), [V17](../../../backend/src/main/resources/db/migration/V17__create_ai_support.sql), [V18](../../../backend/src/main/resources/db/migration/V18__create_ai_pending_actions.sql).
- [AIChatScreen](../../../mobile/src/features/ai-chat/screens/AIChatScreen.tsx), [useAIChat](../../../mobile/src/features/ai-chat/hooks/useAIChat.ts), [useAIStream](../../../mobile/src/features/ai-chat/hooks/useAIStream.ts), [useChatAudio](../../../mobile/src/features/ai-chat/hooks/useChatAudio.ts).
- [AiSupportIntegrationTests](../../../backend/src/test/java/com/smart/evcharging/backend/AiSupportIntegrationTests.java), [AiIntentRouterTest](../../../backend/src/test/java/com/smart/evcharging/backend/service/ai/AiIntentRouterTest.java), [AiProviderAdmissionTest](../../../backend/src/test/java/com/smart/evcharging/backend/service/ai/AiProviderAdmissionTest.java), [GroqClientTest](../../../backend/src/test/java/com/smart/evcharging/backend/service/ai/GroqClientTest.java), [StationAiSearchIntegrationTests](../../../backend/src/test/java/com/smart/evcharging/backend/service/ai/StationAiSearchIntegrationTests.java).
- [SRS](../../srs.md), [Tổng kết Phase 1–5](ai-support-final-evaluation.md), [Phase 5 benchmark](ai-improvement-phase-5-rate-limit-management-benchmark.md).

## 22. Conclusion

Khi tiếp quản, lần theo AIChatScreen → AiSupportServiceImpl.send → AiGenerationManager.orchestrate. Router chọn cách chạy, registry/handler truy xuất dữ liệu, Grounding Guard quyết định bằng chứng nào được dùng và Java tạo nội dung cuối. Khi debug provider, tách ba đơn vị: generation, round và HTTP attempt. Điều đó cho biết retry chỉ gửi lại HTTP hay đang tạo một lượt trả lời mới theo yêu cầu của Driver.
