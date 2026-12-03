# ChargeOps AI Support — Backend Phase 1

## Kiến trúc và dữ liệu

Spring MVC xác thực JWT DRIVER và kiểm tra quyền sở hữu từ principal. Service khóa hội thoại khi ghi. JDBC lưu USER và ASSISTANT trong một transaction; worker gọi `AiProvider` sau commit. `GeminiClient` dùng Java HTTP Client và Jackson đọc REST `streamGenerateContent?alt=sse`, với khóa trong header `x-goog-api-key`. Worker, hàng đợi và số subscription đều có giới hạn.

V17 thêm `ai_conversations` với UUID, chủ sở hữu, tiêu đề, cờ tự đặt tên và soft delete. `ai_messages` có UUID, khóa ngoại hội thoại, role, text, metadata JSONB, loại input, trạng thái, tham chiếu tin gốc cùng hội thoại, request ID và deadline. Cả hai có audit timestamps. Identity `sequence_no` giữ thứ tự ổn định. Unique index chặn request trùng và giới hạn một generation đang hoạt động mỗi hội thoại. Metadata chứa `schema_version`, `speech_text`, `actions` và `error_code` khi có.

Context gồm chỉ dẫn hệ thống, lịch sử COMPLETED cùng hội thoại đến tin USER hiện tại và tin mới nhất. Regenerate dùng lại context tại tin USER gốc. Ngân sách context ước lượng bằng byte UTF-8 và framing. Bộ lọc che khóa Gemini đang cấu hình, JWT và credential có định dạng nhận diện được. Client nên tránh gửi bí mật trong chat vì chuỗi tùy ý có thể lọt qua bộ lọc. Backend bỏ qua phần suy luận riêng của Gemini.

`AiTools` chuẩn bị schema, validation, authorization, phân loại tác vụ, correlation, khóa idempotency và cancellation. Phase 1 có registry rỗng và từ chối function call hoặc mã thực thi từ upstream. DTO action giới hạn enum và kiểu payload; tool ở giai đoạn sau cần kiểm tra ID và quyền trên dữ liệu thật. `actions` hiện luôn rỗng. `speech_text` là văn bản đã lọc cho TTS phía client sau này.

## API

Prefix `/api/v1/ai`. Gửi JWT qua `Authorization: Bearer <access-token>`. JSON snake_case và envelope `{ "success": true, "data": ... }` ngoài SSE và HTTP 204. Danh sách phân trang `page` và `size`, mặc định 20 phần tử, mới nhất trước. Resource của tài khoản khác trả 404.

| Method và path | Hành vi |
|---|---|
| POST /conversations | 201. `title` tùy chọn. Tự lấy tiêu đề từ tin đầu nếu cần. |
| GET /conversations | 200. Danh sách của tài xế. |
| GET /conversations/{id} | 200. Chi tiết. |
| PATCH /conversations/{id} | 200. Đổi tên qua `{ "title": "..." }`. |
| DELETE /conversations/{id} | 204. Xóa mềm, ẩn lịch sử và hủy generation. |
| GET /conversations/{id}/messages | 200. Lịch sử phân trang. |
| POST /conversations/{id}/messages | 202. Trả `user_message` và `assistant_message`. Cùng UUID và nội dung trả bản ghi gốc, thay đổi nội dung với cùng ID trả 409. |
| GET /messages/{id} | 200. Bản ghi chính thức. |
| GET /messages/{id}/stream | 200. SSE cho ASSISTANT. |
| POST /messages/{id}/cancel | 200. Hủy hoặc trả nguyên trạng thái cuối. |
| POST /messages/{id}/regenerate | 202. Tạo ASSISTANT mới bằng USER gốc của câu trả lời đã kết thúc. |

```json
{"content":"CCS2 và Type 2 khác nhau như thế nào?","input_type":"TEXT","client_request_id":"1c191a76-506c-45d1-a2ac-b5b141c0c822"}
```

`content` tối đa 3000 ký tự. VOICE dùng transcript và không lưu audio.

## Lifecycle và SSE

USER vào COMPLETED khi tiếp nhận. ASSISTANT đi từ PENDING sang PROCESSING rồi COMPLETED, CANCELLED hoặc FAILED. PENDING có thể bị hủy hoặc vào FAILED khi hết hạn hay hàng đợi đầy. Trạng thái cuối được bảo vệ bằng điều kiện cập nhật trong SQL.

`started` chứa snapshot, `status` báo trạng thái đang xử lý, `delta` chứa text mới từ Gemini. Delta có thể gộp theo nhịp 500 ms và để lọc credential ở ranh giới từ. `completed`, `cancelled` và `error` chứa nội dung đầy đủ hiện có. Payload dùng `message_id`, `sequence`, `status`, `content` và `error_code`. Client dùng terminal event để thay toàn bộ text hoặc GET lại bản ghi. Heartbeat dùng SSE comment mỗi 10 giây khi cần. Các event về tool và action dành cho giai đoạn sau.

