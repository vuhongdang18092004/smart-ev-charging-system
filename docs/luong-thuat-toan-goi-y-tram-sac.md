# Thuật toán gợi ý trạm sạc từ form đến kết quả

Tài liệu mô tả hành vi của mã nguồn hiện tại trên luồng người lái dùng ứng dụng mobile. Các số liệu minh họa là giả định để tính tay. Có thể dùng các mục 1–7 làm bố cục cho phần thuật toán trong báo cáo và dùng mã đối chiếu ở mục 8 khi cần trao đổi về hành vi mong muốn.

## 1. Người lái nhập gì và nút Gợi ý gửi gì?

Trên trang chủ, người lái chọn một xe đã đăng ký trong tài khoản và điền form chuyến đi. Điểm đi có thể lấy từ GPS hoặc chọn từ kết quả địa chỉ. Điểm đến là tùy chọn. Khi bật điểm đến, người lái phải chọn vị trí có tọa độ. Dữ liệu địa chỉ dạng văn bản đi kèm tọa độ trong yêu cầu.

| Đầu vào | Ý nghĩa trong thuật toán | Quy tắc trên mobile |
|---|---|---|
| Xe | Xác định dung lượng pin, tiêu thụ, giới hạn AC/DC, hãng và chuẩn cổng | Gửi ID xe thuộc tài khoản. Backend tra mẫu xe và thông số |
| Điểm đi O | Nơi bắt đầu với lượng pin hiện tại | Bắt buộc có tọa độ |
| Điểm đến D | Nơi cần tới sau khi chạy thẳng hoặc qua trạm | Có thể bỏ qua để tìm trạm quanh O |
| SOC ban đầu, $q_0$ | Tỷ lệ pin tại O | 0–100%, nháp mới mặc định 100% |
| SOC mục tiêu, $q_t$ | Mức pin dự kiến nạp đến tại trạm | 0–100%, mặc định 85%, phải lớn hơn SOC dự phòng |
| SOC dự phòng, $q_r$ | Mức pin muốn giữ lại khi tới cuối một chặng | 0–50%, mặc định 10% |
| Bán kính tìm kiếm, $r$ | Xác định vùng lấy ứng viên theo từng chế độ | 5, 10, 15 hoặc 20 km, mặc định 10 km |

Khi bấm **Gợi ý**, mobile kiểm tra nháp, xe, tọa độ và điều kiện $q_t>q_r$. Nếu hợp lệ, app chia các phần trăm SOC cho 100 rồi gọi `POST /api/v1/suggestions/stations`. Ví dụ, 50% gửi thành `0.50`. Nếu tắt điểm đến, trường `destination` là `null`. Form hiện tại bỏ qua `weights` và `top_k`, nên backend dùng trọng số khoảng cách/thời gian/chi phí **0,4 / 0,3 / 0,3** và trả tối đa **5 trạm** theo cấu hình mặc định. API cho phép yêu cầu top-K tối đa 20 theo cấu hình.

Backend kiểm tra yêu cầu, quyền sở hữu xe, thông số năng lượng và việc mẫu xe có khai báo chuẩn cổng. Sau đó hệ thống giữ một lượt gợi ý, ưu tiên lượt miễn phí trước VIP. Một phép tính hoàn tất với danh sách rỗng vẫn dùng một lượt. Khi phép tính ném lỗi, backend thử hoàn lại lượt trong kỳ tương ứng.

## 2. Tính tầm chạy từ lượng pin

**SOC** (State of Charge) là tỷ lệ pin còn lại. Gọi $B$ là dung lượng pin (kWh), $e_0$ là suất tiêu thụ cơ sở (kWh/km), $e$ là suất tiêu thụ đã điều chỉnh, và $\alpha$ là hệ số dự phòng tiêu thụ, mặc định 10%.

1. Lấy $e_0$ từ danh mục mẫu xe nếu có giá trị dương hợp lệ. Nếu thiếu, lấy $e_0=B/R_{NEDC}$ với $R_{NEDC}$ là tầm chạy NEDC của mẫu xe. Xe thiếu cả hai nguồn hợp lệ bị báo lỗi.
2. Tính $e=e_0(1+\alpha)$.
3. Tính năng lượng dùng trước khi chạm dự phòng từ SOC ban đầu là $\max(0,q_0-q_r)B$. Chia cho suất tiêu thụ để ra tầm chạy ban đầu $R_0$.
4. Tính tầm chạy $R_1$ sau khi sạc tới SOC mục tiêu và vẫn giữ dự phòng ở chặng tiếp theo.

