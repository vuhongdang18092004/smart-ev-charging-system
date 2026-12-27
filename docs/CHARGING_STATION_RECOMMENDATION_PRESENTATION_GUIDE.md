# Hướng dẫn thuyết trình: Gợi ý trạm sạc

Cấu trúc đề xuất gồm 10 slide. Các con số bên dưới là dữ kiện từ implementation hoặc đã được đánh dấu rõ là minh họa; dẫn tài liệu chuyên sâu và tham chiếu source trong ghi chú thuyết trình.

## Slide 1 — Bài toán và mục tiêu

- **Nội dung slide:** Tìm trạm tương thích, khả thi theo SOC và xếp hạng theo khoảng cách, thời gian, chi phí.
- **Hình ảnh:** Điểm xuất phát → ứng viên → điểm đến.
- **Lời trình bày:** “Backend quyết định tính khả thi và xếp hạng; mobile thu thập đầu vào và trình bày kết quả.”
- **Câu hỏi có thể gặp:** Recommendation tối ưu điều gì? Trả lời: tổng có trọng số của khoảng cách/thời gian/chi phí đã chuẩn hóa, trên các ứng viên khả thi.

## Slide 2 — Đầu vào bài toán

- **Nội dung slide:** Phương tiện, điểm xuất phát, điểm đến tùy chọn, SOC bắt đầu/mục tiêu/dự trữ, bán kính, weights/topK.
- **Hình ảnh:** Minh họa biểu mẫu `TripSetupForm`.
- **Số liệu:** SOC trên UI là phần trăm; SOC API là phân số; lựa chọn bán kính 5/10/15/20 km.
- **Lời trình bày:** Thông số phương tiện và tương thích đầu nối được backend tải từ catalog.
- **Câu hỏi:** `qMax/qRes` có phải field người dùng nhập? Không; các tên đó không có trong request DTO đang hoạt động.

## Slide 3 — Kiến trúc đầu cuối

- **Nội dung slide:** Mobile → controller → workflow/service → PostgreSQL + VietMap → response.
- **Hình ảnh:** Dùng sơ đồ Mermaid trong tài liệu chuyên sâu.
- **Lời trình bày:** Giải thích trách nhiệm từng thành phần và dữ liệu route/matrix do nhà cung cấp trả về.
- **Câu hỏi:** Thuật toán chạy trên mobile? Không, tính toán cốt lõi chạy trong Spring Boot.

## Slide 4 — Tìm kiếm và lọc trạm

- **Nội dung slide:** Bounding box SQL, tương thích connector với xe, trạng thái trạm/operator/quyền truy cập, sau đó lọc theo bán kính/hình học tuyến.
- **Hình ảnh:** Hành lang tuyến với marker ứng viên.
- **Lời trình bày:** Connector occupied vẫn được xét; hệ thống không dự báo trạng thái lúc xe đến.
- **Câu hỏi:** Bán kính có chính là `corridorWidthKm`? Không, hệ thống dùng bán kính tìm kiếm từ request/cấu hình.

## Slide 5 — Phạm vi pin và tính khả thi

- **Nội dung slide:** `c = base*(1+safety)`, `R0=max(0,(SOCstart-reserve)*B/c)`, `R1=(target-reserve)*B/c`.
- **Hình ảnh:** Thanh pin và hai đoạn phạm vi.
- **Lời trình bày:** Mức tiêu thụ cơ sở lấy từ catalog xe hoặc dự phòng battery/NEDC; hệ số an toàn mặc định 10%.
- **Câu hỏi:** Có mô hình hóa giao thông/độ dốc? Không.

## Slide 6 — Một điểm dừng hay nhiều điểm dừng

- **Nội dung slide:** Đi thẳng nếu D≤R0; một điểm dừng nếu D≤R0+R1; còn lại là nhiều điểm dừng/lập kế hoạch thủ công.
- **Hình ảnh:** Sơ đồ rẽ nhánh ba trường hợp.
- **Lời trình bày:** Multi-stop trả ứng viên hành lang và marker dự trữ, không trả chuỗi trạm tối ưu.
- **Câu hỏi:** `MULTI_STOP_REQUIRED` đảm bảo điều gì? Phân loại và cung cấp ứng viên, không phải kế hoạch khả thi hoàn chỉnh.

## Slide 7 — Tích hợp VietMap

- **Nội dung slide:** Routing API cung cấp hình học/khoảng cách/thời gian tuyến; Matrix cung cấp các chặng đường bộ đến ứng viên.
- **Hình ảnh:** Tuyến với mũi tên inbound/outbound.
- **Lời trình bày:** ChargeOps tính SOC và điểm xếp hạng; VietMap không xếp hạng trạm.
- **Câu hỏi:** Có retry/cache? Client không có retry; route-leg cache có cho luồng preview sau đó, chưa thấy cache matrix.

