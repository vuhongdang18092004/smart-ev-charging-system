# Audit token và HTTP 429 của ChargeOps AI

## 1. Tóm tắt

Groq và Gemini gửi lại toàn bộ **21 tool** trong mỗi request, kể cả câu hỏi kiến thức chung và các vòng sau khi chạy tool. Một lượt chat thường có 1 request nếu trả lời trực tiếp, hoặc ít nhất 2 request nếu có tool. Source giới hạn 5 vòng gọi provider và 8 tool calls trên một generation. Lượt bị lỗi do người dùng cung cấp đã gửi **2 request**, nhận **200 rồi 429**. Backend đã chạy `search_vehicle_models` giữa hai request. Code cũ chưa thu usage, headers hoặc chi tiết lỗi nên chưa xác định được loại quota của chính lượt đó.

## 2. Vòng đời request

Controller xác thực DRIVER. Service kiểm tra quyền hội thoại, lưu message và tạo Assistant ở trạng thái PENDING. Worker dựng context, nạp tham chiếu hội thoại, gọi client được chọn, đưa delta vào SSE và lưu kết quả cuối. Tool registry kiểm tra tên, quyền, tham số và cancellation. Các thay đổi dữ liệu vẫn đi qua xác nhận riêng.

- Groq gửi `messages` gồm system, lịch sử và user mới nhất, thêm `tools`, `model`, `stream=true`, `max_completion_tokens`. Mỗi vòng tool thêm một Assistant turn với `tool_calls` và một turn `role=tool` cho từng kết quả, ghép bằng `tool_call_id`. Kết quả tool là chuỗi JSON nằm trong JSON ngoài.
- Gemini dùng `systemInstruction`, `contents`, `tools.functionDeclarations` và `generationConfig.maxOutputTokens`. Vòng tiếp theo thêm model parts và function responses, giữ ID và chữ ký cần thiết cho protocol.
- Giới hạn output mặc định 1.024. Payload hiện tại không cấu hình reasoning riêng. Cùng một generation giữ lại toàn bộ các vòng tool đã thực hiện. Một số trường prompt và tool lặp ở mỗi request do mô hình stateless. Xác nhận bằng chữ được xử lý nội bộ có thể phát sinh 0 request.

## 3. Usage thực tế

Audit đọc Groq `usage` hoặc `x_groq.usage`, gồm prompt/completion/total và reasoning/cache khi có. Gemini đọc `usageMetadata`. Khi provider không gửi trường hoặc luồng kết thúc trước usage, báo `UNKNOWN`. Các ước lượng của request bị từ chối được ghi riêng. Số completion của Gemini dùng `candidatesTokenCount`, thoughts được ghi riêng nếu có; total lấy nguyên từ provider.

Một yêu cầu live kiểm tra transport với nội dung tổng hợp `Reply with OK.` và giới hạn output 128 đã trả HTTP 200. Groq báo **16 input, 2 output, 18 total**. Không có số reasoning/cache trong mẫu đã thu. Hai vị trí usage xuất hiện trong SSE; chúng là snapshot và không được cộng hai lần. Mẫu này không phải baseline ChargeOps có 21 tool.

## 4. Phương pháp ước lượng

Tách các đoạn chữ/số và cụm dấu câu, rồi dùng số byte UTF-8 chia 4, làm tròn lên **cho từng đoạn**. Tiếng Việt có nhiều byte hơn ở cùng số ký tự. Đây là heuristic dùng để so sánh nội bộ và tính phần dư của JSON wire, không phải tokenizer Groq/Gemini. Provider có định dạng chat, cache và token hóa riêng. Sai số cho payload ChargeOps chưa được hiệu chỉnh bằng usage live cùng một payload. Phần dư wire gồm JSON framing, escaped JSON và các trường không phân loại; đây không phải số token overhead nội bộ của provider.

## 5. Toàn bộ công cụ

