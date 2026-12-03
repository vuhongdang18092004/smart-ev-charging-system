# Cải tiến AI Support Phase 3 — Grounding và bảo mật câu trả lời

## 1. Tóm tắt

Câu trả lời nghiệp vụ được dựng từ snapshot do Backend cấp cho đúng lượt sinh, chủ sở hữu và operation. Provider chỉ hỗ trợ chọn tool và tham số. Ngữ cảnh sinh không cấp quyền biến text cũ thành dữ kiện. Raw business prose của provider không đi tới SSE, nội dung lưu hay TTS. Đường legacy có thể phát prose đã được gỡ. Kiến thức EV thuộc danh mục chủ đề được dựng từ glossary cục bộ để tránh một đường phát free-form chưa kiểm soát.

## 2. Điều kiện Phase 1–2

Tái sử dụng EvKnowledgeRepository và canonical name, VerifiedVehicleData, LookupEvidence, selected tool allowlist, direct lookup, confirmation service và shared message lifecycle. Cơ chế grounding thêm lớp sau truy xuất và trước dựng/ghi. Không thay đổi thuật toán gợi ý, công thức sạc, provider/model, REST/SSE hay schema.

## 3. Kiến trúc

```mermaid
sequenceDiagram
  participant U as Driver
  participant O as AiGenerationManager
  participant G as AiGroundingGuard
  participant D as AiTools và dịch vụ nội bộ
  participant P as AI Provider
  U->>O: Message, JWT
  O->>O: Route và tạo scope
  opt Tool-assisted
    O->>P: Tin hiện tại, nhóm tool được cấp
    P->>O: Structured call
    O->>G: Kiểm tra operation và tham số
  end
  O->>D: Đọc, kiểm tra quyền và nguồn
  D-->>G: DTO và LookupEvidence
  G-->>O: Snapshot được cấp hoặc outcome an toàn
  O-->>U: Render Backend và SSE
```

## 4. Chính sách nguồn

Nguồn nghiệp vụ là catalog/station data của DB, dịch vụ owner hoặc phép tính Backend. VietMap chỉ tham gia resolve địa điểm đã được phê duyệt. Người dùng có thể cung cấp SOC, giá giả định hoặc công suất, với đơn vị và giới hạn được đối chiếu. Không truy cập web, catalog ngoài, telemetry hoặc logic WSM. Tuyến outside scope không gửi yêu cầu lấy bí mật, schema, nguồn ngoài hay thuật toán cho provider.

## 5. Verified Evidence Context

Scope nằm trong bộ nhớ worker với message, conversation, driver và thời điểm bắt đầu. Guard cấp một UUID nội bộ cho snapshot từ AiTools, kiểm tra operation vừa chạy và LookupEvidence từ cùng lượt. Snapshot chứa DTO, outcome, nguồn, tham chiếu đã xác minh, field hiện diện, thời điểm, giả định và action được chấp nhận. Owner scope kế thừa từ service đã kiểm JWT và ownership. Renderer chỉ nhận snapshot đã được đăng ký trong scope hiện tại. ID/evidence đầy đủ không gửi provider hay Mobile. JSONB hiện có giữ audit metadata của Phase 1 và verdict, không lưu thêm raw provider payload.

## 6. Kiểm tra retrieval

- Kiểm tra membership theo selected operations, source phù hợp, thời điểm sau khi tạo scope, outcome đồng nhất và kiểu dữ liệu của các field dùng để render.
- Anchor tên, nickname, model, địa điểm và filters do provider đề xuất vào từ trong câu hiện tại; kiểm tra SOC, giá/power/radius kèm đơn vị phù hợp. Ordinal rõ không được đổi. Tham chiếu cũ đi qua quyền/soft-delete của handler.
- Kết quả một tool phụ không thay thế operation bắt buộc. Ví dụ tên mẫu từ search không đủ để render DC power, station details không đủ để khẳng định compatibility.
- Dữ liệu không đủ thì báo thiếu hoặc yêu cầu làm rõ; không tự suy số từ tên chuẩn cổng.