## Slide 8 — Sạc và xếp hạng

- **Nội dung slide:** kW hiệu dụng=min(công suất tối đa xe, công suất connector); phút sạc=năng lượng/kW×60; tối thiểu hóa điểm có trọng số đã chuẩn hóa.
- **Hình ảnh:** Thẻ công thức và các thanh tiêu chí.
- **Lời trình bày:** Ước lượng giả định công suất không đổi; thiếu metric đang được weights bật thì phương án bị loại.
- **Câu hỏi:** Vì sao score có thể thay đổi? Min-max normalization tính trên tập ứng viên được đánh giá.

## Slide 9 — Response và trải nghiệm mobile

- **Nội dung slide:** Mode, tóm tắt chuyến đi, polyline, danh sách trạm, connector/công suất/SOC/thời gian/chi phí/rank, metadata.
- **Hình ảnh:** Bản đồ + bottom sheet + timeline hành trình.
- **Lời trình bày:** Mobile kiểm tra schema response rồi hiển thị; preview tiếp theo là API call riêng.
- **Câu hỏi:** Các giá trị hiển thị đều do backend trả? Phần lớn chỉ số trạm do backend trả; nhãn/định dạng thuộc mobile.

## Slide 10 — Bằng chứng, hạn chế và hướng tiếp theo

- **Nội dung slide:** Có test nhưng chưa chạy trong lần rà soát; chưa đảm bảo dữ liệu trực tiếp; multi-stop thủ công; mô hình công suất/thời gian và occupancy còn đơn giản.
- **Hình ảnh:** Bố cục ba cột “Đã triển khai / đơn giản hóa / chưa xác minh”.
- **Lời trình bày:** Phân biệt khả thi thuật toán với khả dụng thực tế và mức sẵn sàng production.
- **Câu hỏi:** Tiếp theo nên kiểm thử gì? Workflow multi-stop, lỗi nhà cung cấp, giả định availability trực tiếp và metric kịch bản có thể tái lập.

## Phần mở rộng — 9 slide giải thích luồng xử lý

### Slide 11 — Quy trình từ đầu vào đến kết quả

- **Nội dung:** Mobile kiểm tra dữ liệu → Backend tải xe → tính tầm chạy → lọc trạm → trả kết quả.
- **Sơ đồ:** Dùng sơ đồ mục 17.1 của tài liệu chuyên sâu.
- **Công thức:** Giới thiệu R0 và R1, chi tiết ở slide 12.
- **Lời thuyết trình:** “Sau khi kiểm tra quyền sở hữu xe, hệ thống lấy thông số và chọn nhánh theo điểm đến, SOC và quãng đường.”
- **Câu hỏi:** Mobile có quyết định trạm tốt nhất không? Backend thực hiện xếp hạng.

### Slide 12 — Chuẩn bị dữ liệu và tính tầm chạy

- **Nội dung:** Pin và mức tiêu thụ lấy từ catalog; SOC từ người dùng; hệ số an toàn từ cấu hình.
- **Sơ đồ:** Thanh SOC từ mức ban đầu đến mức dự trữ.
- **Công thức:** `c=base*(1+safety)`, `R0=max(0,(s-r)*B/c)`, `R1=(t-r)*B/c`.
- **Lời thuyết trình:** “Tầm chạy được tính đến ngưỡng dự trữ. Mức tiêu thụ có thể được suy ra từ dung lượng pin và tầm NEDC.”
- **Câu hỏi:** Vì sao không dùng toàn bộ pin? Hệ thống giữ mức dự trữ đã cấu hình hoặc người dùng chọn.

### Slide 13 — Hai loại khoảng cách

- **Nội dung:** Haversine và phép chiếu dùng lọc sơ bộ. VietMap cung cấp khoảng cách đường bộ.
- **Sơ đồ:** Vẽ tuyến polyline, đoạn vuông góc từ trạm tới tuyến và đường lái xe vòng tới trạm.
- **Công thức:** Khoảng cách tới tuyến lấy nhỏ nhất trên các đoạn sau phép chiếu.
- **Lời thuyết trình:** “Khoảng cách đến tuyến không thể hiện đường xe phải lái. Matrix kiểm tra chặng đường bộ khi nhánh yêu cầu.”
- **Câu hỏi:** Nhánh đi thẳng có Matrix không? Không, danh sách tùy chọn dùng xấp xỉ địa lý.

### Slide 14 — Lọc trạm ứng viên