| Tool | Nhóm | Mô tả est. | Schema est. | Tổng gồm tên |
| --- | --- | ---: | ---: | ---: |
| search_stations | Trạm và phân giải địa điểm | 66 | 276 | 346 |
| estimate_charging_time | Tính sạc | 52 | 263 | 321 |
| estimate_charging_cost | Tính sạc | 43 | 232 | 281 |
| estimate_remaining_range | Tính quãng đường | 23 | 179 | 208 |
| check_vehicle_station_compatibility | Tương thích | 17 | 160 | 186 |
| get_vehicle_model_details | Thông số xe và EV | 16 | 141 | 164 |
| get_station_details | Chi tiết và điều hướng | 48 | 63 | 116 |
| prepare_update_user_vehicle | Xe cá nhân | 37 | 53 | 97 |
| prepare_delete_saved_trip | Hành trình | 27 | 61 | 95 |
| prepare_add_user_vehicle | Xe cá nhân | 34 | 44 | 84 |
| get_saved_trips | Hành trình | 17 | 58 | 79 |
| compare_vehicle_models | So sánh xe | 20 | 48 | 74 |
| prepare_remove_favorite | Yêu thích | 19 | 46 | 71 |
| prepare_add_favorite | Yêu thích | 18 | 46 | 69 |
| prepare_delete_user_vehicle | Xe cá nhân | 16 | 36 | 59 |
| get_my_vehicles | Xe cá nhân | 17 | 26 | 47 |
| search_vehicle_models | Danh mục xe | 11 | 26 | 43 |
| get_favorites | Yêu thích | 5 | 26 | 35 |
| open_my_vehicles | Điều hướng | 9 | 20 | 33 |
| open_saved_trips | Điều hướng | 9 | 20 | 33 |
| open_favorites | Điều hướng | 8 | 20 | 32 |
| **Tổng** | | | **1.844** | **2.473** |

Năm tool đầu chiếm **1.342/2.473** token khai báo ước tính. Search trạm có nhiều bộ lọc, kiểu nullable, mảng và enum trạng thái. Các tool EV lặp trường xác định xe và mô tả tham chiếu. Search danh mục và chi tiết mẫu có mục đích khác nhau nhưng có thể cùng xuất hiện trong một generation. Phân giải địa điểm nằm trong search trạm. Station Intent chưa có tool riêng.

## 6. System prompt

`AiContextBuilder` tạo prompt gốc **3.004 ký tự, 3.004 byte, khoảng 879 token**. Worker bổ sung một đoạn chỉ dẫn khi đã có tham chiếu trạm. Prompt gồm nhận diện trợ lý, ngôn ngữ/định dạng, bảo vệ bí mật và dữ liệu nghiệp vụ, xác nhận thao tác, quy tắc search/điều hướng, kiến thức EV và công thức. Quy tắc tránh bịa dữ liệu xuất hiện ở nhiều đoạn. Quy tắc tham chiếu kết quả và một số bộ lọc lặp lại mô tả tool. Prompt gốc dùng chung giữa Gemini và Groq.

## 7. Context hội thoại

Backend mặc định lấy tối đa 19 tin cũ và gửi kèm tin mới trong giới hạn 20. SQL chỉ chọn `COMPLETED` trước sequence của tin hiện tại và chọn phiên bản trả lời phù hợp trong các lần regenerate. Không có lọc riêng tin Assistant rỗng trong SQL; luồng hoàn tất thông thường đã từ chối câu trả lời rỗng nếu không có proposal. Chọn lịch sử theo ngân sách mặc định 18.000, dùng byte UTF-8 + 32 mỗi tin, không bao gồm khai báo tools. Không replay raw tool results cũ, navigation metadata hay toàn bộ JSONB vào prompt. Lịch sử và prompt gốc được dựng một lần trên mỗi generation rồi gửi lại ở các vòng tool.

Với một tin tổng hợp cố định 28 token ước tính, 0/5/10/20 tin cũ tạo chi phí **0/140/280/532**; trường hợp 20 chỉ đưa tối đa 19 tin cũ theo giới hạn mặc định. Runtime log ghi số ước tính từng tin và tổng, không ghi nội dung.

## 8. Kết quả tool

