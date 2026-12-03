# ChargeOps AI Support — Phase 4

## Tóm tắt và điều kiện đầu vào

Phase 4 tối ưu payload của các lượt gọi AI ở Backend. Phase 1 cung cấp tra cứu nội bộ và phân giải tên, Phase 2 cung cấp điều hướng intent và danh sách tool theo request, Phase 3 kiểm tra nguồn bằng chứng và dựng nội dung từ dữ liệu đã xác minh. Giữ nguyên các lớp kiểm tra này và luồng xác nhận thao tác. Kiến thức EV có sẵn và Direct Lookup tiếp tục xử lý cục bộ.

Trước khi sửa code, fixture Phase 3 trên checkout hiện tại đo prompt chung 3.004 ký tự, 3.004 byte UTF-8, 879 token ước tính. Registry có 21 tool. Production Phase 3 đã gửi 0 lượt thoại lịch sử và có early completion. Các số liệu audit đời trước có history và toàn bộ registry trên request không đại diện cho baseline này.

## Prompt theo intent

| Module | Điều kiện đưa vào prompt |
| --- | --- |
| Core | Mọi lượt gọi trong luồng planning. Vai trò, ngôn ngữ, dữ liệu nội bộ, chống bịa, quyền, xác nhận và giới hạn bảo mật |
| EV | Intent kiến thức EV, nếu phối hợp với một intent cần provider |
| Catalog | Thông tin, so sánh hoặc tương thích xe |
| Station | Tìm kiếm, chi tiết hoặc tương thích trạm |
| Estimate | Ước tính chi phí, thời gian hoặc quãng đường |
| Library | Xem hoặc đề xuất thay đổi yêu thích, xe cá nhân, hành trình |
| Proposal | Đề xuất thao tác thay đổi dữ liệu |
| Navigation | Intent điều hướng |

Module lấy từ intent của Execution Plan, gộp theo thứ tự khai báo. Hai adapter dùng cùng văn bản và tự dựng format theo protocol. Module không thay thế validation của backend. Prompt và history chưa từng được sao chép vào audit log.

## Context, evidence và tool results

| Dữ liệu | Ưu tiên | Chọn và giới hạn | Loại khỏi payload |
| --- | --- | --- | --- |
| Tin hiện tại | Bắt buộc | Một lượt, qua bộ lọc credential, tính trong budget tổng | Nội dung xác thực mà bộ lọc nhận diện |
| Tham chiếu đã xác minh | Theo ngữ cảnh | Tối đa hai chỉ dẫn về xe hoặc trạm có sẵn; backend giữ danh sách thứ tự và giá trị tính toán | UUID, payload điều hướng, GPS và metadata lịch sử |
| Lịch sử văn bản | 0 token gửi provider | Backend lưu đầy đủ, đọc qua API lịch sử như trước | Tất cả prose cũ, gồm nội dung lỗi, bị hủy hoặc chưa grounding |
| Cặp tool call/result lượt hiện tại | Bắt buộc đồng bộ | Giữ cặp theo protocol. Chiếu kết quả trước khi serialize | Bản ghi đầy đủ, giá trị ngoài allowlist, nội dung thuyết minh dư thừa |
| Xác nhận đang chờ | Bắt buộc phía backend | Correlation, quyền sở hữu, expiry và idempotency nằm ở luồng xác nhận hiện có | Mã xác nhận, payload mutation và thông tin định danh |

Với 100 tin nhắn đã lưu, lần gọi đầu nhận một tin hiện tại và tối đa hai chỉ dẫn tham chiếu, ngoài prompt và tool declarations. Các lượt kế tiếp chỉ bổ sung cặp call/result của generation hiện tại. Không chạy truy vấn lấy văn bản hội thoại cho provider. Follow-up dùng tham chiếu nội bộ, chẳng hạn trạm theo số thứ tự hoặc xe đã được xác minh. Với tham chiếu thiếu căn cứ, giữ luồng làm rõ của router.