$$
R_0=\frac{\max(0,q_0-q_r)B}{e},
\qquad
R_1=\frac{(q_t-q_r)B}{e}.
$$

Với SOC xuất phát $q$ và chặng dài $d$ km, điện tiêu thụ là $d\cdot e$ kWh và SOC khi tới là $q-d\cdot e/B$. Hệ số $\alpha$ làm tăng mức tiêu thụ trên mỗi km. $q_r$ giữ lại một phần dung lượng pin. Hai tham số cùng tác động đến tầm chạy theo hai cách đó.

## 3. Chọn chế độ gợi ý

Nếu có điểm đến, VietMap Route trả chiều dài đường bộ trực tiếp $L$, thời gian và polyline (dãy tọa độ mô tả tuyến). Backend phân loại theo bảng từ trên xuống trong nhóm có hoặc thiếu điểm đến. Các ngưỡng $L=R_0$ và $L=R_0+R_1$ được tính vào nhánh đi thẳng và một điểm dừng tương ứng.

| Điểm đến | Điều kiện | Chế độ và kết quả |
|---|---|---|
| Bỏ trống | $q_0\le q_r$ | `INSUFFICIENT_INITIAL_RANGE`. Báo pin ở ngưỡng dự phòng hoặc thấp hơn, danh sách rỗng |
| Bỏ trống | $q_0>q_r$ | `NEARBY`. Tìm và xếp hạng trạm quanh O |
| Có | $R_0=0$ và $q_0\le q_r$ | `INSUFFICIENT_INITIAL_RANGE`. Backend trả tuyến và danh sách hành lang nếu có. Người lái thấy thông báo pin thấp |
| Có | $L\le R_0$ | `NO_CHARGE_REQUIRED`. Có thể đi thẳng. Trạm quanh D là tùy chọn để sạc sau khi tới nơi |
| Có | $R_0<L\le R_0+R_1$ | `SINGLE_STOP_POSSIBLE` ban đầu. Tìm trạm có thể tới từ O và có thể tới D sau khi sạc |
| Có | $L>R_0+R_1$ | `MULTI_STOP_REQUIRED`. Trả danh sách trạm dọc tuyến để người lái tự chọn thứ tự |
| Có, đã vào nhánh một điểm | Không còn trạm xếp hạng được sau khi lọc | Đổi sang `NO_FEASIBLE_SINGLE_STOP`. Tập đã xét có thể rỗng do bán kính, giới hạn Matrix, đường đi, pin hoặc thiếu dữ liệu chấm điểm |

Với chuyến có đích, backend báo thêm cận số lần sạc theo mô hình $\left\lceil\max(0,L-R_0)/R_1\right\rceil$. Đây là số lý thuyết dựa trên tuyến trực tiếp và tầm chạy mỗi lần nạp. Vị trí trạm, đường vòng và dữ liệu cổng quyết định chuỗi thực tế. Nếu đủ pin đi thẳng, backend còn trả SOC đến đích $q_0-L e/B$ và tầm chạy còn lại trên mức dự phòng $\max(0,R_0-L)$.

## 4. Tìm và kiểm tra các trạm ứng viên

### 4.1. Lọc trong cơ sở dữ liệu

Backend dựng **hộp bao** bằng khoảng vĩ độ và kinh độ quanh vùng tìm kiếm để giảm dữ liệu phải đọc. PostgreSQL chọn trạm đang mở, chưa xóa và thuộc nhà vận hành hoạt động. Xe phải được quyền tiếp cận theo chính sách hãng của trạm và nhà vận hành. Ví dụ, trạm có thể kế thừa chính sách từ nhà vận hành. Nếu nhà vận hành giới hạn hãng thì hãng xe vẫn phải nằm trong danh sách được phép. Chuẩn cổng phải đang hoạt động và thuộc danh mục chuẩn của mẫu xe. Cổng ở trạng thái `available` hoặc `occupied` đều có thể vào tập xét. Các cổng hợp lệ được nhóm theo trạm.

### 4.2. Lọc theo vùng và tầm chạy sơ bộ

Gọi $h(A,B)$ là khoảng cách địa lý Haversine giữa hai tọa độ. Đây là khoảng cách theo cung ngắn trên mô hình Trái Đất bán kính 6.371,0088 km. Nếu $\varphi$ là vĩ độ và $\lambda$ là kinh độ theo radian thì:

$$
a=\sin^2(\Delta\varphi/2)+\cos\varphi_A\cos\varphi_B\sin^2(\Delta\lambda/2),
\qquad h(A,B)=2\cdot6371.0088\cdot\arcsin\sqrt{a}.
$$

| Nhánh | Vùng lấy trạm S | Kiểm tra trước định tuyến |
|---|---|---|
| Gần điểm đi | $h(O,S)\le r$ | $h(O,S)\le R_0+\varepsilon$ |
| Một điểm dừng | $h(O,S)\le\min(r,R_0)$ | $h(O,S)\le R_0+\varepsilon$ và $h(S,D)\le R_1+\varepsilon$ |
| Đi thẳng | $h(D,S)\le r$ | $L+h(D,S)\le R_0+\varepsilon$ |
| Nhiều điểm hoặc pin thấp có đích | Cách polyline tuyến cơ sở tối đa $r$ | Giữ danh sách hành lang để tham khảo, chưa xác nhận từng chặng |

$\varepsilon$ là dung sai khi kiểm tra cự ly, mặc định **0,001 km**. Ở một điểm dừng, vòng tròn tâm O là điều kiện riêng và có thể làm rớt trạm trước bước dung sai. Ở nhánh đi thẳng, quãng $L+h(D,S)$ dùng để ước tính pin khi ghé trạm sau khi tới đích.

Để lọc **hành lang**, backend chiếu tọa độ trạm lên từng đoạn của polyline, chặn điểm chiếu trong giới hạn đoạn, rồi giữ điểm chiếu có Haversine đến trạm nhỏ nhất. Nếu điểm chiếu nằm tại cự ly tích lũy $s$ trên polyline dài $G$, vị trí dọc tuyến ước tính là $sL/G$ khi $G>0$. Danh sách sắp theo vị trí này, rồi ID trạm. Điểm chạm dự phòng là vị trí nội suy tương ứng với $\min(R_0,L)$ km từ O trên tuyến cơ sở. Điểm này chỉ dùng làm mốc trên tuyến cơ sở.

### 4.3. Lấy khoảng cách đường bộ

- **Gần điểm đi.** Chọn tối đa 30 trạm đã qua sàng lọc, ưu tiên gần O theo Haversine rồi ID. VietMap Matrix lấy chặng có hướng O → S. Trạm có thể nằm trong bán kính tìm kiếm dù quãng đường bộ tới trạm dài hơn bán kính. Ví dụ, với bán kính 5 km, trạm cách 4 km theo Haversine và 6 km theo đường bộ vẫn có thể được gợi ý nếu xe đủ pin.
- **Một điểm dừng.** Nếu có hơn 30 trạm đã qua sàng lọc, chia khoảng cự ly từ O thành 30 dải đều. Ưu tiên một trạm mỗi dải có ứng viên, sau đó lấp chỗ trống. Trong quá trình chọn, lần lượt ưu tiên tổng Haversine $h(O,S)+h(S,D)$ thấp, có giá, công suất hiệu dụng tốt nhất cao, rồi ID trạm. Matrix lấy cả O → S và S → D.
- **Đi thẳng và hành lang.** Khâu gợi ý dùng Route cơ sở và phép tính hình học. Hai nhánh này bỏ qua Matrix.

Matrix mặc định chia lô 9 trạm. Nếu phản hồi khoảng cách thiếu thời gian, adapter gọi bổ sung phần thời gian. Với trạm đã tra đường bộ, thiếu một chặng bắt buộc thì loại trạm. Gọi $d_1$ là chiều dài O → S và $d_2$ là chiều dài S → D theo Matrix. Điều kiện pin là $d_1\le R_0+\varepsilon$ và, nếu có chặng sau sạc, $d_2\le R_1+\varepsilon$. Ở chế độ một điểm, code dùng $R_1$ cố định cho chặng sau dù lượt tính SOC rời có thể giữ SOC cao hơn mục tiêu. Lỗi nhà cung cấp ở cấp yêu cầu, chẳng hạn timeout, được báo lỗi tính toán.

## 5. Tính chỉ số cho từng cổng và xếp hạng

### 5.1. Tính pin, lượng điện nạp, thời gian và giá

Với một trạm đã qua bước kiểm tra, gọi $d_{in}$ là quãng dùng để tính pin khi tới trạm. Đó là $d_1$ theo Matrix, hoặc $L+h(D,S)$ trong nhánh đi thẳng. Mỗi cổng tương thích được đánh giá riêng.