Search mẫu xe tối đa 10 nhãn; xe cá nhân, yêu thích và hành trình trả danh sách nhãn/phân trang thay vì entity. Nhãn hành trình có thời điểm lưu. Chi tiết trạm có giới hạn 15 cổng và 10 hãng; search trạm giới hạn tối đa 10 kết quả. So sánh tối đa 3 xe, giữ null khi catalog thiếu thông số; compatibility trả số lượng và chuẩn cổng, không serialize entity. Action điều hướng do Backend giữ riêng. Các mẫu synthetic dưới đây chỉ dùng để đo kích thước và không đại diện phân bố kết quả production.

## 9. Vòng gọi và baseline

Fixture dùng prompt và đủ 21 schema thật với lịch sử trống. Tool outputs và identifiers là dữ liệu tổng hợp. Mỗi lượt B–F mô phỏng đúng một lần chạy tool. Số vòng thực tế phụ thuộc quyết định của model, bao gồm khả năng có thêm vòng để tra chi tiết sau search.

| Kịch bản | Request | Tool count/vòng | System est. | Tools est. | History est. | Input wire est. theo vòng | Tool result bytes / est. | Actual input/output/total |
| --- | ---: | ---: | ---: | ---: | ---: | --- | --- | --- |
| A — Kiến thức CCS2 | 1 | 21 | 879 | 2.473 | 0 | 3.857 | — | UNKNOWN |
| B — BYD ATTO 3 | 2 | 21 | 879 | 2.473 | 0 | 3.863 → 3.949 | 73 / 26 | UNKNOWN |
| C — Tìm trạm BYD | 2 | 21 | 879 | 2.473 | 0 | 3.864 → 3.965 | 123 / 38 | UNKNOWN |
| D — So sánh xe | 2 | 21 | 879 | 2.473 | 0 | 3.865 → 3.948 | 71 / 23 | UNKNOWN |
| E — Điện năng sạc | 2 | 21 | 879 | 2.473 | 0 | 3.872 → 3.945 | 45 / 15 | UNKNOWN |
| F — Đề xuất yêu thích | 2 | 21 | 879 | 2.473 | 0 | 3.869 → 3.936 | 33 / 10 | UNKNOWN |
| G — Lịch sử 0/5/10/20 | 1 giả định | 21 | 879 | 2.473 | 0/140/280/532 | Mức tăng phần text, chưa gồm framing | — | UNKNOWN |

Trong 11 request mẫu A–F, trung bình ước tính wire **3903** token/request. Cao nhất **3.965** một request và **7.829** một generation C. Trung bình ước tính trên 6 kịch bản mô phỏng **7156** token input/lượt. Đây là trung bình fixture, không gộp vào usage của các generation thành công thật. Ở vòng đầu BYD, 62–64% input ước lượng là khai báo tools, riêng schema 48%, system 23%, history 0%. Kết quả tool ở fixture BYD vòng hai khoảng 0,7%.

Nếu lấy 8.000 TPM và dùng ước lượng wire làm proxy, bỏ qua output, cache và tải dùng chung, A tiêu khoảng 3.857/lượt và B–F khoảng 7.8K/lượt. Phép chia đơn giản cho khoảng **2 request/phút**, hoặc khoảng **2 lượt A/phút** hay **1 lượt B–F/phút**. Đây là mô hình minh họa; không dùng làm hạn mức app vì wire estimate chưa hiệu chỉnh và Groq có thể tính cả ngân sách output.

## 10. Chẩn đoán 429