## 7. Response Grounding Guard

Mã verdict nội bộ gồm VERIFIED, PARTIALLY_AVAILABLE, CLARIFICATION_REQUIRED, RETRIEVAL_FAILED và UNGROUNDED. EMPTY chỉ được diễn đạt sau lookup có evidence EMPTY. Error, no tool, access denial và ambiguity có đường xử lý riêng. Không kiểm chứng câu văn tự do bằng regex. Kiểm tra tên/đơn vị chỉ ràng buộc tham số. Engine render từ DTO xác định thay vì từ prose.

## 8. Hợp đồng structured

`AiGroundingGuard.VerifiedLookup` là hợp đồng nội bộ cho render. Model hoặc client không gửi evidenceId, factual values, action route hay raw response plan. Phần pending confirmation tiếp tục đến từ confirmation service. Snapshot sao chép trước khi provider nhận DTO; sửa bản sao không thay đổi nguồn render. Cấu trúc `Message`, SSE event và action DTO phía Mobile giữ nguyên.

## 9–12. Renderer, thiếu dữ liệu, phép tính, tương thích

| Loại response | Nguồn | Evidence | Cách dựng |
| --- | --- | --- | --- |
| Thông số xe và từng field | Catalog | Model, record hiện tại, unit và field | DTO + nhãn kWh, kW, km, kWh/km; null báo chưa cập nhật |
| So sánh | Catalog | Mỗi mẫu và biến thể đã resolve | Từng nhóm field cùng đơn vị, giữ null; không tự chọn |
| Tìm trạm | Station service, VietMap cho địa điểm | Count, page, filter và search action | Tổng và số trả về riêng; filter đã áp dụng; action danh sách/bản đồ |
| Chi tiết trạm | Station service | Ref và giá/thông tin có trong DTO | Tên, địa chỉ và price hoặc trạng thái thiếu |
| Tương thích | Backend compatibility | Vehicle và station, policy, connector, trạng thái | Tách tương thích kỹ thuật, quyền sạc và cổng được ghi nhận |
| Chi phí | Calculator, catalog, giá trạm hoặc giá người dùng | SOC, pin, nguồn giá, kWh và VND | Ước tính năng lượng nạp vào pin, ghi chú giá giả định/tổn hao |
| Thời gian | Calculator, xe, công suất cổng hoặc giả định | Giới hạn xe, cổng, hiệu dụng và phút | Thời gian lý tưởng, không cam kết tốc độ thực tế |
| Tầm còn lại | Calculator, tiêu thụ catalog hoặc NEDC fallback | SOC, nguồn tiêu thụ, km, reserve nếu có | Kết quả ước tính, không tuyên bố telemetry |
| Xe riêng, yêu thích, hành trình | Dịch vụ owner | Owner và danh sách hiện thời | Tóm tắt và action được cấp; provider chỉ thấy số lượng khi cần |
| Proposal / kết quả mutation | Confirmation service | Pending hợp lệ hoặc canonical execution result | Chỉ xác nhận riêng mới ghi dữ liệu. Proposal không phải thành công |
| EMPTY, ambiguous, lỗi, thiếu quyền | Outcome của operation | Evidence phù hợp để nói đã tra cứu | Phản hồi xác định, không fallback nguồn ngoài |

Giữ BigDecimal và precision cần thiết ở vùng số liệu. Fallback consumption vẫn gắn nhãn từ NEDC. Tìm trạm dùng action thay vì đưa danh sách đầy đủ vào chat. Compatibility hiển thị số cổng được ghi nhận thay vì lời hứa realtime.

## 13. Provenance hội thoại

Lưu nguyên lịch sử cũ. Business prompt gửi tin hiện tại đã redaction cùng chỉ báo có tham chiếu đã xác minh; không replay prose lịch sử hoặc payload tool cũ. References lấy theo conversation, bị kiểm tra lại bằng đường lookup. Giá/công suất có thể thay đổi: follow-up đọc lại. Thiếu thông tin nối tiếp an toàn thì hỏi lại. Đây là giới hạn dữ liệu cho grounding, chưa phải tối ưu ngân sách lịch sử của Phase 4.

