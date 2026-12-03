# ChargeOps AI Support — Phase 5: Giới hạn tải và benchmark

## Phạm vi và baseline

Phase 1–4 đã có phân giải thực thể nội bộ, định tuyến intent, Grounding Guard, kết xuất cục bộ sau khi đủ dữ liệu, prompt theo intent và kiểm tra kích thước HTTP. Bộ regression Phase 4 báo 95 test pass. Baseline payload dùng [benchmark Phase 4](ai-improvement-phase-4-prompt-context-optimization.md). Phase 5 bổ sung kiểm soát lượt HTTP tại hai adapter và giới hạn generation theo tài xế. Ứng dụng local đang chọn Groq với model `qwen/qwen3.8-27b`. Gemini là lựa chọn cấu hình thủ công, với model trong cấu hình local chưa được xác minh tương thích. Không có live smoke test được phê duyệt. Không dùng dữ liệu nội bộ hoặc quota thật cho benchmark.

## Hạn mức và kiến trúc

| Provider | Cấu hình local khả dụng | Ý nghĩa của header hoặc quota | Trạng thái xác minh |
| --- | --- | --- | --- |
| Groq | RPM, TPM, RPD, TPD, ITPM, OTPM | Header `*-requests` là RPD, `*-tokens` là TPM. Hạn mức tổ chức có thể khác theo model và theo thiết lập project | Semantics từ tài liệu. Hạn mức thật của tài khoản chưa biết |
| Gemini | RPM, TPM, RPD, TPD, ITPM, OTPM | RPM, TPM đầu vào và RPD theo project/model. RPD reset vào nửa đêm Pacific Time. Các chiều bổ sung phụ thuộc model | Semantics từ tài liệu. Hạn mức thật của tài khoản chưa biết |