| Chỉ số | Công thức hoặc quy tắc |
|---|---|
| SOC tới trạm | $q_{in}=q_0-d_{in}e/B$ |
| SOC rời trạm | $q_{out}=\max(q_{in},q_t)$. Nếu pin đến đã cao hơn mục tiêu thì giữ nguyên và điện nạp bằng 0 |
| SOC tới đích khi qua một trạm | $q_D=q_{out}-d_2e/B$ |
| Điện nạp | $E_{nạp}=\max(0,q_{out}-q_{in})B$ (kWh) |
| Công suất hiệu dụng | $P_{eff}=\min(P_{xe},P_{cổng})$ (kW). Chọn giới hạn của xe theo loại AC/DC của cổng |
| Thời gian sạc | $T_{sạc}=60E_{nạp}/P_{eff}$ (phút). Nếu thiếu công suất hợp lệ, giá trị là null |
| Chi phí sạc | $C=E_{nạp}\cdot giá_{trạm}$ (VND). Nếu thiếu đơn giá VND/kWh, giá trị là null |

Code dùng mô hình công suất không đổi. Thời gian chờ cổng để trống, kể cả với cổng đang bận. Chi phí chỉ gồm điện nạp theo đơn giá trạm. Với một điểm dừng, quãng đường vòng trả về là $d_1+d_2-L$.

### 5.2. Xác định ba tiêu chí theo nhánh

| Chế độ | Khoảng cách $x_d$ | Thời gian $x_t$ | Chi phí $x_c$ |
|---|---|---|---|
| Gần điểm đi | $d_1$ | Lái O → S + sạc | $C$ |
| Một điểm dừng | $d_1+d_2$ | Lái O → S + lái S → D + sạc | $C$ |
| Đi thẳng, sạc tùy chọn quanh D | $h(D,S)$ | Chỉ thời gian sạc | $C$ |
| Danh sách hành lang | Sắp theo vị trí dọc tuyến | — | — |

### 5.3. Chuẩn hóa Min–Max, cộng trọng số và lấy Top-K

1. Loại phương án cổng thiếu giá trị ở tiêu chí có trọng số dương. Tiêu chí trọng số 0 được phép thiếu và đóng góp 0 điểm.
2. Tìm giá trị nhỏ nhất và lớn nhất của từng tiêu chí trên **tất cả phương án cổng còn được xếp hạng**, trước khi gộp trạm hoặc cắt Top-K. Với giá trị $x$, tính $n(x)=(x-x_{min})/(x_{max}-x_{min})$. Nếu hai biên bằng nhau thì tiêu chí có giá trị chuẩn hóa 0.
3. Chuẩn hóa mỗi trọng số bằng cách chia cho tổng. Trọng số phải không âm và tổng phải dương. Tính điểm **WSM** (Weighted Sum Model, mô hình tổng có trọng số) $S=w_dn_d+w_tn_t+w_cn_c$. Cả ba tiêu chí ưu tiên giá trị thấp, nên **điểm càng nhỏ thì hạng càng cao**.
4. Khi bằng điểm, lần lượt ưu tiên thời gian thấp, chi phí thấp, khoảng cách thấp, ID trạm và ID cổng. Chỉ số thiếu xếp sau chỉ số có giá trị trong bước so sánh tương ứng.
5. Sau khi sắp xếp, giữ phương án cổng đầu tiên của mỗi trạm làm cổng đề xuất và lấy tối đa K trạm. Điểm WSM phụ thuộc vào tập ứng viên của lần tính.

## 6. Trả kết quả về mobile

Backend trả `suggestion_id`, chế độ, tóm tắt tầm chạy và tuyến, danh sách đã xếp hạng hoặc danh sách hành lang, trọng số và số liệu quá trình lọc. Mobile kiểm tra cấu trúc phản hồi, đưa kết quả vào bộ nhớ truy vấn theo ID rồi mở màn hình kết quả. Màn hình hiển thị tầm chạy, cự ly tuyến trực tiếp nếu có, bản đồ tuyến tùy nền tảng và các thẻ trạm. Thẻ hiện hạng nếu có, cùng các chỉ số khoảng cách, thời gian lái, pin đến/rời, điện nạp, thời gian sạc và chi phí khi backend cung cấp.