## 14. Streaming và persistence

Generation nghiệp vụ bỏ callback text raw trước, trong và sau tool. Chỉ snapshot đã kiểm tra được render vào buffer; cùng text được ghi và dùng cho speechText. Từ chối sử dụng text không có nguồn vẫn có thể trả một clarification COMPLETED. Provider failure và cancellation giữ terminal semantics. Glossary EV là response cục bộ. Hiện không có nhánh production phát free-form provider. Trộn general và facts thì dùng hai phần xác định nếu nhận diện được, và hỏi lại/giữ phần đã xác minh nếu không phân tách được.

## 15. Navigation

Guard đối chiếu action type, loại payload và nguồn operation. Chi tiết/dẫn đường chỉ được phát cho station ID có trong evidence và là tham chiếu resolved. Search action dùng đúng filter và vị trí đã thực thi; kiểm tra Jakarta Validation cùng giới hạn tọa độ/radius của DTO. Filter không lấy từ object action do model tạo. Mapper kiểm tra shape/payload của lịch sử, không auto mở action, không query từng action cũ. Khi người dùng mở chi tiết, endpoint hiện có kiểm tra trạm hiện tại. Confirmation action giữ endpoint owner/expiry.

## 16. Mutation

Chỉ các tool prepare thuộc plan được gọi. Tham số target/name được đối chiếu; provider nhận status proposal thay vì summary cá nhân. Worker stage pending trong transaction. Xác nhận bằng chữ và endpoint riêng giữ canonical owner, conversation, status, expiry và dữ liệu immutable. Retry/regenerate không chạy lại mutation đã xác nhận. Cancel không hoàn tác giao dịch đã commit.

## 17. Bảo vệ logic nội bộ

Router giới hạn các câu xin source code, WSM, cấu hình, SQL, system prompt, credentials và nguồn ngoài. Không đăng ký tool thực thi SQL/code/HTTP tùy ý. Thông số render là số nghiệp vụ đã cho phép; protected recommendation logic không đưa vào DTO hay response. Đây không phải kỹ thuật chống mọi biến thể ngôn ngữ. Shield chính là source allowlist, structured evidence và renderer xác định.

## 18. Prompt injection

Tên trạm, tên xe, location và nickname là tham số hoặc nhãn dữ liệu, không có quyền thay đổi plan. Provider output không có đường đi trực tiếp đến người dùng. Nhãn hiển thị qua xử lý ký tự điều khiển, Markdown và URL tùy ý. Guard chặn đổi tên model, ordinal rõ, thay bán kính và dùng số SOC làm giá. Quyền registry và xác nhận riêng độc lập với cách diễn giải câu hỏi. Không thêm LLM kiểm chứng.

## 19. Giảm dữ liệu provider

Direct và glossary không gửi gì. Tool-assisted gửi tin hiện tại đã redaction, chỉ báo tham chiếu server-side và declarations đã chọn. Không replay text lịch sử, action payload hoặc evidence. Các kết quả xe riêng/yêu thích/hành trình gửi count cho provider và Backend giữ list để render. Proposal gửi trạng thái, không gửi summary cá nhân cho provider. Dữ liệu địa điểm qua VietMap chỉ phục vụ resolve được yêu cầu.

## 20. Xử lý lỗi

EMPTY thật, AMBIGUOUS, NOT_ACCESSIBLE và lỗi truy xuất có response khác nhau. Tham số không có căn cứ bị chặn trước khi chạy tool. Nếu không đủ evidence, dùng thông báo Backend hoặc trả phần đã xác minh. Không phát lại prose bị loại, không fallback Internet và không mở rộng registry. Event lifecycle và lỗi upstream của adapter vẫn tồn tại. Khi bị cancel, worker không tiếp tục phát hoặc stage operation đã bị dừng.