Nguồn chính thức gồm [Groq Rate Limits](https://console.groq.com/docs/rate-limits), [Groq Projects](https://console.groq.com/docs/projects), [Gemini Rate Limits](https://aistudio.google.com/docs/rate-limits) và [Gemini Troubleshooting](https://aistudio.google.com/docs/troubleshooting).

Các biến `{GROQ,GEMINI}_RATE_LIMIT_{RPM,TPM,RPD,TPD,ITPM,OTPM}` mặc định là 0, tức chưa đặt ngưỡng local cho chiều tương ứng. Hệ số mặc định 0,90 áp vào ngưỡng số lượng đã cấu hình. Mỗi lượt dự trữ một request và input ước tính cùng output tối đa. Với Groq, token gộp được dự trữ theo input cộng output. Với Gemini, bộ đếm gộp local dùng input, phù hợp mặc định TPM đầu vào. TPD/ITPM/OTPM là trần vận hành tùy chọn, cần kiểm tra cách tính của tài khoản trước khi bật. Sử dụng suất hoàn thành khi provider trả usage hợp lệ, kèm reasoning Gemini nếu có. Nếu usage chưa biết hoặc lượt HTTP đã đi nhưng thất bại, giữ dự trữ bảo thủ. Lượt chưa gửi hoàn lại khoản dự trữ cấu hình.

`AiProviderAdmission` kiểm tra tất cả các chiều và cấp permit trong cùng khóa. Đồng thời áp đặt trần số yêu cầu HTTP đang chạy. Giới hạn local dùng các cửa sổ 60 giây và 24 giờ từ lần đặt đầu tiên. Đây là chính sách local, có thể lệch cửa sổ thực của provider và có thể gom tải qua biên cửa sổ. Với Groq, `remaining/reset` có cú pháp hợp lệ có thể siết giới hạn tạm thời. Trừ dự trữ đang chạy của các lượt khác và chỉ giữ mức thấp hơn trong khi snapshot đang hiệu lực. Header thiếu hoặc sai không cấp thêm quota. Con số 8.000 TPM từng quan sát không được cài làm mặc định.

Worker queue hiện có tiếp tục giới hạn generation. Queue admission riêng giữ thứ tự FIFO của các lượt HTTP đã tới cổng provider. Một tài xế được tối đa một generation chờ hoặc chạy theo mặc định. Chờ diễn ra trên worker hữu hạn và ngoài transaction. Các sự kiện SSE vẫn dùng lifecycle hiện có, email/token/payload và các khóa xác nhận không được ghi log. Local lookup hoặc glossary chưa cần provider vẫn chạy khi circuit provider mở, nếu generation đã được nhận vào worker.

## Giới hạn mặc định

| Mục | Giá trị |
| --- | --- |
| HTTP đồng thời tới provider | 2 |
| Generation chờ/chạy mỗi DRIVER | 1 |
| Worker và queue generation | 4 worker, 16 chỗ mặc định |
| Queue của cổng provider | 8 chỗ, tối đa 6 giây mỗi lần admission |
| Deadline generation | 60 giây kể từ lúc generation được tạo, gồm thời gian chờ và backoff. Watchdog kiểm tra stream đang chạy mỗi 2 giây |
| Retry | Tối đa 2 attempt mỗi round, gồm lần đầu |
| Backoff | Exponential với jitter, cơ sở 500 ms, tối đa 3 giây |
| Circuit breaker | 4 lỗi khả dụng liên tiếp; mở 15 giây; một probe sau khi hết thời gian |

Queue có thể báo đầy sớm nếu trần tài xế hoặc queue generation đã tới giới hạn. Giá trị queue của cổng provider cũng áp cho các lượt Function Calling tiếp nối. Thay đổi ngưỡng trong `backend/.env` rồi khởi động lại. Giữ nguyên `AI_PROVIDER` và lựa chọn model thủ công. Bật DEBUG hoặc token audit khi cần điều tra.

## Lỗi, retry và cancellation

| Lỗi | Retry | Điều kiện và xử lý cuối |
| --- | --- | --- |
| HTTP 429 tạm thời hoặc chưa rõ chiều quota | Có giới hạn | Tôn trọng `Retry-After`, cửa sổ Groq khi hết hoặc `RetryInfo` của Gemini. Chỉ retry nếu còn deadline và có admission. Trên 3 giây thì trả lỗi thay vì rút ngắn delay của upstream |
| Quota dài hạn hoặc billing có tín hiệu rõ | Không | `error.ai-quota-exhausted`, driver vẫn có thể dùng các tính năng khác |
| HTTP 500, 502, 503, 504 trước SSE | Có giới hạn | Backoff có jitter, đủ deadline, qua cổng mới. Có thể mở circuit |
| Timeout hoặc lỗi kết nối | Có chọn lọc | Chỉ lỗi thiết lập kết nối được retry tự động; lỗi sau khi bắt đầu nhận stream kết thúc an toàn |
| Lỗi key, mô hình, schema, payload vượt giới hạn | Không | Phân loại mã nghiệp vụ hiện có; payload quá lớn cần thu hẹp |
| Queue đầy hoặc hết thời gian | Không | `error.ai-busy` hoặc `error.ai-queue-timeout` |
| Cancel hoặc deadline | Không | Đóng stream khi có, ngắt worker và dọn hàng đợi, giữ trạng thái terminal theo luồng hiện có |

Retry nằm bên trong mỗi lượt HTTP, dùng lại cùng dữ liệu wire và chưa thực thi tool khi lượt HTTP còn đang retry. Lượt thứ hai retry không chạy lại tool của lượt thứ nhất. Nếu đã có đủ evidence, early completion từ Phase 4 kết thúc trước lượt thứ hai. Nếu một lượt tiếp nối hết retry nhưng đã có evidence cho một phần yêu cầu, Backend chỉ trình bày những phần đã xác minh và chỉ rõ phần chưa hoàn tất. Luồng proposal, xác nhận riêng, ownership, expiry và idempotency dùng cơ chế hiện có.

## Observability

Các log `[AI_ADMISSION]` có thời gian chờ, số request đang chạy, số chờ, số attempt, lý do từ chối, quota reserve theo input/output và trạng thái circuit. `[AI_TOKEN]` vẫn ghi số lượt, kích thước wire và usage nếu provider cung cấp. Usage thiếu được ghi UNKNOWN. Khi cấu hình hạn mức chưa biết, các giá trị local và snapshot header không đại diện toàn bộ số quota còn lại của tài khoản. Chưa triển khai exporter metric hay dashboard tập trung.

## Benchmark và giới hạn suy luận

Fixture đối chứng mô phỏng từng lượt HTTP dài 30 ms, không đặt quota thật. Mỗi nhóm 1, 2, 5, 10, 20 driver có một burst, mỗi driver tạo một yêu cầu riêng. Chi phí input luân phiên 240, 620, 788, 879 và 1.531 token fixture. Cổng được cấu hình 2 concurrent/8 chờ, timeout fixture 350 ms. Nhóm control bỏ qua admission để cô lập hiệu ứng của cổng. Đây là benchmark tầng HTTP, không đại diện throughput toàn ứng dụng và không dùng làm kết quả live. p50/p95 chỉ tính trên lượt thành công. p99 không có đủ mẫu.

| Driver đồng thời | Thành công control → admission | p50 ms control → admission | p95 ms control → admission | p95 chờ admission (ms) | Lượt HTTP control → admission | Peak control → admission |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 1/1 → 1/1 | 38 → 45 | 38 → 45 | 0 | 1 → 1 | 1 → 1 |
| 2 | 2/2 → 2/2 | 30 → 30 | 30 → 45 | 0 | 2 → 2 | 2 → 2 |
| 5 | 5/5 → 5/5 | 44 → 75 | 45 → 106 | 75 | 5 → 5 | 5 → 2 |
| 10 | 10/10 → 10/10 | 44 → 107 | 44 → 170 | 139 | 10 → 10 | 10 → 2 |
| 20 | 20/20 → 10/20 | 43 → 106 | 43 → 169 | 137 | 20 → 10 | 20 → 2 |

Ở burst 20, nửa số request hoàn tất và nửa bị từ chối cục bộ vì 2 chỗ chạy cùng 8 chỗ chờ đã được dùng. Peak provider giảm từ 20 xuống 2. Đây là trade-off bảo vệ provider trong fixture, chưa phải con số chịu tải của hệ thống khi chạy cùng worker, PostgreSQL và mạng thực.


Phase 5 không cố giảm token hoặc số round của happy path so với Phase 4. So với baseline Phase 3, ví dụ tìm trạm giảm 1.345 → 620 token input, mixed giảm 2.234 → 1.531 token input, và direct lookup là 0 provider request cả hai phiên bản. Một lỗi 503 giả lập ở round hai dùng 3 lượt HTTP thay cho 2 lượt trước khi fail, nhưng tool round một chạy đúng một lần. Không có số liệu HTTP 429/503 ngoài môi trường kiểm thử.

### Free Tier

Giới hạn theo phút là giá trị nhỏ nhất của `floor(effective RPM / số HTTP trung bình mỗi generation)` và `floor(effective TPM / quota tokens trung bình mỗi generation)`. Tương tự cho giới hạn/ngày. Ví dụ giả định 30 RPM, 8.000 TPM và hệ số 0,90 thì ngưỡng local là 27 RPM/7.200 TPM. Nếu 100% yêu cầu giống fixture tìm trạm và mỗi yêu cầu một lượt, reserve đầu vào 620 cộng tối đa 768, trần token lý thuyết là 5 generation/phút. Với 70% cục bộ, 20% tìm trạm và 10% mixed một lượt (1.531 + 1.024), ngưỡng lý thuyết khoảng 13 generation/phút, giới hạn bởi token. Nếu mixed cần thêm lượt, trần giảm. Không có hạn mức account đã kiểm chứng hoặc usage live để đưa ra capacity thật.

## Kiểm thử và triển khai

Backend `mvnw.cmd clean verify` thành công với **103 test pass**, gồm **19 test tích hợp AI** trên PostgreSQL 18 tạm. Flyway kiểm tra 18 migration hiện có. Mobile `npx.cmd tsc --noEmit` thành công và `npm.cmd run test:ai` pass **9/9**. Không có live provider smoke test.

| Tình huống | Kiểm chứng trong suite |
| --- | --- |
| 429 thoáng qua, Retry-After và cạn quota | Header hợp lệ/sai, ngày hết hạn, retry có giới hạn và mã lỗi |
| 503 round hai | Một tool execution, ba request HTTP mock |
| 503 kéo dài | Circuit mở rồi nhận probe |
| Queue và cancellation | Đặt quota trước khi gửi, chặn oversubscription, hủy lượt đang đợi; hủy generation đang chờ/đang chạy trong integration |
| Usage thiếu | Giữ ước tính cho chiều không có actual usage |
| Timeout, stream đứt | Các test adapter và watchdog xác nhận trạng thái terminal |
| Scope và proposal | Các test integration về ownership, grounding, xác nhận riêng và replay |

### Chạy lại phép đo

- Dùng PostgreSQL kiểm thử riêng, bật `AUTH_INTEGRATION_TEST=true` và Flyway cho database đó, sau đó chạy `mvnw.cmd clean verify` từ Backend. Nếu môi trường JVM cấm Mockito tự attach, truyền Mockito agent của phiên bản trong dependency Maven qua `-DargLine=-javaagent:...`.
- Chỉ chạy benchmark cục bộ bằng `mvnw.cmd -Dtest=AiProviderAdmissionTest test`. Các dòng `PHASE5_CAPACITY` lần lượt ghi nhóm đối chứng/admission, số driver, số thành công, p50, p95, p95 chờ, số request và peak concurrency. Đồng hồ nền và lịch CPU có thể thay đổi latency qua các lần chạy.
- Từ Mobile, chạy `npx.cmd tsc --noEmit` và `npm.cmd run test:ai`.
- Để thu dữ liệu live sau khi được duyệt, xác nhận giới hạn trong dashboard. Dùng câu hỏi tổng quát hoặc dữ liệu tổng hợp, lưu trạng thái, kích thước và usage đã được ẩn danh. Cân nhắc chỉ một vài request trước khi xem tình trạng quota.

Các file chính gồm `AiAdmissionProperties`, `AiConfig`, `AiProviderAdmission`, `AiProviderLimits`, `CancellationToken`, `AiGenerationManager`, hai adapter, cấu hình, test admission/adapter/integration và bảng thông báo lỗi Mobile. Không có migration mới, dependency mới hoặc thay đổi cấu trúc API/SSE. 

Quá trình restart xóa bộ đếm quota và trạng thái breaker trong tiến trình; Flyway và cơ chế recovery của message vẫn như trước. Nhiều instance có thể chọn cùng provider nhưng mỗi instance chỉ quản lý phần tải của chính nó. Khi chạy nhiều instance, cần chia ngân sách hoặc bổ sung limiter phân tán ngoài phạm vi Phase 5. Chưa có xác minh live, test tải full-stack theo mọi nhóm A–J hoặc số đo throughput/latency sản xuất.