Sequence tăng theo từng kết nối. Reconnect nhận snapshot mới và sequence mới. Client disconnect giải phóng subscription, generation tiếp tục. Cancel lưu phần đã tạo, đóng stream Gemini và ngắt task. Cancel không hoàn tác tác vụ đã commit. Worker phục hồi chuyển bản ghi quá hạn sang FAILED với `error.ai-interrupted`. Phần đang stream chưa ghi có thể mất khi process chết đột ngột. Phase 1 hỗ trợ một instance cho generation và SSE vì buffer và task registry nằm trong tiến trình.

## Cấu hình, lỗi và kiểm thử

Đặt `GEMINI_API_KEY` phía Backend. Chọn model được cấp quyền và hỗ trợ streaming, function calling. Ví dụ `GEMINI_MODEL=gemini-3.8-flash`. [Gemini 3.8 Flash](https://aistudio.google.com/docs/models/gemini-3.8-flash) · [REST streaming](https://aistudio.google.com/api-reference/generate-content/stream-generate-content).

| Biến | Mặc định |
|---|---|
| `GEMINI_API_KEY` / `GEMINI_MODEL` | Rỗng. Model ID không có tiền tố `models/`. |
| `AI_WORKERS` / `AI_QUEUE_CAPACITY` | 4 / 16 |
| `AI_MAX_SUBSCRIPTIONS` | 32 |
| `AI_MAX_ESTIMATED_INPUT_TOKENS` / `AI_TOOL_OUTPUT_TOKENS` | 6000 / 768 |
| `AI_MAX_OUTPUT_TOKENS` | 1024 |
| `AI_GENERATION_TIMEOUT_SECONDS` | 60, gồm thời gian chờ worker |

Connect timeout là 5 giây. Watchdog giới hạn thời gian chờ và đọc stream. Thiếu cấu hình trả 503 `error.ai-not-configured` khi gửi hoặc tạo lại; CRUD và lịch sử vẫn hoạt động sau V17. Lỗi phát sinh sau 202 được ghi FAILED và trả qua SSE hoặc GET. Mã gồm `error.ai-upstream-auth`, `error.ai-upstream-limit` cho hạn mức hoặc quota, `error.ai-timeout`, `error.ai-upstream`, `error.ai-response-blocked` và `error.ai-busy`. Backend không tự retry upstream.

Chạy Maven Wrapper với `verify` trên PostgreSQL tạm. Bật `FLYWAY_ENABLED=true`, `AUTH_ENABLED=true`, `AUTH_INTEGRATION_TEST=true` và cấu hình khóa JWT/OTP thử nghiệm. Để trống hai biến Gemini khi chạy suite; integration tests dùng Gemini và mail giả lập. Để thử provider thật, dùng tài khoản DRIVER thử nghiệm tạo hội thoại, gửi tin, mở SSE, thử ngắt và kết nối lại, rồi thử cancel/regenerate. Thử provider thật dùng quota.

## Tệp triển khai

- Migration. `V17__create_ai_support.sql`.
- API và dữ liệu. `AiSupportController.java`, `AiRequests.java`, `AiResponses.java`, `AiConversation.java`, `AiMessage.java`, `AiRepository.java`, `AiSupportService.java`, `AiSupportServiceImpl.java`.
- Sinh phản hồi và SSE. `AiProvider.java`, `GeminiClient.java`, `AiContextBuilder.java`, `AiSecrets.java`, `AiGenerationManager.java`, `CancellationToken.java`, `AiEventStream.java`, `AiMessageMapper.java`, `AiTools.java`.
- Cấu hình và quy ước ứng dụng. `AiConfig.java`, `AiProperties.java`, `SecurityConfig.java`, `BearerSessionFilter.java`, `GlobalExceptionHandler.java`, `ErrorCodes.java`, `messages.properties`, `application.yaml`, `backend/.env.example`.
- Kiểm thử. `AiSupportIntegrationTests.java`, `AiContextBuilderTest.java`, `AiToolsTest.java`, `GeminiClientTest.java`, `AuthIntegrationTests.java`.
- Tài liệu. `ai-support-phase-1.md` và `srs.md`.

## Chuyển dịch vụ AI

Backend chọn provider khi khởi động. Dùng `AI_PROVIDER=gemini` với `GEMINI_API_KEY` và `GEMINI_MODEL`, hoặc `AI_PROVIDER=groq` với `GROQ_API_KEY` và `GROQ_MODEL` (mặc định `qwen/qwen3.8-27b`). Giữ cả hai cấu hình trong `backend/.env` và khởi động lại Backend sau khi chuyển. Cả hai provider dùng chung API cho Mobile và cơ chế xác nhận thao tác.