Theo [tài liệu Groq](https://console.groq.com/docs/rate-limits), `x-ratelimit-*-requests` là **RPD**, `x-ratelimit-*-tokens` là **TPM**, còn `retry-after` tính bằng giây. RPM, TPD và giới hạn input/output riêng có thể khác. Hạn mức còn phụ thuộc tổ chức, project và model. Trong mẫu live tổng hợp, Groq báo giới hạn **1.000 RPD**, còn 999, và **8.000 TPM**, còn 7.856. Chênh 144 đúng bằng 16 input cộng ngân sách output 128 trong lần đo. Mức tiêu thụ thực tế chỉ 18; quan sát này phù hợp với giả thuyết đặt trước ngân sách output, nhưng một mẫu chưa chứng minh chính sách áp dụng cho mọi request.

Vì mỗi lượt có thể phát sinh nhiều request và mỗi vòng gửi lại khai báo, hai lượt chat hoàn toàn có thể gây áp lực TPM. Chưa thể kết luận lượt 429 lịch sử do TPM, RPM, RPD, TPD, giới hạn project hoặc riêng request vì log cũ thiếu dữ liệu. Audit giữ nguyên status và chỉ trích xuất retry-after, headers an toàn, nhóm quota và số limit/used/requested/remaining nếu Groq cung cấp. Không tái hiện bằng cách cố làm cạn quota.

## 11. Khuyến nghị và mức tiết kiệm

| Thứ tự | Phương án | Mức tiết kiệm minh họa | Độ khó / rủi ro |
| --- | --- | --- | --- |
| 1 | Dynamic Tool Selection | Kiến thức chung bỏ 2.473 token khai báo mỗi vòng. Nếu một lượt tra cứu chỉ cần hai tool danh mục/chi tiết, khai báo còn 207 token, giảm 2.266 mỗi vòng trước overhead | Trung bình / cao nếu phân loại sai hoặc mất tool theo ngữ cảnh |
| 2 | Schema compression | Riêng phần schema của hai tool lớn nhất là 539 token; chưa có bản schema tương đương để định lượng mức giảm thực | Trung bình / trung bình |
| 3 | History trimming và context budget | Bỏ 5 tin thuộc fixture giảm 140 token/vòng. Dữ liệu thật thay đổi theo độ dài | Trung bình / cao với hội thoại tiếp nối |
| 4 | Tool result compression | Đo mẫu có nhiều trạm trước khi chọn trường để bỏ. Chi phí ở vòng sau, thấp hơn khai báo trong fixture | Trung bình / trung bình |
| 5 | System prompt | Tổng ngân sách 879 token với prompt gốc. Chỉ định lượng sau khi có phiên bản rút gọn và test an toàn | Trung bình / cao nếu mất quy tắc |
| 6 | Output budget và reasoning | Thử 1.024 → 512 có thể giảm tối đa 512 token đặt trước/request nếu provider áp dụng cách tính đó. Không đồng nghĩa tiết kiệm 512 token billed | Thấp đến trung bình / có thể làm thiếu câu trả lời |
| 7 | Quản lý rate limit và Retry-After | Không giảm token mỗi request. Giảm lỗi do chồng request nếu có lập lịch đúng; cần định danh rõ quota | Trung bình / tăng độ trễ |
| 8 | Model hoặc fallback | Chưa định lượng vì tokenizer, giới hạn và tool quality khác nhau. Fallback còn có thể tăng số request | Trung bình đến cao |

## 12. Files, cấu hình và kiểm thử

Backend thêm `AiTokenAudit` và test, gắn audit vào hai client, thêm cấu hình trong `application.yaml` và `.env.example`. Bật bằng `AI_TOKEN_AUDIT_ENABLED=true` và `AI_LOG_LEVEL=DEBUG`, rồi restart Backend. Mặc định audit tắt. Xem dòng `[AI_TOKEN]` theo `messageId` và đối chiếu `generation_terminal`. Một generation summary là theo lần client chạy nên status lưu DB do worker ghi riêng. Không lưu audit vào DB.

Backend clean verify pass 78 test. Chạy lại 11 test audit/Groq/Gemini với fixture baseline cuối cùng cũng pass.

## 13. Giới hạn

Auto-review từ chối phép thử live gửi system prompt thật và 21 schema nội bộ sang Groq. Baseline ChargeOps dùng phép đo cục bộ và các lượt tool giả. Chỉ request tối giản tổng hợp ở trên dùng Groq thật. Dữ liệu còn thiếu để xác định nguyên nhân 429 cũ là body đã lọc, headers và usage của chính các round liên quan. Thống kê actual mean/max và thông lượng thực tế cho ChargeOps cần mẫu runtime có đủ usage từ nhiều lượt thành công. Không triển khai tối ưu trong audit này.