Tool result được chiếu từ snapshot đã qua Grounding Guard. Trạm gửi kết quả, số bản ghi trả về, tổng và cờ phân trang. Xe gửi outcome cần cho lượt sau. Tính toán gửi giá trị kèm đơn vị ở tên trường hoặc trường tiền tệ, loại ước tính và nguồn cần thiết. Danh sách cá nhân gửi số bản ghi và cờ phân trang. Proposal gửi trạng thái xử lý cho provider, backend giữ toàn bộ thông tin hiện trong thẻ xác nhận. Các trường có thể thiếu như chi phí giữ null khi nguồn trả null. Backend giữ dữ liệu đầy đủ để render tên xe, trạm, cổng, giá và action hợp lệ.

## Tool descriptions và schemas

Giữ nguyên tên tool, kiểu trường, required/optional, enum và validation ở các handler. Các trường bắt buộc cho backend và đơn vị được giữ trong schema, tên tham số hoặc module tương ứng. Bảng dùng registry thật và đo token ước tính. Số liệu xác nhận bằng test registry. Không có phép đo lựa chọn tool thật theo từng tool trong bảng.

| Tool | Mô tả trước | Mô tả sau | Schema trước | Schema sau | Semantics giữ lại |
| --- | ---: | ---: | ---: | ---: | --- |
| `check_vehicle_station_compatibility` | 17 | 17 | 160 | 149 | Tương thích và trạng thái ghi nhận |
| `compare_vehicle_models` | 20 | 20 | 48 | 48 | So sánh 2–3 mẫu xe |
| `estimate_charging_cost` | 43 | 27 | 232 | 221 | KWh và chi phí VNĐ, giá giả định |
| `estimate_charging_time` | 52 | 36 | 263 | 252 | Phút ước tính và phân biệt cổng |
| `estimate_remaining_range` | 23 | 16 | 179 | 168 | Quãng đường với SOC hiện tại/dự phòng |
| `get_favorites` | 5 | 5 | 26 | 26 | Danh sách trạm yêu thích |
| `get_my_vehicles` | 17 | 17 | 26 | 26 | Xe cá nhân và số thứ tự |
| `get_saved_trips` | 17 | 17 | 58 | 58 | Hành trình theo đầu/cuối và phân trang |
| `get_station_details` | 48 | 33 | 63 | 63 | Tên, thứ tự hoặc tham chiếu trạm, điều hướng |
| `get_vehicle_model_details` | 16 | 16 | 141 | 130 | Thông số từ catalog, AC/DC |
| `open_favorites` | 8 | 8 | 20 | 20 | Đề nghị mở yêu thích |
| `open_my_vehicles` | 9 | 9 | 20 | 20 | Đề nghị mở xe cá nhân |
| `open_saved_trips` | 9 | 9 | 20 | 20 | Đề nghị mở hành trình |
| `prepare_add_favorite` | 18 | 18 | 46 | 46 | Đề xuất thêm yêu thích |
| `prepare_add_user_vehicle` | 34 | 27 | 44 | 44 | Đề xuất thêm xe, biệt danh tùy chọn |
| `prepare_delete_saved_trip` | 27 | 24 | 61 | 61 | Đề xuất xóa một hành trình |
| `prepare_delete_user_vehicle` | 16 | 16 | 36 | 36 | Đề xuất xóa xe cá nhân |
| `prepare_remove_favorite` | 19 | 19 | 46 | 46 | Đề xuất bỏ yêu thích |
| `prepare_update_user_vehicle` | 37 | 26 | 53 | 53 | Đề xuất đổi biệt danh/mẫu xe |
| `search_stations` | 66 | 42 | 276 | 276 | Kết hợp lọc, địa danh, bán kính và VND/kWh |
| `search_vehicle_models` | 11 | 11 | 26 | 26 | Tra cứu hãng và tên mẫu xe |

## Ngân sách và vòng gọi