- **Nội dung:** Lọc SQL theo hộp bao, trạng thái, loại đầu nối và quyền truy cập. Tiếp tục lọc theo bán kính và tầm chạy.
- **Sơ đồ:** Các tầng lọc từ trạm trong vùng đến ứng viên được đánh giá.
- **Công thức:** So sánh khoảng cách với R0, R1 và sai số cấu hình.
- **Lời thuyết trình:** “Trạm có cổng occupied vẫn có thể được xét. Trạng thái lúc đến chưa được dự báo.”
- **Câu hỏi:** Có giới hạn Matrix không? Mặc định tối đa 30 ứng viên, mỗi nhóm 9.

### Slide 15 — Điểm phân nhánh

- **Nội dung:** Không có điểm đến thì tìm gần. Có điểm đến thì phân loại theo D, R0, R1.
- **Sơ đồ:** Cây quyết định mục 17.1.
- **Công thức:** D≤R0 đi thẳng, D≤R0+R1 có thể cần một điểm sạc, lớn hơn cần nhiều điểm.
- **Lời thuyết trình:** “Phân loại một điểm dừng là bước sơ bộ. Nếu không có phương án xếp hạng được, mode đổi thành NO_FEASIBLE_SINGLE_STOP.”
- **Câu hỏi:** Phân loại có đảm bảo trạm tồn tại không? Cần kiểm tra ứng viên và chặng đường bộ.

### Slide 16 — Một điểm sạc

- **Nội dung:** Lọc sơ bộ, gọi Matrix, kiểm tra hai chặng, tính SOC và sạc, xếp hạng WSM.
- **Sơ đồ:** Dùng flowchart SINGLE_STOP_POSSIBLE mục 17.5.
- **Công thức:** `s_arr=s0-d_in*c/B`, `time=energy/power*60`; điểm là tổng tiêu chí chuẩn hóa có trọng số.
- **Lời thuyết trình:** “Backend chọn cổng tham chiếu theo công suất hiệu dụng, sau đó xếp hạng trạm.”
- **Câu hỏi:** Tiêu chí thiếu dữ liệu thì sao? Nếu trọng số dương, phương án bị loại.

### Slide 17 — Nhiều điểm sạc

- **Nội dung:** Trả ứng viên hành lang, điểm dự trữ và cờ lập kế hoạch thủ công. Người dùng chọn thứ tự trạm.
- **Sơ đồ:** Dùng flowchart MULTI_STOP_REQUIRED mục 17.5.
- **Công thức:** `ceil(max(0,D-R0)/R1)` là số dừng tối thiểu ước lượng.
- **Lời thuyết trình:** “Luồng progress kiểm tra lần lượt các chặng đã chọn và cập nhật SOC. Khi chặng vượt tầm, hệ thống có thể trả kết quả một phần.”
- **Câu hỏi:** Có tự tìm chuỗi tối ưu không? Luồng gợi ý hiện tại trả hành lang để người dùng lập kế hoạch.

### Slide 18 — VietMap tham gia lúc nào

- **Nội dung:** Route lấy tuyến gốc khi có điểm đến. Matrix lấy chặng ứng viên cho nearby và một điểm dừng khi cần.
- **Sơ đồ:** Hai cột Route và Matrix, thêm luồng xem trước riêng.
- **Công thức:** Mét/1000 thành km, mili giây/60000 thành phút với Route.
- **Lời thuyết trình:** “Số phần tử Matrix khác số HTTP request. Nếu thiếu durations, client gửi thêm yêu cầu thời gian.”
- **Câu hỏi:** Có cache không? Route preview dùng cache chặng, Matrix không có cache trong client.

### Slide 19 — Ví dụ số liệu

- **Nội dung:** Xe 60 kWh, tiêu thụ sau điều chỉnh 0.22 kWh/km, SOC 80%, dự trữ 10%, mục tiêu 85%.
- **Sơ đồ:** Vẽ tuyến 300 km với hai chặng giả định 150 và 160 km.
- **Công thức:** R0=190.91 km, R1=204.55 km; SOC đến 25%, sạc 36 kWh ở 80 kW mất 27 phút.
- **Lời thuyết trình:** “Đây là ví dụ minh họa. SOC đích khoảng 26.33% với chặng cuối 160 km.”
- **Câu hỏi:** Số liệu có phải kết quả đo không? Các chặng và công suất là giả định minh họa.

## Ghi nhớ khi thuyết trình

- Nêu rõ hai ví dụ số là giả định minh họa, không phải kết quả chạy.
- Giải thích không có `qMax`, `qRes`, `corridorWidthKm` hoặc `battery_dead_point` trong implementation đang hoạt động.
- Không khẳng định có tối ưu multi-stop hoặc availability connector theo thời gian thực.
- Dẫn các source trong ghi chú: `RangeCalculator`, `FeasibilityChecker`, `StationRanker`, `StationSuggestionServiceImpl`, `VietMapClient`.
