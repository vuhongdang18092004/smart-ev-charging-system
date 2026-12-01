# ChargeOps AI Support — Phase 4

## Phạm vi và luồng thực thi

- Tool đọc gồm `get_favorites`, `get_my_vehicles`, `search_vehicle_models` và `get_saved_trips`. Có công cụ mở ba màn hình tương ứng. Kết quả đọc giới hạn theo trang, chỉ lấy dữ liệu của DRIVER hiện tại.
- Tool đề xuất gồm `prepare_add_favorite`, `prepare_remove_favorite`, `prepare_add_user_vehicle`, `prepare_update_user_vehicle`, `prepare_delete_user_vehicle` và `prepare_delete_saved_trip`. Tool chuẩn bị payload có kiểu cố định và bản tóm tắt, rồi Backend ghi đề xuất cùng ASSISTANT terminal.
- “Tôi muốn đến đây” chưa có Station Intent Service trong codebase. Phase 4 chưa thực thi nghiệp vụ này. Chỉ đường tiếp tục là action điều hướng từ Phase 3.

`AiConfirmationService` là tầng thực thi riêng. Tool chỉ tạo đề xuất và không truy cập handler ghi qua registry. Confirm dùng UUID action do Backend tạo và tải lại payload bất biến. Backend kiểm tra JWT DRIVER, chủ tài khoản, hội thoại, expiry và quyền hiện tại trên đối tượng. Đề xuất sửa/xóa xe ghi nhận tên và mẫu hiện tại để phát hiện thay đổi trước khi xác nhận.

## API và trạng thái

| API | Chức năng |
|---|---|
| GET /api/v1/ai/actions/{id} | Trạng thái chính thức của thẻ xác nhận. |
| POST /api/v1/ai/actions/{id}/confirm | Xác nhận đề xuất hiện hành. |
| POST /api/v1/ai/actions/{id}/reject | Từ chối đề xuất. |
| POST /api/v1/ai/actions/{id}/cancel | Hủy đề xuất chưa hoàn thành. |
| GET /api/v1/favorites | Danh sách yêu thích theo trang của DRIVER. |
| PUT và DELETE /api/v1/favorites/{stationId} | Sửa yêu thích trực tiếp từ màn hình nghiệp vụ. |
| GET /api/v1/saved-trips | Hành trình đã lưu theo trang, có tùy chọn keyword. |

Endpoint quyết định nhận `client_request_id` kiểu UUID. Action ID là khóa idempotency nghiệp vụ. Việc gửi lại yêu cầu trả trạng thái đã lưu. Payload chứa target và giá trị thay đổi không được nhận lại từ client.

V18 thêm `ai_pending_actions` với bảy nhóm dữ liệu: owner, hội thoại/tin ASSISTANT, thao tác/payload bất biến, bản tóm tắt, trạng thái, kết quả/lỗi và timestamps. Index unique chỉ cho một action chờ xác nhận mỗi hội thoại. TTL mặc định 300 giây, cấu hình `AI_CONFIRMATION_TTL_SECONDS` trong khoảng 30 đến 1800. Backend kiểm tra thời hạn bằng đồng hồ PostgreSQL dưới khóa hội thoại.

Đối với các thao tác DB nội bộ, khóa hội thoại tuần tự hóa Confirm/Reject/Cancel. Mutation và bản ghi COMPLETED commit trong cùng transaction. Các bước confirm/execute không tồn tại như trạng thái dở dang độc lập. Nếu process dừng giữa transaction, PostgreSQL rollback. Nếu commit xong mà client mất phản hồi, GET hoặc retry đọc kết quả canonical. Cancel sau commit trả trạng thái COMPLETED. Action bị từ chối, hết hạn hoặc đã hủy không thực thi.

## Xác nhận bằng nút, chữ và giọng nói

Mobile hiển thị thẻ xác nhận từ metadata `CONFIRM_MUTATION` chứa UUID action. Thẻ đọc trạng thái thật, giữ ID yêu cầu theo thao tác và đồng bộ cache yêu thích, xe cá nhân, hành trình và thẻ xác nhận sau khi Backend trả kết quả. Xác nhận xóa có nhãn và màu destructive.

Backend chỉ chấp nhận các câu hoàn chỉnh trong danh sách cho phép, ví dụ “Đồng ý”, “Xác nhận”, “Có, thực hiện đi”, “Không” hoặc “Hủy bỏ”. Voice transcript dùng cùng luồng. Action phải đến từ tin ASSISTANT gần nhất trong cùng hội thoại tại thời điểm nhận USER mới. Câu dài nhập nhằng, yêu cầu đổi đối tượng và trích dẫn không xác nhận action. Dùng nút khi câu tự nhiên không khớp. Các đoạn chat cũ và Gemini không có đường xác nhận.

Stop Generation dùng lifecycle cũ. Đề xuất được ghi cùng khi ASSISTANT hoàn tất. Generation đã bị hủy không tạo thẻ mới. Action đang chờ có thể từ chối/hủy riêng. Regenerate của phản hồi từng tạo đề xuất hoặc xác nhận bị từ chối để tránh tạo lại hành động từ lịch sử.

## Tích hợp dữ liệu cá nhân và giới hạn

Yêu thích chuyển sang bảng `favorites` để Mobile và AI dùng chung nguồn dữ liệu. Màn hình Yêu thích cung cấp nút nhập danh sách cũ lưu trên thiết bị theo tài khoản. Hành trình bị xóa mềm, không xóa kế hoạch hoặc điểm dừng theo chuỗi. Tra cứu hỗ trợ điểm đi, điểm đến, ngày lưu và trang. Danh sách xe, favorites, mẫu xe và trips lưu tham chiếu thứ tự bên trong metadata của chính hội thoại. UUID từ model không được dùng làm đầu vào mutation.

Kiểm thử bằng Spring Boot, PostgreSQL tạm và Gemini giả lập. Bản build Android Metro không thay thế kiểm thử trên máy thật. V18 phải được áp dụng lúc triển khai trước khi dùng các endpoint xác nhận. Các migration cũ, thuật toán gợi ý và Web giữ nguyên.

## Tệp chính

- Database. `V18__create_ai_pending_actions.sql`.
- Backend. `AiConfirmationService.java`, `AiConfirmationController.java`, `DriverAiTools.java`, `DriverLibraryService.java`, `DriverLibraryController.java`, `AiGenerationManager.java`, `AiSupportServiceImpl.java`, `AiRepository.java`, `AiMessageMapper.java`, `AiTools.java`, `AiContextBuilder.java`, `StationToolSession.java`, `SecurityConfig.java`, `application.yaml`, `messages.properties`.
- Mobile. `AIConfirmationCard.tsx`, `confirmationCache.ts`, `confirmation.ts`, `ChatMessage.tsx`, `AIActionButton.tsx`, `actions.ts`, `useAIChat.ts`, `useFavorites.ts`, `FavoritesScreen.tsx`, `SavedTripsScreen.tsx`, `saved-trips.tsx`, `app/_layout.tsx`.
- Tests. `AiSupportIntegrationTests.java` và `ai-chat.test.cjs`.
