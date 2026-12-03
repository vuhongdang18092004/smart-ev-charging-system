# ChargeOps AI Hybrid — Giai đoạn 1–3

## Giai đoạn 1 — Sửa theo runtime trace

- `AI_HYBRID_TRACE_FIXES`: phân biệt lỗi resolve địa danh/bộ lọc khỏi truy vấn trả 0, bổ sung thông báo khi thiếu GPS. Chấp nhận cách diễn đạt “trong 5km”, “gần đây”, “xe tôi” trong các kiểm tra có liên quan. Sửa typo Phenikaa theo alias hẹp ở tham số location_name, không áp fuzzy match chung cho catalog/owner.
- Với ngữ cảnh đã có sẵn, hỗ trợ hai follow-up trong trace. Truy vấn VinFast → BYD vẫn qua search tool và các kiểm tra địa danh/bộ lọc. Câu sạc DC dùng tham chiếu catalog đã xác minh. Hai cách hỏi danh sách xe cùng đi vào direct read.
- `AI_HYBRID_HISTORY`: đọc tối đa 8 message completed trước tin hiện tại bằng query đã có. Chọn theo giới hạn 1.600 token ước tính, bỏ lượt có dấu hiệu credential/định danh/tọa độ/thư viện riêng, gửi theo thứ tự thời gian. Không đưa tool call/result cũ vào context. Metadata được dùng nội bộ, lịch sử không trở thành evidence.
- Flags mặc định OFF. Preflight input nguyên mặc định 6.000 token ước tính. Có thể cấu hình thử 8.000 trên môi trường kiểm thử riêng sau khi đối chiếu provider và quota. Bộ lọc history là heuristic, cần kiểm tra chính sách dữ liệu trước khi bật.

## Giai đoạn 2 — Điều phối Hybrid thí điểm

- `AI_HYBRID_ROUTING`: tool-assisted dùng AUTO và nhóm tools rộng hơn cho station/catalog. Nếu câu chưa rõ và không có dấu hiệu mutation, có thể cho provider chọn từ READ_ONLY registry. Chỉ thêm kết quả từ lookup do Guard cấp trong đúng scope; nếu không có evidence thì trả yêu cầu làm rõ. Known mixed/business plans còn giữ các operation bắt buộc riêng để tool phụ không bị coi là hoàn thành mọi ý. Router vẫn có legacy mode và các fast path rõ ràng; chưa thay thế toàn bộ planner.
- `AI_HYBRID_GENERAL_EV`: riêng nhánh glossary khớp mẫu kiến thức EV tổng quát có thể gọi model không kèm tool. Nội dung được buffer, qua bộ lọc định dạng/claim cơ bản rồi mới phát; có lỗi hoặc nội dung bị chặn thì dùng glossary. Bộ lọc nội dung là heuristic, chưa chứng minh chính xác về ngữ nghĩa. Giữ cờ OFF ngoài kiểm thử khi chưa review.
- `AI_HYBRID_PARAPHRASE` mặc định OFF. Khi bật và có một kết quả catalog công khai fully verified từ nhánh tool-assisted, adapter có thể gọi thêm một lượt không tool. Java chỉ chấp nhận thêm một lời dẫn trong danh sách cố định và yêu cầu nguyên văn phần dữ liệu đã xác minh. Nếu provider sửa số, đơn vị, tên, phạm vi, thêm claim hoặc gặp lỗi upstream thì giữ nguyên câu trả lời Java. Đây là tùy chọn trình bày có kiểm soát; paraphrase tự do còn ngoài phạm vi đã kiểm chứng.
- Không mở tool ghi cho unknown. Không thay đổi API, adapter, persistence, SSE, confirmation hoặc schema. Java vẫn render nội dung nghiệp vụ từ evidence đã xác minh.
- Không có bằng chứng race SSE từ GĐ0.5, vì vậy giữ nguyên luồng.

## Giai đoạn 3 — Kiểm thử và giới hạn

Maven clean verify: **110 test pass**, gồm **23 test tích hợp AI**, 0 failure/error/skip.

Fixture 5 câu single-turn của lần bật trace fixes: router → SSE completed p95 = 523.2 ms (n=5; provider/VietMap mock).

- Có test unit cho cap/cắt lịch sử, bỏ lượt có dấu hiệu credential hoặc tọa độ, phép chọn readonly tools, wording và verified references. Harness HTTP/SSE chạy với flags bật và tắt trên PostgreSQL tạm, AI provider và VietMap mock. Test EV thí điểm chặn ví dụ chứa claim công suất mẫu xe và rơi về glossary.
- Với ca mixed “gần đây”, quyền GPS và tọa độ fresh vẫn phải đến qua API request. Backend không tự tạo vị trí. Fixture gốc của GĐ0.5 không cấp GPS; không thể dùng fixture đó để khẳng định cả thao tác tìm theo GPS lẫn tương thích đã hoàn tất.
- Những ngưỡng cho tỷ lệ thành công từ ngôn ngữ tự nhiên, tỷ lệ clarification, token thực tế và p95 live chưa được xác nhận. Kết quả mocked chỉ đo Backend với tool args định trước.
- Quay lại baseline bằng cách để cả năm cờ OFF và restart. Source thay đổi trong AiContextBuilder, AiIntentRouter, AiGroundingGuard, AiBusinessReply, AiGenerationManager, cấu hình, messages và tests.