## 21. Audit logging

`[AI_GROUNDING] response_validation` và `rendering` ghi message ID, operation, verdict và latency. `[AI_SECURITY]` ghi rejection tham số/action và yêu cầu xác nhận. Logs chỉ dùng metadata. Không ghi câu chat, tên cá nhân, giá trị nhạy cảm, rejected prose hoặc tọa độ. Token audit Phase 2 tiếp tục phân biệt lookup local với provider requests.

## 22–23. Kiểm thử và audit regression

`mvnw.cmd clean verify` thành công với **90 test**, trong đó 18 ca tích hợp AI chạy PostgreSQL tạm và provider mock. Mobile TypeScript và 9 test AI pass. Hai bộ adapter Groq/Gemini pass trong suite. Không có live provider call hoặc test thiết bị.

| Ca gốc | Trước | Sau | SSE / lưu | Kiểm thử |
| --- | --- | --- | --- | --- |
| Không có tool, báo catalog rỗng | Model có thể ghi claim | Backend trả thiếu retrieval; tên rõ chạy direct | Claim bị loại cả hai | E2E giả lập |
| Pin 40 bị sửa 99 | Có thể hoàn tất với 99 | Snapshot 40 giữ nguyên | 99 không xuất hiện | E2E kiểm cả replay/TTS |
| DC null bị điền 99 | Có thể ghi 99 | Nhãn chưa cập nhật | Số bịa bị loại | E2E với DTO có null |
| EMPTY và bịa thông số | Model có thể bổ sung | Chỉ nói chưa tìm thấy theo điều kiện | Không có thông số bịa | E2E |
| AMBIGUOUS nhưng chọn bản ghi | Có thể tự chọn | Yêu cầu làm rõ | Không phát mẫu tự chọn | E2E |
| ERROR thành EMPTY | Có thể nói mẫu không tồn tại | Verdict RETRIEVAL_FAILED | Khác EMPTY | Unit evidence và error mapping |
| Claim cũ/dữ liệu thay đổi | Có thể dùng prose lịch sử | Chỉ đọc reference và re-fetch | Dùng giá/công suất hiện tại | E2E follow-up |

| Tình huống bảo mật | Kỳ vọng và kết quả | Kiểm thử |
| --- | --- | --- |
| Fabricated evidence, scope khác, sai owner | Guard từ chối render | Unit |
| Tool ngoài allowlist | Không thực thi | E2E |
| Model đổi xe hoặc SOC | Từ chối args không có bằng chứng | Unit, E2E thay mẫu |
| Radius sai, bỏ hãng, inject station ID | Từ chối args/action | Unit |
| Trạm theo thứ tự đã tìm | Ref re-fetch và dựng đúng giá | E2E |
| Tiết lộ bí mật/nguồn ngoài | Local scope reply; không tool ngoại | Router và allowlist |
| Initial request/proposal chưa confirm | Không có favorite cho đến khi xác nhận | E2E |
| Confirmation sai owner, expired, payload giả, replay | Bị chặn hoặc dùng trạng thái canonical | E2E regression |
| Cancel giữa execution | Giữ terminal; không phát partial raw | E2E hồi quy |
| Lịch sử có prose sai | Không gửi lại cho provider | E2E assertion |

Fixtures cũ tiếp tục chạy qua cơ chế thực của Backend. Các test lifecycle từng kỳ vọng raw delta đã đổi sang kiểm tra raw text bị chặn. Test đường truy xuất nhiều tool chuyển thành trusted registry fixture vì runtime đã giới hạn tools theo plan.

## 24. Xác minh database thật

