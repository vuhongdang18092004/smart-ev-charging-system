# ChargeOps AI Support — Mobile Phase 2

## Kiến trúc

Tab **AI Support** dùng icon sparkles và giữ các tab Trang chủ, Trạm sạc, Blog và Hồ sơ. Route Expo Router mỏng, hiển thị màn hình riêng. Chat có prompt mẫu, input nhiều dòng và danh sách đảo chiều có phân trang. Bản hiển thị Markdown dùng các thành phần Text của React Native. Link và HTML trong câu trả lời chỉ xuất hiện dưới dạng chữ.

| Tầng | Tệp |
|---|---|
| Điều hướng | `mobile/app/(tabs)/_layout.tsx`, `ai-chat.tsx` |
| Màn hình và thành phần | `screens/AIChatScreen.tsx`, `components/ChatMessage.tsx`, `components/ConversationHistory.tsx` |
| Trạng thái và lifecycle | `hooks/useAIChat.ts`, `useAIStream.ts`, `useChatAudio.ts`, `useOpenAiSupport.ts`, `store/aiEntry.ts` |
| Hợp đồng và truyền tải | `schemas/chat.ts`, `services/aiChatService.ts`, `services/aiStreamService.ts`, `utils/streamProtocol.ts`, `utils/submission.ts`, `utils/actions.ts`, `utils/messageText.ts`, `constants.ts` |
| Tệp dùng chung | `mobile/src/lib/api/axiosClient.ts`, `mobile/app.json`, `mobile/package.json`, `mobile/package-lock.json` |
| Kiểm thử và tài liệu | `mobile/scripts/ai-chat.test.cjs`, `docs/ai-support-phase-2.md`, `docs/srs.md` |

Các tệp feature nằm trong `mobile/src/features/ai-chat`. Toàn bộ server state dùng QueryClient phân vùng theo phiên. Trạng thái đang xem và bản nháp giữ trong tab khi chuyển màn hình. AsyncStorage chỉ lưu ID hội thoại theo từng DRIVER; lịch sử và trạng thái hoạt động được lấy lại từ Backend. Draft không được ghi xuống đĩa. Zustand chỉ giữ điểm mở theo ngữ cảnh trong bộ nhớ; `useOpenAiSupport` chuẩn bị prompt và điều hướng, không gửi prompt hay đưa ID nguồn lên URL.

## API và SSE

Dùng đủ 11 endpoint dưới `/api/v1/ai` theo [hợp đồng Backend](ai-support-phase-1.md). Chat tạo hội thoại khi gửi lần đầu, hiển thị USER lạc quan, dùng ID request ổn định khi thử lại cùng nội dung, rồi khớp với USER/ASSISTANT chuẩn của Backend. Lịch sử hỗ trợ tạo mới, mở, đổi tên, xóa có xác nhận và tải thêm. Regenerate gọi endpoint riêng và giữ phản hồi cũ.

REST dùng Axios với cơ chế JWT hiện có. SSE dùng `expo/fetch` và cùng token manager. Khi HTTP 401, transport làm mới tối đa một lần trước khi thử lại. SSE xử lý UTF-8 theo stream, xác minh ID, loại sequence trùng hoặc event đến muộn. `started` thay snapshot, `delta` nối thêm và event cuối đồng bộ Query cache với Backend. Khi mất kết nối, Mobile đối chiếu trạng thái chính thức rồi thử kết nối lại có giới hạn. Chuyển tab hoặc background đóng stream phía client; khi quay lại, Backend cung cấp snapshot mới. Cancel gọi API thật và giữ bản nội dung mà Backend xác nhận. Body AI bị loại khỏi log HTTP.

## Voice, TTS và chạy trên thiết bị

- `expo-speech-recognition` SDK 58 cung cấp STT vi-VN. Config plugin khai báo quyền microphone và nhận dạng giọng nói. Mỗi lần nghe chỉ gửi transcript cuối một lần sau event kết thúc. Hủy hoặc lỗi bỏ transcript. Bản nháp chữ được giữ bằng cách yêu cầu ô nhập trống trước khi mở mic.
- `expo-speech` phát giọng Việt từ engine thiết bị, ưu tiên `speech_text` từ Backend. Tin VOICE vừa gửi có thể tự đọc khi hoàn tất và màn hình đang mở. Tin TEXT đọc khi tài xế bấm nút. Rời màn hình hoặc logout dừng mic và TTS.
- `expo-clipboard` sao chép, `expo-crypto` tạo UUID, `expo-dev-client` dùng cho development build. SSE và Markdown không cần thư viện bổ sung.

Bật JWT, áp dụng V17 ở môi trường định thử, đặt `GEMINI_API_KEY` và `GEMINI_MODEL` riêng trên Backend. Cấu hình URL LAN trong `mobile/.env` với hậu tố `/api`.

```powershell
npm.cmd ci
npx.cmd expo start --go --lan
```

Lệnh trên dành cho thử chat chữ với Expo Go SDK 58. STT cần một Android development build. Cài Android Studio, Android SDK, Java và kết nối điện thoại USB hoặc emulator trước khi chạy:

```powershell
npx.cmd expo run:android
npx.cmd expo start --dev-client --lan
```

Chạy lại native build nếu đổi config plugin hoặc dependency native. Chất lượng STT và khả năng đọc phụ thuộc engine, quyền và gói tiếng Việt của thiết bị. Kiểm tra text chat, chuyển tab, background/resume, hủy, lịch sử, clipboard, microphone và giọng đọc trên thiết bị trước khi phát hành. Debug bằng tài khoản DRIVER thử nghiệm.

## Navigation Actions

Handler xác minh enum và payload rồi ánh xạ bốn action đã có màn hình đích: chi tiết trạm, bản đồ, yêu thích và xe cá nhân. Tài xế phải bấm action để mở. Station Search, Navigation và Saved Trips có kiểu dữ liệu chuẩn bị sẵn; luồng nghiệp vụ tương ứng chưa được nối từ AI. Phase 1 trả action rỗng, tests dùng fixtures. Phase 3 có thể gắn tool vào API hiện có và bổ sung filter cho màn hình trạm.

## Kiểm thử

Chạy typecheck, Expo lint, `npm run test:ai`, `npm run test:auth`, `npm run test:trips` và `npx expo export --platform android`. Suite AI mô phỏng REST/SSE theo contract và kiểm tra sequence, resume snapshot, UTF-8, refresh, retry ID, action whitelist và định dạng lời đọc. Android export kiểm tra Metro bundle; APK và khả năng STT/TTS cần xác minh trên thiết bị. Bộ test Mobile không gọi Gemini.
