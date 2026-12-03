# Báo cáo gỡ AI Chat Support cũ

## 1. Tóm tắt và trạng thái ban đầu

Đã gỡ triển khai AI Chat cũ từ Backend và Mobile, gồm các thay đổi AI chưa commit của Phase 5, runtime trace và Hybrid. Kiểm tra Git trước khi sửa và tạo bản sao các file đang có trước khi xóa hoặc di chuyển. Không reset worktree hoặc hoàn tác commit. Có thay đổi chưa commit trong tài liệu và cấu hình dùng chung. Các sửa đổi chỉ chạm phần liên quan AI.

## 2. Thành phần thay đổi

| File hoặc nhóm | Hành động | Lý do | Tác động |
| --- | --- | --- | --- |
| Backend controller, service, DTO, repo/model AI | Gỡ | Giao diện API và persistence của chat đã ngừng | Gỡ 15 mappings theo method/path, gồm hội thoại, SSE, regenerate và action |
| Backend service/ai | Gỡ | Orchestration, prompts, tools, grounding, provider, token audit, rate limit, watchdog và cancellation riêng | Không còn workers hay scheduler AI |
| EvKnowledgeRepository, CatalogVehicleNames, VerifiedVehicleData, EvEstimates | Gỡ | Cross-reference source/test chỉ dẫn tới chat | Vehicle catalog và phép tính gợi ý nghiệp vụ vẫn dùng code độc lập |
| App config, .env.example, AI errors/messages | Bỏ prefix, flags, Gemini/Groq, logging AI | Runtime ngừng sử dụng | .env local của Developer và secret stores được giữ |
| SecurityConfig | Bỏ AI matcher và async exception riêng cho SSE AI | API đã gỡ | Các matcher role của nghiệp vụ và JWT tiếp tục được dùng |
| Mobile tab, route và src/features/ai-chat | Gỡ | Chat, audio, actions, state, history, SSE đã ngừng | Các tab Home, Stations, Blog và Profile giữ nguyên |
| Mobile Axios và Expo config | Bỏ getter/ngoại lệ log riêng cho AI và speech plugin | Xóa các chỗ nối tới feature cũ | Session refresh, logging chung và quyền vị trí tiếp tục được dùng |
| Mobile package/lock | Bỏ expo-speech, expo-speech-recognition, expo-clipboard và expo-crypto | Các import cuối cùng thuộc feature đã gỡ | Giữ Expo Dev Client, Axios, Expo Router, TanStack Query, Zod và dependency dùng chung |
| Tests | Gỡ 13 file Java AI và 1 file 9 test Mobile AI. Thêm assertion route vào smoke test startup | Suite còn lại kiểm tra ứng dụng sau removal | Giữ integration nghiệp vụ, bao gồm Flyway history, trạm, auth và VietMap |
| Tài liệu | Lưu trữ 17 Markdown legacy AI; sửa README, SRS, Mobile.md | Phân biệt lịch sử với trạng thái triển khai | Mục tiêu AI Support tương lai vẫn trong SRS |

Backend không có dependency Maven chỉ dành cho provider. Các adapter dùng Java HttpClient/Jackson trong stack hiện có. Không nâng dependency ngoài phạm vi.

## 3. Nghiệp vụ giữ lại

Authentication và JWT/refresh, admin/operator/driver, quản lý trạm và cổng, station search/filter/detail, vehicle catalog, xe cá nhân, favorites, saved trips, lập hành trình và gợi ý trạm, VietMap và phần thanh toán hiện có. Không sửa công thức, thuật toán hoặc chính sách quyền các tính năng này. Giữ `VietMapClient.resolvePlace` và test của nó trong module tích hợp dùng chung.

## 4. Flyway và kế hoạch xóa dữ liệu riêng

Các migration V17 `create_ai_support` và V18 `create_ai_pending_actions` giữ nguyên byte, tên và thứ tự. Ba bảng vẫn tồn tại. Các test schema lịch sử vẫn được phép tham chiếu chúng, runtime ứng dụng đã gỡ repository và câu lệnh truy cập.

- `ai_conversations` trỏ `users`, có index lịch sử theo chủ sở hữu.
- `ai_messages` trỏ conversation, có self-FK cùng conversation cho reply. Constraints/index bảo vệ trạng thái, idempotency theo client request, một message active, thứ tự và deadline.
- `ai_pending_actions` trỏ user, conversation và cặp conversation/assistant message. Có unique theo assistant và partial unique cho action đang chờ, index owner và constraints lifecycle.