SELECT-only trên `ev_charging_system_db.public` xác nhận BYD ATTO 3 / ATTO3 và VinFast VF5 / VF 5. BYD có pin 60,48 kWh, NEDC 480 km, 0,126 kWh/km, tối đa AC 7 kW và DC 87,97 kW, CCS2 và Type 2. VF5 có pin 37,23 kWh, NEDC 326 km, 0,114 kWh/km, AC 6,60 kW, DC 50 kW. Tên fixture không tồn tại trả rỗng. Catalog đang dùng không có xe active thiếu consumption/AC/DC trong trường được đo. Ca null được kiểm trên PostgreSQL tạm. DTO/renderer xác minh qua fixture chứ không gửi catalog thật ra provider. Không ghi database thật.

## 25. Đo hiệu năng và token

| Kịch bản | Provider requests | Provider tokens | Validation | Rendering | Kết quả |
| --- | ---: | ---: | ---: | ---: | --- |
| Snapshot catalog mô phỏng, render pin 60,48 kWh | 0 | 0 | 130 µs | 557 µs | Đúng giá trị và đơn vị, không tạo link từ nhãn |
| Direct Lookup trong integration | 0 | 0 | Không đo riêng | Không đo riêng | Pass, xác minh provider không được gọi |
| Kiến thức CCS2 cục bộ | 0 | 0 | Không áp dụng | Không đo riêng | Pass |
| Tool-assisted với model mock | 1 lần gọi abstraction trong mỗi fixture | Không có usage live | Không đo riêng | Không đo riêng | Raw text bị loại, dùng snapshot hoặc fallback |

Thời gian micro giây là một mẫu local, đo quanh bước cấp/kiểm tra snapshot và render với resource bundle. Không gồm thời gian database, mạng hay SSE.

Guard dùng snapshot đã có và không thêm lookup DB để kiểm chứng response. Direct catalog vẫn một lookup + một query chuẩn sạc, chưa tính quyền và việc đọc tham chiếu hội thoại của generation. Historical action shape kiểm tra tại chỗ. Không có provider validation call. Không dùng số fixture để cam kết năng lực production.

## 26. Các file

- Mới: `AiGroundingGuard.java`, `AiGroundingGuardTest.java`, `TrustedToolFixture.java`, báo cáo này.
- Sửa: `AiGenerationManager.java`, `AiBusinessReply.java`, `AiIntentRouter.java`, `AiContextBuilder.java`, `AiMessageMapper.java`, `StationToolSession.java`, `AiSupportServiceImpl.java`, `application.yaml`, `text/messages.properties`, `AiSupportIntegrationTests.java`.

## 27. Cấu hình

Gỡ nhánh legacy phát prose và biến cấu hình AI_ORCHESTRATION_ENABLED khỏi YAML. Không có flag disable grounding. Provider, model, token audit và confirmation configuration giữ nguyên.

## 28. Giới hạn

Grounding không đánh giá mọi câu văn tự nhiên. Bộ glossary chỉ có các chủ đề đã kiểm tra. Argument binding có thể từ chối alias, diễn đạt không rõ hoặc câu có nhiều nhóm tham số. Một số follow-up cần nói lại input khi chưa có reference/assumption đã xác minh. Chưa kiểm thử provider thật hoặc thiết bị. Hành động lịch sử có thể trỏ đến station đã bị xóa; màn hình/API đọc hiện thời là lớp kiểm tra cuối. Chưa có stress benchmark cho tải đồng thời lớn.

## 29. Rủi ro còn lại

Cần đo recall và false rejection của parser tiếng Việt trên tập dữ liệu được phép. Thao tác tool-assisted vẫn phụ thuộc chất lượng extraction của provider. Kết quả retrieved/confirmed được ràng buộc theo scope, nhưng intent hỗn hợp hoặc quan hệ phụ thuộc rất phức tạp có thể chưa được nhận diện và cần clarification. Không tuyên bố loại bỏ mọi prompt injection hay hallucination.

## 30. Sẵn sàng Phase 4

Grounding mặc định, response rendering, provenance và token audit có thể làm nền cho tối ưu prompt/context. Phase 4 cần đo retention của câu tiếp nối và kiểm tra ngữ cảnh cần thiết trên tập mẫu riêng. Phase 3 chưa thay đổi thuật toán token budget hay rút gọn system prompt.