- **Gần điểm đi.** Người lái có thể mở chi tiết trạm.
- **Đi thẳng.** Người lái có thể xem trước tuyến với 0 điểm dừng. Các thẻ trạm quanh đích là gợi ý sạc tùy chọn và có cự ly tiếp cận ước tính.
- **Một điểm dừng có trạm.** Người lái có thể xem trước một trạm cùng cổng được đề xuất.
- **Nhiều điểm dừng.** Người lái chọn từng trạm trong danh sách hành lang, tối đa 5 trạm. Backend tự chọn cổng tương thích có đủ dữ liệu tính sạc, ưu tiên cổng rảnh rồi công suất hiệu dụng cao hơn. Người lái có thể đổi cổng tại điểm dừng đã chọn. Mỗi lần thêm, bỏ hoặc đổi thứ tự, mobile gửi danh sách đang lập qua `POST /api/v1/trips/progress`. Backend dùng VietMap Route cho từng chặng, truyền SOC qua các điểm dừng, rồi chia tuyến tại điểm chạm mức dự phòng. Bản đồ native vẽ xanh phần đi được và đỏ phần vượt tầm pin. Nếu một trạm không tới được, bản đồ vẽ thử tuyến tới trạm đó và mobile giữ danh sách đã xác nhận trước đó. Khi tới được đích, backend trả phương án có thể lưu.
- **Pin thấp hoặc một điểm dừng rỗng.** Mobile hiện thông báo theo chế độ. Bộ chọn nhiều điểm chỉ xuất hiện ở chế độ nhiều điểm, dù backend có thể trả danh sách hành lang ở nhánh pin thấp có đích.

**Xem trước** là yêu cầu riêng sau gợi ý. Ở phương án một điểm dừng, giai đoạn xếp hạng dùng Matrix, còn xem trước dùng Route từng chặng. Hai bước có thể cho số liệu khác nhau hoặc cho kết luận khả thi khác nhau. Bấm **Gợi ý** trả kết quả tính toán cho phiên hiện tại. Việc ghi hành trình do thao tác **Lưu** thực hiện theo chế độ được phép.

## 7. Ví dụ tính tay từ form đến hạng

Giả sử xe có pin 60 kWh, tiêu thụ danh mục 0,20 kWh/km, công suất DC tối đa 100 kW. Người lái nhập pin đầu 50%, mục tiêu 85%, dự phòng 10%, bán kính 20 km, có điểm đến. VietMap Route trả tuyến trực tiếp 210 km.

- $e=0,20\times1,10=0,22$ kWh/km.
- $R_0=(0,50-0,10)\times60/0,22\approx109,09$ km.
- $R_1=(0,85-0,10)\times60/0,22\approx204,55$ km.
- $109,09<210\le313,64$ nên hệ thống thử nhánh một điểm dừng. Bán kính thực tế vẫn là 20 km tính theo Haversine từ O.

Giả sử A và B đều nằm trong vòng 20 km, vượt qua lọc cổng và địa lý. Mỗi trạm có một cổng với dữ liệu sau. Quãng đường và thời gian lái là số giả định từ Matrix.

| Chỉ số | Trạm A | Trạm B |
|---|---:|---:|
| Đường bộ O → trạm | 20 km | 30 km |
| Đường bộ trạm → D | 195 km | 195 km |
| Tổng quãng đường | 215 km | 225 km |
| Tổng thời gian lái | 210 phút | 211 phút |
| Công suất cổng | 60 kW | 120 kW |
| Đơn giá điện | 3.000 VND/kWh | 2.000 VND/kWh |
| SOC đến trạm | 42,67% | 39,00% |
| SOC rời trạm | 85% | 85% |
| Điện nạp | 25,4 kWh | 27,6 kWh |
| Công suất hiệu dụng | 60 kW | 100 kW |
| Thời gian sạc | 25,4 phút | 16,56 phút |
| Tổng thời gian lái và sạc | 235,4 phút | 227,56 phút |
| Chi phí sạc | 76.200 VND | 55.200 VND |
| SOC tới D | 13,50% | 13,50% |

Ví dụ cách tính cho A. Pin lúc tới trạm theo kWh là $30-20\times0,22=25,6$. Để đạt 85% cần $51-25,6=25,4$ kWh. Thời gian sạc $60\times25,4/60=25,4$ phút. Khi đến D còn $51-195\times0,22=8,1$ kWh, tương ứng 13,5%.