| Cấu hình | Mặc định | Ý nghĩa |
| --- | --- | --- |
| `AI_MAX_ESTIMATED_INPUT_TOKENS` | 6000 | Giới hạn token ước tính theo JSON UTF-8 serialize trước mỗi HTTP request |
| `AI_TOOL_OUTPUT_TOKENS` | 768 | Reservation cho round đầu khi chỉ có một tool, bị giới hạn bởi mức tối đa |
| `AI_MAX_OUTPUT_TOKENS` | 1024 | Reservation cho các lượt phức tạp, tiếp nối hoặc không khai báo tool |

Ngân sách input không cắt chuỗi JSON hay cắt cặp call/result. Khi vượt giới hạn, adapter dừng trước khi gửi HTTP. Nếu chưa có phần kết quả đủ điều kiện để dựng phản hồi, generation báo mã `error.ai-input-budget`. Nếu đã có evidence hợp lệ, manager có thể trình bày phần đã xác minh. Cấu hình cũ `AI_CONTEXT_MESSAGES` và `AI_CONTEXT_TOKEN_BUDGET` được gỡ vì chỉ phục vụ builder lịch sử cũ. Model và provider hiện tại vẫn dùng từ cấu hình.

Adapter trả về sớm khi mọi yêu cầu retrieval đã có kết quả đủ để render hoặc có kết quả làm rõ hợp lệ, hoặc proposal đã sẵn sàng cho xác nhận. Mixed intent còn yêu cầu chưa xử lý tiếp tục trong giới hạn hiện có. Kết quả trùng trong cùng generation được dùng lại theo tên và cấu trúc đối số, không dùng dữ liệu từ generation cũ để thay thế dữ liệu hiện hành. Groq không gửi lại prose của assistant trong lượt tool. Gemini giữ function-call parts và thought signatures cần cho protocol. Cả hai từ chối kết thúc do giới hạn output. Việc rút gọn declarations theo từng lượt sau chưa áp dụng vì cần chứng minh dependency và protocol vẫn được giữ với cả hai adapter.

## Benchmark trước và sau

Phương pháp dùng cùng fixture, cùng schema registry của từng phiên bản và cùng heuristic đếm token trên JSON request đầu theo dạng Groq. Cột lượt gọi biểu diễn đường đi fixture ngay lượt đầu, không phải số lượt phát sinh từ provider thật. Với các dòng có một lượt, các dependency có thể cần lượt tiếp theo nếu phản hồi đầu chưa đủ. Actual usage và độ trễ upstream chưa đo.

| Fixture | Mode | Lượt đầu trước → sau | Input ước tính trước → sau | Kiểm tra |
| --- | --- | ---: | ---: | --- |
| A · CCS2 | Local EV | 0 → 0 | 0 → 0 | Giải thích cục bộ |
| B · AC/DC | Local EV | 0 → 0 | 0 → 0 | Giải thích cục bộ |
| C · BYD ATTO 3 | Direct Lookup | 0 → 0 | 0 → 0 | Catalog |
| D · Công suất DC ATTO3 | Direct Lookup | 0 → 0 | 0 → 0 | Trường dữ liệu catalog |
| E · So sánh VF5 và ATTO 3 | Direct Lookup | 0 → 0 | 0 → 0 | So sánh nội bộ |
| F · Tìm theo hãng và địa danh | Tool-assisted | 1 → 1 | 1345 → 620 | Registry giới hạn theo intent |
| G · Tìm theo CCS2 và bán kính | Tool-assisted | 1 → 1 | 1352 → 627 | Hợp đồng bộ lọc giữ nguyên |
| H · Chi phí từ 20% đến 80% | Tool-assisted | 1 → 1 | 1520 → 788 | Ước tính và nguồn giá được phân biệt |
| I · Câu hỏi DC follow-up theo wording fixture | Clarification | 0 → 0 | 0 → 0 | Giữ hành vi baseline; không suy đoán |
| J · Trạm thứ hai, fixture không có kết quả tìm kiếm trước | Tool-assisted | 1 → 1 | 1465 → 726 | Integration test riêng dùng thứ tự đã xác minh |
| K · Thêm yêu thích | Tool-assisted | 1 → 1 | 1609 → 879 | Chỉ tạo proposal |
| L · Tìm trạm và tính chi phí | Tool-assisted | 1 → 1 | 2234 → 1531 | Giữ các yêu cầu của mixed intent |
| M · 50 tin lịch sử, cùng câu hỏi F | Tool-assisted | 1 → 1 | 1345 → 620 | Không gửi văn bản lịch sử |
| N · 100 tin lịch sử, cùng câu hỏi F | Tool-assisted | 1 → 1 | 1345 → 620 | Không gửi văn bản lịch sử |