**Đề xuất sau khi Developer duyệt riêng:** kiểm tra schema, các dependency trong PostgreSQL và Flyway đã chạy tới version nào. Sao lưu có mã hóa/kiểm soát truy cập và thử restore trên PostgreSQL tách biệt. Tạo migration forward theo số version kế tiếp lúc đó, drop theo thứ tự pending actions → messages → conversations. Dùng `RESTRICT` hoặc mặc định tương đương sau khi đã xác nhận schema để các dependency ngoài dự kiến làm migration thất bại. Bản nháp thao tác:

```sql
DROP TABLE ai_pending_actions RESTRICT;
DROP TABLE ai_messages RESTRICT;
DROP TABLE ai_conversations RESTRICT;
```

Migration sẽ xóa hội thoại, câu hỏi/trả lời, transcript, trạng thái, metadata và lịch sử/payload xác nhận trong ba bảng, kèm constraints/index của chúng. Các thay đổi nghiệp vụ đã được xác nhận và ghi vào bảng đích tiếp tục tồn tại. Việc khôi phục đòi hỏi restore đã kiểm chứng hoặc phục hồi dữ liệu theo quy trình DBA, không trông đợi rollback đã commit. Bản nháp ở đây chưa được đưa vào thư mục Flyway và chưa chạy trên database đang dùng.

## 5. Audit và thống kê

| Chỉ số theo inventory AI | Trước | Sau |
| --- | ---: | ---: |
| File Java production | 41 | 0 |
| Dòng Java production vật lý, gồm trống/comment | 5.760 | 0 |
| File Mobile UI/feature/route | 21 | 0 |
| API mappings method/path | 15 | 0 |
| Config leaf properties app.ai | 42 | 0 |
| Dependency khai báo riêng AI ở Backend / Mobile | 0 / 4 | 0 / 0 |
| Test file Java / Mobile | 13 / 1 | 0 / 0 |
| Bảng AI trong Flyway schema | 3 | 3 |

Inventory Java gồm package service/ai và các lớp chỉ phục vụ chat ở config, controller, service, repo, model, DTO và catalog helper. Active reference audit loại trừ archive, lịch sử Flyway và SRS planned. Test xác nhận endpoint đã gỡ và test lịch sử Flyway là các reference kiểm chứng còn hợp lệ. File Word hiện có được rà soát theo text XML cho cụm AI Chat, AI Support và tên endpoints/tables; không thấy match với các cụm đã tìm.

## 6. Kết quả build/test

- Backend: `mvnw.cmd clean verify` pass **40/40** trên PostgreSQL 18 tạm. Spring Boot khởi động trong integration test; Flyway validate đủ 18 migration và kiểm đường nâng V6 → V18. Smoke test xác nhận không còn handler AI và route gợi ý trạm vẫn tồn tại.
- Mobile: `tsc --noEmit`, `npm run lint`, auth **7/7**, trips **6/6** và Expo public config đều pass. Expo Router còn Home, Stations, Blog và Profile. Chưa chạy native build hoặc kiểm tra trên thiết bị thật.
- `git diff --check` pass. Audit active sources chỉ còn reference phủ định trong startup test và fixture/lịch sử Flyway.

## 7. Rủi ro, readiness và Git diff

Các bản Mobile đã được cài trước removal vẫn có giao diện/chat client cũ cho tới khi cập nhật bản app. App native build mới cần được tạo theo quy trình phát hành để cập nhật plugin/permission. Dữ liệu AI lịch sử vẫn thuộc phạm vi retention hiện có và chỉ được xử lý bằng quyết định riêng.

`git diff --shortstat` trên 75 file đã được Git theo dõi ghi nhận 23 dòng thêm, 5.774 dòng xóa. Số đó chưa bao gồm thư mục archive và báo cáo mới chưa được stage. Không có diff trong migration.

Bản sao đã được tạo trong thư mục tạm của sandbox trước khi gỡ, nhưng kiểm tra sau đó cho thấy đường dẫn tạm không còn truy cập được. Không coi đây là backup có thể phục hồi. Phiên bản đã commit vẫn nằm trong Git và tài liệu chưa commit đã được chuyển vào archive.

Source runtime dành riêng cho AI đã được gỡ. Workspace sẵn sàng để thiết kế lại theo yêu cầu mới sau khi Developer duyệt. Chưa tạo placeholder, migration phá hủy hoặc implementation AI mới.