Chỉ xét hai phương án trong ví dụ, A có bộ chuẩn hóa $(0,1,1)$, điểm $0,60$. B có bộ $(1,0,0)$, điểm $0,40$. Kết quả hiển thị **B hạng 1, A hạng 2**. B đi xa hơn 10 km nhưng tổng thời gian và chi phí đều thấp hơn. Nếu Matrix đổi chặng B → D thành 210 km, B bị loại ở kiểm tra pin trước khi chấm điểm. Nếu chỉ còn A, các giá trị Min–Max bằng nhau nên A có điểm 0.

## 8. Các điểm đối chiếu khi chốt yêu cầu

| Mã | Hành vi hiện tại cần xác nhận khi viết báo cáo |
|---|---|
| Q1 | SOC mục tiêu là pin sau sạc tại trạm. SOC dự phòng mới là ngưỡng pin đến cuối chặng |
| Q2 | Một điểm dừng lấy trạm trong vòng tròn quanh điểm đi theo bán kính người dùng chọn, kể cả khi xe có thể chạy xa hơn nhiều. Trạm tốt dọc tuyến nhưng ngoài vòng tròn bị bỏ qua |
| Q3 | Đủ pin đi thẳng vẫn có thể thấy trạm quanh đích. Quãng ghé trạm được ước tính từ Haversine, vì vậy cần phân biệt với các kết quả đã qua Matrix |
| Q4 | Cổng đang bận vẫn được xét, thiếu thời gian chờ và thời gian sạc dùng công suất không đổi. Điểm xếp hạng phản ánh các giá trị ước tính này |
| Q5 | Trọng số hiện tại là 0,4/0,3/0,3. Trọng số đều 1/3 là một kịch bản có thể gửi qua API, còn form đang dùng mặc định |
| Q6 | Chế độ nhiều điểm đưa danh sách hành lang và kiểm chứng thứ tự do người lái gửi. Mã hiện tại thực hiện kiểm chứng từng chặng của chuỗi được chọn |
| Q7 | Kết quả một điểm dừng rỗng còn có thể do trạm nằm ngoài vùng tìm kiếm, bị cắt trước Matrix hoặc thiếu dữ liệu xếp hạng. Chế độ rỗng phản ánh tập đã xét |
| Q8 | SOC ban đầu bằng hoặc thấp hơn dự phòng vẫn qua form hợp lệ và đi vào nhánh báo pin thấp. Có đích thì backend gọi Route trước khi phân loại |

## Mã nguồn để truy vết

- Nhập form, dựng payload và chuyển sang màn hình kết quả. [TripSetupForm](../mobile/src/features/trips/components/TripSetupForm.tsx) · [tripSuggestionInput](../mobile/src/features/trips/utils/tripSuggestionInput.ts) · [TripRecommendations](../mobile/src/features/trips/components/TripRecommendations.tsx) · [TripSuggestionResultsScreen](../mobile/src/features/trips/screens/TripSuggestionResultsScreen.tsx)
- Điều phối API, hồ sơ xe, lọc trạm và các nhánh tính toán. [TripWorkflowController](../backend/src/main/java/com/smart/evcharging/backend/controller/TripWorkflowController.java) · [TripWorkflowServiceImpl](../backend/src/main/java/com/smart/evcharging/backend/service/impl/TripWorkflowServiceImpl.java) · [StationSuggestionRepository](../backend/src/main/java/com/smart/evcharging/backend/repository/StationSuggestionRepository.java) · [StationSuggestionServiceImpl](../backend/src/main/java/com/smart/evcharging/backend/service/impl/StationSuggestionServiceImpl.java)
- Công thức, phép chiếu, xếp hạng và dịch vụ bản đồ. [RangeCalculator](../backend/src/main/java/com/smart/evcharging/backend/service/suggestion/RangeCalculator.java) · [CorridorFilter](../backend/src/main/java/com/smart/evcharging/backend/service/suggestion/CorridorFilter.java) · [FeasibilityChecker](../backend/src/main/java/com/smart/evcharging/backend/service/suggestion/FeasibilityChecker.java) · [StationRanker](../backend/src/main/java/com/smart/evcharging/backend/service/suggestion/StationRanker.java) · [VietMapClient](../backend/src/main/java/com/smart/evcharging/backend/service/suggestion/VietMapClient.java) · [StationSuggestionProperties](../backend/src/main/java/com/smart/evcharging/backend/config/StationSuggestionProperties.java)