| Thành phần | Trước | Sau | Loại đo |
| --- | ---: | ---: | --- |
| Prompt chung | 879 | 192–278 | Heuristic local; đối chiếu `PHASE4_BENCHMARK` |
| Tên và mô tả 21 tool | 629 | 530 | Heuristic local trên toàn registry |
| Schema 21 tool | 1844 | 1789 | Giảm 55 token, khoảng 3% |
| Lịch sử văn bản | 0 | 0 | Hành vi production |
| Kết quả tìm trạm | 53 | 35 | Fixture JSON; giữ kết quả và tổng, bỏ bản ghi chi tiết |
| Completion và total generation | Chưa đo | Chưa đo | Cần usage từ provider thật |

Prompt của các lượt đầu đã đo giảm 601–687 token ước tính (68–78%). Các request F/G giảm 725 token ước tính, H giảm 732, J giảm 739 và L giảm 703. Ví dụ request F giảm từ 4.568 xuống 2.111 byte. Kết quả dựa trên regression fixture, chưa chứng minh thay đổi chất lượng lập luận của model thật, độ trễ thực tế hoặc tần suất HTTP 429. Số liệu request bị từ chối cục bộ được log riêng. Khi provider không có usage, audit ghi UNKNOWN thay vì coi là 0. Với lượt cục bộ, usage bằng 0 vì không gọi provider.

## Kiểm thử, phạm vi và theo dõi

Maven clean verify thành công, 95 test pass, 0 failure, 0 error, 0 skip. Trong đó 19 test tích hợp AI chạy trên PostgreSQL 18 tạm.

- `AiContextBuilderTest`, `AiTokenAuditTest`, `AiToolProjectionTest` kiểm tra lắp ráp prompt, bộ đo, privacy và semantics của bản chiếu.
- `GroqClientTest`, `GeminiClientTest` dùng HTTP mock để kiểm tra preflight, token reservation, stream và các lỗi upstream.
- `AiSupportIntegrationTests` xác minh history 0/5/10/20/50/100, quyền sở hữu, grounding, follow-up, SSE và mandatory confirmation trên PostgreSQL tạm.
- Chạy Maven `clean verify` với các integration test được bật bằng `AUTH_INTEGRATION_TEST=true`. Không dùng PostgreSQL đang chạy của ứng dụng hay gọi LLM trong test suite.

Files thay đổi gồm `AiContextBuilder`, `AiGenerationManager`, `AiGroundingGuard`, `AiTools`, `AiToolProjection`, `AiTokenAudit`, `StationAiTools`, `EvKnowledgeTools`, `DriverAiTools`, hai adapter, `AiProperties`, cấu hình YAML, `.env.example`, mã lỗi và tài nguyên message. Phần test được liệt kê ở trên. Không có migration, dependency, cập nhật Web/Mobile hoặc thay đổi thuật toán gợi ý trạm.

Phase 5 cần kiểm tra trên workload có kiểm soát để thu actual input, completion, reasoning, latency và phản hồi 429; sau đó mới đánh giá quota scheduling và retry. Phase 4 dừng ở phạm vi từng request, trước khi bắt đầu các thay đổi về rate limit.
