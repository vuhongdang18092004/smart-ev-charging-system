# Khảo sát thuật toán gợi ý trạm sạc và lập kế hoạch di chuyển ChargeOps

Tài liệu phục vụ mục **4.2.2** và **4.2.3** của báo cáo đồ án. ChargeOps kết hợp lọc theo không gian, kiểm tra năng lượng và xếp hạng đa tiêu chí cho các phương án cổng sạc. Với hành trình nhiều điểm dừng, người lái chọn chuỗi trạm và cổng, còn backend định tuyến từng chặng và kiểm tra chuỗi đó.

Nguồn chính là mã backend và mobile trong workspace, kèm Flyway đến V20 và các kiểm thử có sẵn. PostgreSQL đang chạy chưa xác minh được qua kết nối chỉ đọc trong phiên khảo sát. Hai ví dụ dưới đây dùng dữ liệu giả định. Các nhận xét về kiểm thử dựa trên mã test, không phải kết quả chạy suite. Việc khảo sát không gọi API bên ngoài.

## A. Thuật toán gợi ý trạm sạc

### A.1. Phát biểu bài toán

Cho vị trí xuất phát $O$, điểm đến tùy chọn $D$, thông số xe và trạng thái pin, tìm tối đa $K$ **trạm khác nhau**. Đối tượng được đánh giá trước khi gộp kết quả là cặp $(s,p)$ gồm trạm $s$ và cổng tương thích $p$ tại trạm. Không gian tìm kiếm là hình tròn địa lý quanh $O$ hoặc $D$, hoặc hành lang quanh tuyến cơ sở tùy chế độ. Ứng viên phải qua ràng buộc dữ liệu, quyền tiếp cận và, ở các nhánh xếp hạng, khả năng di chuyển. Sau đó hệ thống tối thiểu hóa điểm WSM trên tập phương án còn lại và giữ cổng đứng đầu mỗi trạm. Đây là hỗ trợ ra quyết định đa tiêu chí có ràng buộc khả thi và tiền chọn theo heuristic. Tính tối ưu của thứ hạng chỉ có nghĩa trong tập đã đánh giá và với bộ trọng số được sử dụng.

Tra cứu trạm thông thường phục vụ khám phá theo vị trí và bộ lọc. Luồng gợi ý đọc thêm xe cá nhân, chuẩn sạc, mức pin, công suất, giá và tuyến đường để đánh giá một phương án cụ thể. Trạng thái cổng lấy từ dữ liệu lưu trữ. Danh sách dọc tuyến chỉ hỗ trợ lập phương án và không có điểm WSM. [StationSearchFilters](../../backend/src/main/java/com/smart/evcharging/backend/repository/StationSearchFilters.java) · [StationSuggestionServiceImpl](../../backend/src/main/java/com/smart/evcharging/backend/service/impl/StationSuggestionServiceImpl.java#L58)

### A.2. Đầu vào, đầu ra và luồng mobile

| Ký hiệu | Đại lượng | Ý nghĩa | Đơn vị | Nguồn | Mặc định | Biến/trường |
|---|---|---|---|---|---|---|
| $O$ | Điểm xuất phát | Vĩ độ và kinh độ | Độ | Tọa độ nhập, địa chỉ đã phân giải hoặc vị trí thiết bị | Bắt buộc | `origin` |
| $D$ | Điểm đến | Vĩ độ và kinh độ | Độ | Tọa độ nhập hoặc địa chỉ đã phân giải | Có thể bỏ | `destination` |
| $a$ | Xe cá nhân | Xác định mẫu xe và quyền sở hữu | UUID | Người dùng chọn | Chưa chọn | `user_vehicle_id` |
| $B$ | Dung lượng pin | Năng lượng tương ứng SOC bằng 1 | kWh | Danh mục mẫu xe | Bắt buộc dương | `battery_kwh` |
| $L_{\rm NEDC}$ | Tầm chạy NEDC | Đầu vào dự phòng để suy ra tiêu thụ | km | Danh mục mẫu xe | Theo mẫu xe | `range_nedc_km` |
| $e_0,e$ | Tiêu thụ cơ sở và điều chỉnh | Năng lượng dùng cho mỗi km | kWh/km | Danh mục hoặc suy ra, rồi điều chỉnh trong backend | Theo công thức | `consumption_kwh_per_km`, `adjusted_consumption_kwh_per_km` |
| $q_0$ | SOC ban đầu | Mức pin tại lúc xuất phát | Tỷ lệ | Người dùng nhập | Bản nháp 100%, API yêu cầu | `initial_soc` |
| $q_t$ | SOC mục tiêu | Mức dự kiến sau sạc nếu SOC đến thấp hơn mục tiêu | Tỷ lệ | Người dùng hoặc cấu hình | 0,85 | `target_soc` |
| $q_r$ | SOC dự phòng | Mức pin yêu cầu giữ lại | Tỷ lệ | Người dùng hoặc cấu hình | 0,10 | `reserve_soc` |
| $\alpha$ | Hệ số điều chỉnh | Tăng mức tiêu thụ cơ sở | Tỷ lệ | Cấu hình backend | 0,10 | `energySafetyFactor` |
| $\rho$ | Bán kính | Khoảng cách địa lý tối đa tới tâm hoặc tới tuyến | km | Người dùng hoặc cấu hình | 10, API bản nháp nhận 5/10/15/20 khi truyền rõ | `search_radius_km` |
| $P_v^{AC},P_v^{DC}$ | Giới hạn sạc xe | Công suất nhận theo loại dòng | kW | Mẫu xe | Có thể thiếu | `ac_max_power_kw`, `dc_max_power_kw` |
| $P_p$ | Công suất cổng | Công suất danh định cổng | kW | Dữ liệu cổng | Có thể thiếu | `power_kw` |
| $u_s$ | Đơn giá | Giá điện trên một kWh tại trạm | VND/kWh | Dữ liệu trạm | Có thể thiếu | `price_per_kwh` |
| $\mathbf w$ | Trọng số | Khoảng cách, thời gian, chi phí | Tỷ lệ | Payload, mặc định backend hoặc hành trình đã lưu | 0,4/0,3/0,3 cho bản nháp | `weights.d/t/c` |
| $K$ | Số kết quả | Số trạm phân biệt trả về tối đa | Trạm | Payload/cấu hình | 5, tối đa cấu hình mặc định 20 | `top_k` |
| $L,\Gamma,T$ | Tuyến cơ sở | Cự ly, hình học, thời gian đi thẳng | km, tọa độ, phút | VietMap Route | Có khi có đích | `Route` |
| $d_i,t_i$ | Chặng đường bộ | Cự ly và thời gian có hướng | km, phút | VietMap Matrix hoặc Route theo luồng | Theo phản hồi | `Leg`, `Route` |
| $R_0,R_1$ | Tầm chạy | Từ SOC đầu/mục tiêu đến dự phòng | km | Backend tính | Theo công thức | `initialRange`, `postChargeRange` |
| $\varepsilon$ | Dung sai | Sai số cho kiểm tra cự ly khả thi | km | Cấu hình | 0,001 | `distanceToleranceKm` |
| $M,b$ | Giới hạn Matrix | Số trạm tối đa và số trạm mỗi batch | Trạm | Cấu hình | 30, 9 | `maxMatrixCandidates`, `matrixBatchSize` |

**Đường đi của dữ liệu.** `DriverHomeScreen` khôi phục nháp theo tài khoản qua `useTripDraft` và lưu nháp trong AsyncStorage. `TripSetupForm` nhận xe, điểm đi/đến, pin và bán kính. `TripPointField` nhận cặp tọa độ hoặc dùng Expo Geocoding trên thiết bị. Nút GPS ở điểm xuất phát dùng `useCurrentPosition`, yêu cầu quyền vị trí, kiểm tra dịch vụ và từ chối mẫu quá 90 giây hoặc lệch về tương lai quá 10 giây. Điểm đích có thể bỏ trống. Sửa chuỗi địa chỉ làm mất tọa độ đã xác nhận và cần phân giải lại.

`toSuggestionInput` kiểm tra tọa độ và $q_t>q_r$, sau đó chia các phần trăm nguyên cho 100. API, Java, SQL và công thức dùng tỷ lệ 0–1. API bản nháp giới hạn dự phòng 0–0,5, còn V14 chỉ yêu cầu $0\le q_r<1$. Mobile nhân lại 100 khi hiển thị. `TripRecommendations` gọi `POST /api/v1/suggestions/stations` bằng mutation, chờ tối đa 60 giây, yêu cầu tiếng Việt và kiểm tra response bằng Zod. Khi nháp đổi, phiên kết quả cũ được thay thế. Backend lấy danh tính từ principal, chỉ đọc xe chưa xóa thuộc tài khoản lái xe đang hoạt động, tải mẫu xe và áp dụng hạn mức gợi ý. Hết lượt được xử lý riêng trên mobile, còn lỗi tính toán có cơ chế hoàn lượt theo service. API `POST /api/v1/trips/{tripId}/suggest-stations?topK=...` đọc hành trình thuộc người gọi và dùng chung lõi tính toán. [DriverHomeScreen](../../mobile/src/features/profile/screens/DriverHomeScreen.tsx) · [Nháp](../../mobile/src/features/trips/hooks/useTripDraft.ts) · [Payload](../../mobile/src/features/trips/utils/tripSuggestionInput.ts) · [HTTP mobile](../../mobile/src/features/trips/services/tripWorkflowService.ts) · [Repository](../../backend/src/main/java/com/smart/evcharging/backend/repository/StationSuggestionRepository.java) · [MembershipService](../../backend/src/main/java/com/smart/evcharging/backend/service/MembershipService.java)

**Từ điển response gợi ý.** API bản nháp bọc `suggestion_id` và `result`, còn API tính lại trả trực tiếp kết quả với `trip_id`. Các tên JSON dưới đây dùng snake_case.

| Nhóm | Trường và ý nghĩa |
|---|---|
| Điều phối | `mode` là chế độ ở A.5, `message` là thông báo bản địa hóa, `manual_planning_required` đánh dấu nhánh hành lang khi có đích, `effective_weights` là trọng số đã chuẩn hóa |
| `trip_summary` | `direct_distance_km`, `direct_drive_time_min` mô tả tuyến cơ sở. `initial_soc`, `target_soc`, `reserve_soc`, `battery_capacity_kwh`, `adjusted_consumption_kwh_per_km`, `initial_range_km`, `post_charge_range_km` mô tả mô hình xe. `minimum_charging_stops` là cận lý thuyết. `soc_at_destination` và `remaining_range_km` ở cấp tổng quan chỉ có khi đi thẳng |
| Hình học | `polyline` là tuyến cơ sở. `battery_reserve_point` gồm `latitude`, `longitude`, `distance_along_route_km` và `segment_index` ở nhánh hành lang |
| Danh sách | `stations` chứa kết quả có hạng. `corridor_stations` chứa trạm để người dùng cân nhắc theo tuyến |
| Danh tính trạm | `station_id`, `station_name`, `latitude`, `longitude`, `address`, `operator_id`, `operator_name`, `operational_status`, `price_per_kwh` |
| Vị trí ứng viên | `distance_along_route_km`, `distance_to_route_km`, `projected_route_coordinate` mô tả phép chiếu khi có. `geographic_distance_from_origin_km` và `geographic_distance_from_destination_km` là khoảng cách địa lý khi được công bố |
| Cổng | `compatible_connectors`, `compatible_connector_count`, `available_compatible_connector_count`, `recommended_connector`. Mỗi cổng gồm `id`, `connector_type_id`, `code`, `name`, `current_type`, `status` và `connector_power_kw`. `vehicle_max_charging_power_kw` và `effective_charging_power_kw` áp dụng cho phương án được chọn |
| Chỉ số phương án | `distance_from_origin_km`, `distance_to_destination_km`, `total_distance_km`, `detour_km`, `drive_time_min`, `charge_time_min`, `estimated_wait_time_min`, `total_estimated_time_min`, `energy_needed_kwh`, `soc_on_arrival`, `soc_on_departure`, `soc_at_destination`, `estimated_cost_vnd`. Một số trường là null tùy chế độ hoặc dữ liệu |
| Xếp hạng và chất lượng | `rank`, `wsm_score`, `raw_criteria`, `normalized_criteria`. `feasibility_status` là `ENERGY_FEASIBLE`, `APPROXIMATE` hoặc `SEQUENCE_REQUIRED`. `estimation_quality` tương ứng `ROAD_DISTANCE_ESTIMATE`, `GEOGRAPHIC_LOWER_BOUND` hoặc `CORRIDOR_PROJECTION` |
| `metadata` | `bounding_box_compatible_candidates`, `total_corridor_candidates`, `compatible_candidates`, `evaluated_candidates`, `feasible_candidates`, `rankable_candidates`, `returned_candidates` đếm trạm theo từng bước. `candidate_search_truncated` chỉ cắt tập Matrix. `matrix_elements_requested` đếm ô yêu cầu kể cả lượt bổ sung thời gian. `unreachable_candidates` và `energy_rejected_candidates` đếm trạm. `unknown_charging_time_options`, `unknown_cost_options` đếm phương án cổng. `distance_source`, `charging_time_model`, `waiting_time_model` và `computed_at` ghi nguồn, mô hình và thời điểm tính |

Mobile đọc các trường cần hiển thị, dùng thông báo theo mode, hiển thị bản đồ khi có polyline và danh sách trạm nếu có. Thẻ trạm ưu tiên tổng km, rồi cự ly từ xuất phát, và hiển thị thời gian, pin, năng lượng, chi phí khi có giá trị. Metadata phục vụ chẩn đoán và không được trình bày đầy đủ trên thẻ. [DTO gợi ý](../../backend/src/main/java/com/smart/evcharging/backend/dto/response/StationSuggestionResponse.java) · [Kiểm tra response](../../mobile/src/features/trips/schemas/tripSuggestionResponse.ts) · [Màn hình kết quả](../../mobile/src/features/trips/components/TripRecommendations.tsx)

### A.3. Tiêu thụ năng lượng

$$
e_0=
\begin{cases}
e_{\rm catalog} & e_{\rm catalog}>0\ \text{và hữu hạn},\\
B/L_{\rm NEDC} & \text{khi thiếu giá trị hợp lệ và }L_{\rm NEDC}>0,\\
0 & \text{các trường hợp còn lại},
\end{cases}
\qquad e=e_0(1+\alpha).
$$

Công suất dùng kW, dung lượng dùng kWh và tiêu thụ dùng kWh/km. Ví dụ $20\ \mathrm{kWh/100\,km}=0{,}20\ \mathrm{kWh/km}$. Giá trị có sẵn trong cột danh mục đã theo kWh/km. Backend bác bỏ $B\le0$, $e\le0$, giá trị không hữu hạn, SOC ngoài $[0,1]$, $q_t\le q_r$, hệ số không hợp lệ hoặc tầm chạy hậu sạc không dương. $\alpha$ tăng mức tiêu thụ cho mọi km. $q_r$ giữ lại một lượng năng lượng cố định theo dung lượng pin. Giá trị mặc định cùng bằng 0,10 nhưng tác động lên hai đại lượng khác nhau. Mô hình chưa có độ dốc, tốc độ từng đoạn, nhiệt độ, tải, điều hòa, suy hao pin hoặc tái sinh năng lượng. [RangeCalculator](../../backend/src/main/java/com/smart/evcharging/backend/service/suggestion/RangeCalculator.java#L10)

### A.4. Tầm chạy khả dụng

$$
E_0=Bq_0,\qquad E_r=Bq_r,\qquad E_{\rm khả\ dụng}=\max(0,E_0-E_r),\qquad
R_0=\frac{E_{\rm khả\ dụng}}{e},\qquad R_1=\frac{B(q_t-q_r)}{e}.
$$

Tầm chạy được đo bằng km tới ngưỡng dự phòng. Nếu $q_0\le q_r$ thì $R_0=0$. Với $B=60$, $q_0=0{,}50$, $q_t=0{,}85$, $q_r=0{,}10$ và $e=0{,}22$, năng lượng ban đầu là 30 kWh, dự phòng 6 kWh, khả dụng 24 kWh, $R_0=109{,}09$ km và $R_1=204{,}55$ km. Khi có đích, số lần sạc tối thiểu lý thuyết là $\lceil\max(0,L-R_0)/R_1\rceil$. Công thức giả định có thể sạc tại các vị trí cần thiết trên tuyến và không chứng minh có chuỗi trạm thực tế.

### A.5. Phân loại chế độ

| Điều kiện theo thứ tự xét | Mode | Không gian và kiểm tra | Hành vi mobile |
|---|---|---|---|
| Không đích, $q_0>q_r$ | `NEARBY` | Quanh $O$ với $\rho$. Lọc địa lý và pin rồi Matrix chiều vào để kiểm tra chặng đường bộ | Hiển thị trạm có hạng hoặc trạng thái danh sách rỗng |
| Không đích, $q_0\le q_r$ | `INSUFFICIENT_INITIAL_RANGE` | Không truy vấn ứng viên, không Route/Matrix, cờ thủ công false | Thông báo không đủ tầm chạy |
| Có đích, $q_0\le q_r$ và $R_0=0$ | `INSUFFICIENT_INITIAL_RANGE` | Route cơ sở, trạm trong hành lang và điểm dự phòng tại đầu tuyến, cờ thủ công true | Thông báo pin thấp. Bộ chọn thủ công chỉ bật cho `MULTI_STOP_REQUIRED` |
| Có đích, $q_0>q_r$, $L\le R_0$ | `NO_CHARGE_REQUIRED` | Quanh $D$ với $\rho$. Trạm tùy chọn được kiểm tra bằng $L+h(s,D)$, không Matrix | Xem trước đi thẳng với danh sách điểm dừng rỗng, có thể xem chi tiết trạm gần đích |
| $R_0<L\le R_0+R_1$ | `SINGLE_STOP_POSSIBLE` nếu có phương án xếp hạng | Quanh $O$ với $\min(\rho,R_0)$. Kiểm tra $O\to s$ và $s\to D$ bằng Matrix | Xem trước với đúng trạm và cổng được gợi ý |
| Nhánh trên nhưng tập xếp hạng rỗng | `NO_FEASIBLE_SINGLE_STOP` | Có thể do cắt tập Matrix, thiếu dữ liệu, đường không thông hoặc vượt tầm pin | Thông báo riêng, không bật trình lập kế hoạch nhiều điểm |
| $L>R_0+R_1$ và $q_0>q_r$ | `MULTI_STOP_REQUIRED` | Hành lang $\rho$ quanh tuyến. Trả vị trí chiếu và điểm dự phòng, không Matrix hay WSM | Cho chọn cổng tại các trạm hành lang nếu có |

Phân loại dùng dấu $\le$ trực tiếp, nên $L=R_0$ là đi thẳng và $L=R_0+R_1$ vào nhánh một điểm dừng. Dung sai $\varepsilon$ dùng ở bước kiểm tra phương án, không nới biên phân loại. Pin bằng mức dự phòng được xét trước cả trường hợp tuyến dài 0 km. Lỗi dữ liệu, hết hạn mức hoặc lỗi dịch vụ bản đồ là lỗi API, không phát sinh mode mới. [Phân loại](../../backend/src/main/java/com/smart/evcharging/backend/service/impl/StationSuggestionServiceImpl.java#L192) · [Quyền thao tác mobile](../../mobile/src/features/trips/utils/tripPlanActions.ts)

### A.6. Không gian tìm kiếm và tiền chọn

Haversine $h(A,B)$ sử dụng radian, chuẩn hóa hiệu kinh độ về khoảng tương đương ngắn và dùng bán kính Trái Đất $R_\oplus=6371{,}0088$ km:

$$
h(A,B)=2R_\oplus\arcsin\sqrt{\mathrm{clip}_{[0,1]}\left(
\sin^2\frac{\Delta\phi}{2}+\cos\phi_A\cos\phi_B\sin^2\frac{\Delta\lambda}{2}\right)}.
$$

Bounding box lấy min/max tọa độ của tâm hoặc của các đỉnh polyline. Biên vĩ độ được nới $\rho/R_\oplus$ radian và chặn ở hai cực. Biên kinh độ được nới $\rho/(R_\oplus\cos\phi_*)$ với $|\phi_*|$ là vĩ độ tuyệt đối lớn nhất của hai biên đã nới. Vùng qua kinh tuyến đổi ngày hoặc trải quá 180° dùng toàn miền kinh độ. SQL lọc trong hình chữ nhật trước, sau đó Java lọc bằng Haversine hoặc khoảng cách tới polyline. Hình chữ nhật giảm số dòng đọc nhưng chứa các điểm ngoài vùng tròn. Haversine rẻ hơn gọi mạng và không thể hiện đường một chiều, cầu, ngõ cụt hoặc đường vòng. Công thức chiếu cho hành lang nằm ở B.2.

Nhánh gần xuất phát giữ tối đa $M$ trạm theo Haversine tới $O$, rồi theo UUID. Nhánh một điểm dừng lọc thêm $h(O,s)\le R_0+\varepsilon$ và $h(s,D)\le R_1+\varepsilon$. Nếu vượt $M$, chia khoảng cách hướng tâm từ trạm gần nhất đến xa nhất thành $M$ khoảng. Mỗi khoảng có ứng viên giữ một đại diện, sau đó bổ sung đến đủ $M$. Thứ tự ưu tiên trong bước này là tổng khoảng cách địa lý thấp, có giá, công suất hiệu dụng tốt nhất cao, rồi UUID. Nhánh đi thẳng không cắt theo $M$ và không gọi Matrix. Nó có thể chiếu vị trí lên polyline để trả trường hình học, nhưng vùng lọc vẫn là hình tròn quanh đích. [Hình học](../../backend/src/main/java/com/smart/evcharging/backend/service/suggestion/CorridorFilter.java) · [Tiền chọn](../../backend/src/main/java/com/smart/evcharging/backend/service/impl/StationSuggestionServiceImpl.java#L257)

### A.7. Tương thích, quyền tiếp cận và khả thi

Gọi $V$ là tập chuẩn sạc của mẫu xe và $H_u$ là tập hãng mà nhà vận hành $u$ cho phép. Một cổng được đưa vào tập tương thích khi đồng thời thỏa:

- Trạm chưa xóa và `status='open'`. Tài khoản vận hành chưa xóa, `role='operator'` và `status='active'`.
- Chuẩn cổng thuộc $V$ và đang bật. Cổng có trạng thái `available` hoặc `occupied`. Backend kiểm tra mẫu xe có ít nhất một khai báo chuẩn trước khi tính. Số cổng `available` chỉ là thông tin trả về, không phải ưu tiên bắt buộc trong WSM.
- Nếu trạm đặt `inherit` thì lấy chính sách hồ sơ vận hành. Nhà vận hành đóng cửa loại trạm. Nếu nhà vận hành giới hạn hãng, hãng xe phải thuộc $H_u$. Chính sách hiệu lực phải là mở cho tất cả hoặc mở theo danh sách và hãng xe thuộc $H_u$. Trạng thái quyền chưa rõ không đáp ứng điều kiện này.
- Trạm nằm trong vùng tìm kiếm và tọa độ hợp lệ. Kiểm tra giờ mở cửa theo thời điểm đến chưa được thực hiện.

Sau lọc, nhánh gần xuất phát yêu cầu chặng vào có đường và $d_{\rm in}\le R_0+\varepsilon$. Nhánh một điểm dừng còn yêu cầu chặng ra có đường và $d_{\rm out}\le R_1+\varepsilon$. Nhánh đi thẳng áp dụng $L+h(s,D)\le R_0+\varepsilon$ cho trạm tùy chọn. Nhánh hành lang chưa kiểm tra chuỗi năng lượng. AC/DC chọn giới hạn công suất tương ứng của xe, còn tương thích dựa trên chuẩn cổng thực tế. Công suất hoặc giá thiếu không tự loại một cổng ở lớp tương thích. Chúng có thể loại phương án khi tiêu chí tương ứng có trọng số dương, hoặc làm bản xem trước không hợp lệ. Các cổng của một trạm được chấm riêng trước khi chọn cổng có thứ hạng cao nhất. [Truy vấn cổng](../../backend/src/main/java/com/smart/evcharging/backend/repository/StationSuggestionRepository.java#L72) · [Kiểm tra khả thi](../../backend/src/main/java/com/smart/evcharging/backend/service/suggestion/FeasibilityChecker.java#L13)

### A.8. Ba tiêu chí đánh giá

| Chế độ | Khoảng cách WSM | Thời gian WSM |
|---|---|---|
| Gần xuất phát | $d_{\rm in}$ theo đường bộ | $t_{\rm in}+t_c$ |
| Đi thẳng, gợi ý trạm quanh đích | $h(s,D)$ | Chỉ $t_c$. Với mô hình pin đến trạm, cự ly sử dụng là $L+h(s,D)$ |
| Một điểm dừng | $d_{\rm in}+d_{\rm out}$ theo hai chiều đường bộ | $t_{\rm in}+t_{\rm out}+t_c$ |
| Hành lang nhiều điểm hoặc pin thấp có đích | Không chấm WSM | Không chấm WSM |

Ở nhánh một điểm dừng, `detour_km` bằng $d_{\rm in}+d_{\rm out}-L$. Đây là chỉ số đầu ra, còn tiêu chí khoảng cách thô dùng tổng cự ly qua trạm. Với nhánh quanh đích, DTO không công bố tổng cự ly đường bộ, thời gian lái hay tổng thời gian ước tính của phương án trạm. Cự ly từ xuất phát của trạm trong nhánh đó là giá trị xấp xỉ $L+h(s,D)$.

$$
q_a=q_0-\frac{ed_{\rm in}}{B},\qquad E_a=Bq_a,\qquad
q_b=\max(q_a,q_t),\qquad
E_c=B\max(0,q_b-q_a).
$$

$$
P_{\rm eff}=\min(P_v^{\rm AC/DC},P_p),\qquad
t_c=60\frac{E_c}{P_{\rm eff}},\qquad C_s=E_cu_s.
$$

Nếu có chặng ra, SOC dự kiến tại đích là $q_b-ed_{\rm out}/B$. Hai công suất phải hữu hạn và dương. Nếu thiếu công suất hợp lệ, thời gian sạc là null. Nếu thiếu giá, chi phí là null, kể cả khi năng lượng nạp bằng 0. Giá bằng 0 được chấp nhận. Backend nhân giá bằng `BigDecimal` và chấm điểm trên giá trị chưa làm tròn của phương án. Response gợi ý làm tròn VND đến hai chữ số thập phân theo `HALF_UP`. Preview cộng chi phí từ các chặng trước khi ghi vào các cột `DECIMAL(...,2)`. Mobile định dạng tiền VND và hiển thị cự ly/thời gian tối đa một chữ số thập phân.

Mô hình sạc giả định công suất không đổi, không xét hiệu suất, đường cong sạc theo SOC, chia tải, thời gian chờ, phí phiên hoặc phụ phí. Trường chờ là null và không được cộng vào thời gian. Cổng nhanh hơn có thể đắt hơn, trạm gần hơn có thể sạc lâu hơn, và trạm rẻ hơn có thể kéo dài tuyến. [Tính năng lượng và giá](../../backend/src/main/java/com/smart/evcharging/backend/service/suggestion/FeasibilityChecker.java#L21) · [Tính tiêu chí](../../backend/src/main/java/com/smart/evcharging/backend/service/impl/StationSuggestionServiceImpl.java#L199) · [Ánh xạ response](../../backend/src/main/java/com/smart/evcharging/backend/service/impl/StationSuggestionServiceImpl.java#L304)

### A.9–A.10. Chuẩn hóa Min–Max và WSM

Gọi $\mathcal P$ là tập phương án cổng của các trạm đã qua bước khả thi và có đủ dữ liệu ở mọi tiêu chí trọng số dương. Với tiêu chí $j$ và giá trị thô $x_{ij}$:

$$
z_{ij}=
\begin{cases}
\dfrac{x_{ij}-m_j}{M_j-m_j} & M_j>m_j,\\
0 & M_j=m_j,
\end{cases}
\quad m_j=\min_{i\in\mathcal P}x_{ij},\quad M_j=\max_{i\in\mathcal P}x_{ij}.
$$

Chỉ lấy giá trị có mặt khi tính min/max. Trường thiếu với trọng số 0 giữ null và đóng góp 0. Giá trị hợp lệ được đưa về $[0,1]$, nhỏ hơn được ưu tiên cho cả ba tiêu chí. Với một phương án đủ dữ liệu, mọi tiêu chí có giá trị đều chuẩn hóa thành 0. Một trạm duy nhất có nhiều cổng vẫn có thể cho min và max khác nhau. Chuẩn hóa chạy trước khi gộp trạm và lấy Top-K, giúp kết hợp km, phút và VND. Điểm phụ thuộc tập ứng viên nên không có thang tuyệt đối dùng để so giữa hai yêu cầu.

$$
w_j=\frac{\tilde w_j}{\tilde w_d+\tilde w_t+\tilde w_c},\qquad
S_i=w_dz_{id}+w_tz_{it}+w_cz_{ic}.
$$

Trọng số đầu vào không âm, hữu hạn, tổng dương. Sắp tăng dần theo điểm, rồi thời gian thô, chi phí thô, khoảng cách thô, UUID trạm và UUID cổng. Giá trị null của khóa phụ đứng cuối. Duyệt kết quả theo thứ tự này, lấy phương án đầu tiên của mỗi trạm và dừng khi đủ $K$.

**Đối chiếu thiết kế trọng số:** thiết kế báo cáo nêu $\mathbf w=(1/3,1/3,1/3)$ như giả định cân bằng khi thiếu cơ sở thực nghiệm để ưu tiên tiêu chí. Hiện thực đang dùng $(0{,}4,0{,}3,0{,}3)$ cho API bản nháp khi không truyền `weights`. Mobile không gửi `weights` và không có điều khiển chỉnh trọng số. API vẫn nhận bộ tùy chỉnh, chẳng hạn `{"d":1,"t":1,"c":1}` sẽ được chuẩn hóa thành mỗi tiêu chí $1/3$. Tính lại hành trình sử dụng JSON trọng số đã lưu. V13 có mặc định SQL 0,4/0,3/0,3, còn luồng lưu hiện tại ghi bộ trọng số hiệu lực. Bộ trọng số bằng nhau là một lựa chọn mô hình, không có bằng chứng thực nghiệm về mức tối ưu hay sở thích cá nhân. [StationRanker](../../backend/src/main/java/com/smart/evcharging/backend/service/suggestion/StationRanker.java#L13) · [Mặc định bản nháp](../../backend/src/main/java/com/smart/evcharging/backend/service/impl/TripWorkflowServiceImpl.java#L38) · [Payload mobile](../../mobile/src/features/trips/utils/tripSuggestionInput.ts)

### A.11. VietMap và chi phí gọi ngoài

| Endpoint trong client | Đầu vào | Dữ liệu sử dụng | Chuyển đơn vị |
|---|---|---|---|
| `GET /api/route/v4` | Hai tham số `point=lat,lng`, `vehicle=car`, `points_encoded=false` | Tuyến đầu tiên `paths[0]`. Đọc mảng điểm trực tiếp hoặc hình học GeoJSON, đảo thứ tự tọa độ theo dạng dữ liệu | Mét chia 1.000, mili giây chia 60.000 |
| `GET /api/matrix/v4` | Điểm đầu tuyến ở chỉ số 0 rồi đến các trạm. `sources` và `destinations` chọn chiều, `annotation=distance` hoặc `duration` | Ma trận có hướng. Kiểm tra kích thước $1\times n$ hoặc $n\times1$. Ô thiếu chặng hợp lệ bị loại khỏi đánh giá | Mét chia 1.000, giây chia 60 |
| `GET /api/search/v4` và `GET /api/place/v4` | Tên địa điểm, rồi `refid` | Helper `resolvePlace` chọn tối đa năm ứng viên và chỉ phân giải khi có lựa chọn duy nhất | Tọa độ độ |

Hai API địa điểm ở dòng cuối tồn tại trong adapter và có test, nhưng khảo sát mã backend không thấy đường gọi từ nghiệp vụ gợi ý/lập hành trình hiện tại. Mobile phân giải đầu vào bằng tọa độ hoặc Expo Geocoding. Route/Matrix cung cấp hình học, cự ly và thời gian lái. ChargeOps tự lọc, kiểm tra pin, tính sạc và chấm điểm.

Với $n_m$ trạm vào Matrix và $g=\lceil n_m/b\rceil$, nhánh gần có $g$ đến $2g$ request Matrix, nhánh một điểm dừng có $2g$ đến $4g$ request Matrix và luôn gọi một Route cơ sở trước đó. Nếu $n_m=0$, không gọi Matrix. Các nhánh đi thẳng hoặc hành lang gọi một Route, không Matrix. Pin thấp không đích không gọi Route/Matrix. Mặc định $M=30,b=9$ cho tối đa 8 request Matrix ở nhánh gần hoặc 16 ở nhánh một điểm dừng. Mỗi chiều ưu tiên request khoảng cách và chỉ gọi request thời gian nếu response thiếu mảng thời gian. Bộ đếm Matrix là số ô được yêu cầu, từ $n_m$ đến $2n_m$ ở nhánh gần và từ $2n_m$ đến $4n_m$ ở nhánh một điểm dừng. Đây là giới hạn trong mã ở cấu hình mặc định.

Timeout kết nối 2 giây, timeout từng request 5 giây. Thiếu cấu hình dịch vụ hoặc lỗi hạn mức/không sẵn sàng ánh xạ 503, lỗi xác thực Route/Matrix 401/403/423 ánh xạ 502, timeout ánh xạ 504, phản hồi sai định dạng ánh xạ 502. Route không tìm được đường trả 422. Matrix có mã không có đường hoặc ô null được biểu diễn thành chặng không tới được. Không chuyển lỗi Route/Matrix thành phương án địa lý giả và không có retry tự động trong adapter. Nhánh gần đích là lựa chọn mô hình từ đầu, không phải fallback lỗi. [VietMapClient](../../backend/src/main/java/com/smart/evcharging/backend/service/suggestion/VietMapClient.java) · [Cấu hình](../../backend/src/main/java/com/smart/evcharging/backend/config/StationSuggestionProperties.java) · [Timeout](../../backend/src/main/java/com/smart/evcharging/backend/config/VietMapProperties.java)

### A.12. Giả mã, sơ đồ và độ phức tạp

```text
GỢI_Ý(yêu_cầu, người_lái):
  kiểm tra quyền xe hoặc hành trình, dữ liệu, trọng số, hạn mức
  tính e, R0, R1
  nếu không có đích: trả GẦN_XUẤT_PHÁT()
  lấy Route O → D và phân loại
  nếu đi thẳng: trả GẦN_ĐÍCH()
  nếu có thể một điểm: trả MỘT_ĐIỂM()
  trả HÀNH_LANG(Route, bán_kính), điểm dự phòng và tóm tắt

GẦN_XUẤT_PHÁT():
  nếu q0 ≤ qr: trả kết quả rỗng INSUFFICIENT_INITIAL_RANGE
  lọc cổng trong bounding box và vòng tròn quanh O
  giữ trạm trong tầm địa lý, lấy tối đa M trạm gần nhất
  lấy Matrix O → trạm và trả CHẤM_HẠNG(trạm, chặng vào)

GẦN_ĐÍCH():
  lọc cổng trong bounding box và vòng tròn quanh D
  giữ trạm thỏa L + Haversine(trạm,D) ≤ R0 + dung sai
  trả CHẤM_HẠNG theo cự ly quanh đích và thời gian sạc

MỘT_ĐIỂM():
  lọc quanh O với bán kính min(bán_kính, R0)
  lọc tầm địa lý cả hai hướng, tiền chọn tối đa M trạm
  lấy Matrix O → trạm và trạm → D
  kết quả ← CHẤM_HẠNG(trạm, hai chặng)
  nếu kết quả rỗng: trả NO_FEASIBLE_SINGLE_STOP
  trả SINGLE_STOP_POSSIBLE và kết quả

CHẤM_HẠNG(trạm, chặng):
  loại trạm không có đường hoặc vượt tầm năng lượng
  với từng cổng tương thích: tính pin, công suất, điện nạp, thời gian và chi phí
  loại phương án thiếu tiêu chí có trọng số dương
  chuẩn hóa Min–Max trên tập phương án còn lại
  tính WSM và sắp theo điểm cùng các khóa phụ
  giữ cổng đầu tiên mỗi trạm rồi lấy tối đa K trạm
```

```mermaid
flowchart TD
    I["Xác minh xe, đầu vào và hạn mức"] --> E["Tính tiêu thụ và tầm chạy"]
    E --> D{"Có điểm đến?"}
    D -- Không --> N{"Pin trên dự phòng?"}
    N -- Không --> Z["Pin thấp, danh sách rỗng"]
    N -- Có --> A["Vòng tròn quanh điểm đi và Matrix chiều vào"]
    D -- Có --> V["Route cơ sở và phân loại"]
    V --> B["Đi thẳng: gợi ý quanh đích"]
    V --> C["Một điểm: vòng tròn quanh điểm đi và Matrix hai chiều"]
    V --> H["Nhiều điểm hoặc pin thấp: trả trạm hành lang"]
    A --> R["Khả thi → Min–Max → WSM → Top-K"]
    B --> R
    C --> R
    R --> X["Trả kết quả hoặc thông báo không tìm được phương án"]
```

Gọi $n$ là số trạm phân biệt sau truy vấn vùng, $p$ là số dòng cổng tương thích đọc được, $\ell$ là số đoạn polyline, $p_e\le p$ là số phương án cổng được đưa vào xếp hạng. Bỏ qua chi phí thực thi SQL phụ thuộc chỉ mục và kế hoạch truy vấn, nhóm cổng và kiểm tra tọa độ tốn $O(p)$. Lọc quanh $O$ tốn $O(n)$ và sắp trạm $O(n\log n)$. Khi cần tiền chọn một điểm dừng, sắp $O(n\log n)$, việc so sánh công suất có thể quét lại các cổng của trạm. Nếu $d_{\max}$ là số cổng lớn nhất trên một trạm, cận bảo thủ là $O(n\log n\cdot d_{\max})$ cho bước này. Nhánh đi thẳng và hành lang có chi phí chiếu $O(n\ell)$, tiền xử lý polyline $O(\ell)$ và sắp $O(n\log n)$. Chuẩn hóa là $O(p_e)$, sắp WSM $O(p_e\log p_e)$. Bộ nhớ nội bộ là $O(p+n+\ell+p_e)$ cộng dữ liệu Matrix của các batch. Các lời gọi ngoài tính riêng theo A.11 và thực hiện tuần tự. Giới hạn $M$ cắt số trạm gửi Matrix, còn Top-K được áp dụng sau khi sắp và gộp trạm.

### A.13. Ví dụ tính toán gợi ý

Ví dụ giả định cho chế độ `NEARBY`. Xe có $B=60$ kWh, NEDC 300 km, chưa có tiêu thụ danh mục và giới hạn DC 120 kW. Với $\alpha=0{,}10$, $e=0{,}22$ kWh/km. Dùng $q_0=0{,}50$, $q_t=0{,}85$, $q_r=0{,}10$, $R_0=109{,}09$ km và $R_1=204{,}55$ km. Chọn bán kính 20 km và mỗi trạm có một cổng đang xét. Cự ly đường bộ lớn hơn cự ly địa lý do giả định mạng đường vòng.

| Trạm | Haversine từ $O$ (km) | Chuẩn/trạng thái | Đường bộ (km) | Lái (phút) | Công suất cổng (kW) | Giá (VND/kWh) | Kết quả lọc |
|---|---:|---|---:|---:|---:|---:|---|
| A | 8 | Tương thích, available | 30 | 30 | 60 | 3.000 | Giữ |
| B | 12 | Tương thích, occupied | 50 | 40 | 150 | 2.000 | Giữ |
| C | 17 | Tương thích, available | 70 | 55 | 100 | 1.500 | Giữ |
| D | 10 | Chuẩn không tương thích | — | — | — | — | Loại ở SQL |
| E | 14 | Tương thích, available | 115 | 90 | 100 | 2.500 | Loại sau Matrix do vượt $R_0+\varepsilon$ |

| Trạm | SOC đến | Năng lượng nạp (kWh) | $P_{\rm eff}$ (kW) | Sạc (phút) | Lái + sạc (phút) | Chi phí (VND) |
|---|---:|---:|---:|---:|---:|---:|
| A | 39,00% | 27,60 | 60 | 27,60 | 57,60 | 82.800 |
| B | 31,67% | 32,00 | 120 | 16,00 | 56,00 | 64.000 |
| C | 24,33% | 36,40 | 100 | 21,84 | 76,84 | 54.600 |

Ví dụ A có $q_a=0{,}5-30\cdot0{,}22/60=0{,}39$ và $E_c=(0{,}85-0{,}39)60=27{,}60$ kWh. Min/max lần lượt là 30/70 km, 56/76,84 phút và 54.600/82.800 VND.

| Trạm | $z_d$ | $z_t$ | $z_c$ | WSM với $1/3$ mỗi tiêu chí | Hạng | WSM với mặc định backend | Hạng |
|---|---:|---:|---:|---:|---:|---:|---:|
| A | 0 | 0,076775 | 1 | 0,358925 | 2 | 0,323033 | 2 |
| B | 0,5 | 0 | 0,333333 | 0,277778 | 1 | 0,300000 | 1 |
| C | 1 | 1 | 0 | 0,666667 | 3 | 0,700000 | 3 |

Hai bộ trọng số trùng thứ tự trong ví dụ này. Phương án B đứng đầu dù không gần nhất hoặc rẻ nhất, vì có tổng thời gian thấp nhất. Trạng thái `occupied` chưa có số liệu thời gian chờ để điều chỉnh kết quả.


## B. Phương pháp lập kế hoạch di chuyển đường dài

### B.1. Phát biểu bài toán và phân công

Với tuyến cơ sở $O\to D$ và $L>R_0+R_1$, hệ thống trả `MULTI_STOP_REQUIRED` nếu pin trên dự phòng. Người dùng xem trạm dọc tuyến, chọn từ 2 đến 5 cặp trạm–cổng và quyết định thứ tự. Backend định tuyến riêng cho từng chặng theo đúng thứ tự yêu cầu và kiểm tra xem dự trữ pin được duy trì hay không. Bản xem trước trả tuyến ghép và các đại lượng tổng hợp. Phương pháp này đánh giá một chuỗi được chỉ định, không tìm nghiệm tối ưu giữa các chuỗi, hoán vị hoặc SOC sạc khác nhau. Cận số lần sạc từ tuyến cơ sở không được dùng làm số điểm dừng bắt buộc trong API, ngoài giới hạn 2–5 áp dụng cho chế độ thủ công.

### B.2. Tuyến cơ sở, phép chiếu và hành lang

Route cung cấp dãy $\Gamma=(P_0,\ldots,P_\ell)$ và chiều dài đường bộ $L$. Hành lang có nửa bề rộng $\rho$ đo từ đường tuyến. Tính trước $G_0=0$, $G_{i+1}=G_i+h(P_i,P_{i+1})$. Với trạm $S$ và đoạn $A=P_i$, $B=P_{i+1}$, gọi $\Delta_\lambda$ là hiệu kinh độ đã chuẩn hóa và đặt $c_i=\cos((\phi_A+\phi_B+\phi_S)/3)$, với góc trong cosine đổi sang radian. Phép chiếu dùng tọa độ cục bộ lấy $A$ làm gốc:

$$
v_i=(c_i\Delta_\lambda(B,A),\phi_B-\phi_A),\qquad
u_i=(c_i\Delta_\lambda(S,A),\phi_S-\phi_A),\qquad
t_i=\mathrm{clip}_{[0,1]}\frac{u_i\cdot v_i}{v_i\cdot v_i}.
$$

Nếu $v_i\cdot v_i=0$, đặt $t_i=0$. Nội suy vĩ độ và kinh độ trên đoạn theo $t_i$ để được $Q_i$, chuẩn hóa kinh độ khi vượt biên. Chọn đoạn có $h(S,Q_i)$ nhỏ nhất. Khi bằng nhau, phép quét giữ đoạn gặp trước. Với đoạn được chọn:

$$
d_\perp=h(S,Q_i),\qquad
d_\parallel =
\begin{cases}
L\dfrac{G_i+t_i(G_{i+1}-G_i)}{G_\ell} & G_\ell>0,\\
0 & G_\ell=0 .
\end{cases}
$$

Giữ trạm khi $d_\perp\le\rho$ và sắp theo $d_\parallel$, sau đó theo UUID. $d_\parallel$ là vị trí tương đối hiệu chỉnh theo chiều dài Route, còn $d_\perp$ là khoảng cách địa lý tới đường tuyến. Các đại lượng này không cho biết có thể rẽ vào trạm ở vị trí đó hay cần lái thêm bao nhiêu. Route theo từng chặng mới cung cấp các cự ly đường bộ dùng trong preview.

Điểm chạm dự phòng dùng $x=\min(R_0,L)$. Nếu $L=0$ hoặc $x=0$ thì là đầu tuyến. Trường hợp còn lại ánh xạ sang chiều dài hình học $G_\ell x/L$, tìm đoạn đầu tiên có độ dài dương chứa vị trí đó rồi nội suy. Nếu hình học dài bằng 0 mà $L>0$, backend coi phản hồi bản đồ không hợp lệ. Độ dài hình học khác chiều dài Route do độ chi tiết polyline và mô hình khoảng cách. [CorridorFilter](../../backend/src/main/java/com/smart/evcharging/backend/service/suggestion/CorridorFilter.java) · [Tạo danh sách hành lang](../../backend/src/main/java/com/smart/evcharging/backend/service/impl/StationSuggestionServiceImpl.java#L82)

### B.3. Chọn và sắp thứ tự điểm dừng

Mobile chỉ mở bộ chọn ở mode `MULTI_STOP_REQUIRED`. Người dùng mở trạm, chọn cổng tương thích, thêm vào cuối danh sách, đổi thứ tự bằng nút lên/xuống hoặc xóa. Trạm đã có trong danh sách bị ẩn khỏi bộ chọn. Thay đổi lựa chọn xóa preview cũ trên giao diện và cần tạo preview mới. Điều kiện UI để preview là có điểm đến và từ hai điểm dừng. DTO backend chặn quá năm điểm.

Backend kiểm tra source và mode rồi truy vấn lại từng cổng bằng cùng điều kiện tương thích và quyền tiếp cận. Trạm của cổng phải khớp `station_id` được gửi. Truy vấn preview truyền bounding box toàn miền cùng ID cổng. Với source `manual`, Java hiện tại không kiểm tra trạm thuộc danh sách hành lang trước đó và không cấm trùng ID trạm. Đây là khác biệt giữa giới hạn giao diện và hợp đồng kiểm tra backend. Mỗi chặng được lấy Route với đúng thứ tự payload, không sắp lại theo vị trí chiếu. Ở source `suggested`, backend chỉ chấp nhận không điểm dừng cho mode đi thẳng, hoặc đúng cổng được gợi ý trong kết quả một điểm dừng. [TripRecommendations](../../mobile/src/features/trips/components/TripRecommendations.tsx) · [TripPlanRequest](../../backend/src/main/java/com/smart/evcharging/backend/dto/request/TripPlanRequest.java) · [Kiểm tra preview](../../backend/src/main/java/com/smart/evcharging/backend/service/impl/TripWorkflowServiceImpl.java#L120)

### B.4. Mô hình khả thi qua nhiều chặng

Cho chuỗi $X_0=O,X_1,\ldots,X_m,X_{m+1}=D$. Với mỗi chặng $i$, Route trả $(d_i,t_i,\Gamma_i)$ cho chiều $X_{i-1}\to X_i$. Đặt $q_0^+=q_0$. Pin khi đến và điều kiện chấp nhận là:

$$
E_i^{\rm dùng}=ed_i,\qquad
\hat q_i^-=q_{i-1}^+-\frac{ed_i}{B},\qquad
\hat q_i^-+\frac{\varepsilon e}{B}\ge q_r.
$$

Tương đương $d_i\le (q_{i-1}^+-q_r)B/e+\varepsilon$. Nếu điều kiện đúng, preview dùng $q_i^-=\max(0,\hat q_i^-)$. Tại điểm sạc $i\le m$:

$$
E_i^-=Bq_i^-,\quad q_i^+=\max(q_i^-,q_t),\quad
E_i^{\rm nạp}=B(q_i^+-q_i^-),\quad
R_i^{\rm tiếp}=\max\left(0,\frac{(q_i^+-q_r)B}{e}\right).
$$

$P_{{\rm eff},i}$, $t_{{\rm sạc},i}$ và $C_i$ theo công thức A.8. SOC sau sạc được truyền nguyên sang đầu chặng kế. Với chặng cuối chỉ tính pin khi đến. Preview thành công khi mọi chặng có tuyến, các bất đẳng thức pin đều đạt, các cổng vẫn hợp lệ và đủ công suất cùng giá. Một chặng vi phạm năng lượng làm dừng xử lý với `TRIP_PLAN_INVALID` HTTP 422. Mobile hiển thị thông báo phương án không hợp lệ, chưa chỉ rõ chỉ số chặng hỏng trong payload lỗi. Lỗi Route thuộc nhóm lỗi bản đồ và có thể xảy ra trước bước kiểm tra pin. [Tính từng chặng](../../backend/src/main/java/com/smart/evcharging/backend/service/impl/TripWorkflowServiceImpl.java#L52)

### B.5. Chỉ số tổng hợp

$$
D_{\rm tổng}=\sum_{i=1}^{m+1}d_i,\quad
T_{\rm lái}=\sum_{i=1}^{m+1}t_i,\quad
T_{\rm sạc}=\sum_{i=1}^{m}t_{{\rm sạc},i},\quad
T_{\rm ước\ tính}=T_{\rm lái}+T_{\rm sạc}.
$$

$$
E_{\rm nạp,tổng}=\sum_{i=1}^{m}E_i^{\rm nạp},\qquad
C_{\rm tổng}=\sum_{i=1}^{m}C_i,\qquad q_D=q_{m+1}^-.
$$

Hình học preview nối danh sách điểm của các tuyến chặng theo thứ tự, gồm cả các điểm nối có thể trùng. VietMap cung cấp ước lượng cự ly và thời gian lái theo tuyến. Điện nạp, thời gian sạc, giá và SOC đích là kết quả mô hình. Preview không có số liệu chờ. Bản lưu đặt tổng thời gian chờ null nếu có điểm sạc và chờ từng điểm là null. SQL có nhánh ghi tổng chờ 0 cho danh sách rỗng, nhưng luồng lưu công khai hiện chỉ chấp nhận preview thủ công có từ hai điểm.

Response preview gồm `plan_id`, `source`, `polyline`, `distance_km`, `driving_minutes`, `charging_minutes`, `estimated_minutes`, `energy_kwh`, `cost_vnd`, `destination_soc` và `stops`. Mỗi stop trả `station_id`, `connector_id`, `station_name`, `distance_km`, `driving_minutes`, `arrival_soc`, `departure_soc`, `energy_kwh`, `power_kw`, `charging_minutes`, `price_per_kwh` và `cost_vnd`. Hai trường cự ly và thời gian tại stop tính từ điểm trước. [TripWorkflowResponse](../../backend/src/main/java/com/smart/evcharging/backend/dto/response/TripWorkflowResponse.java)

### B.6. Xem trước, xác nhận lưu và truy xuất

1. API gợi ý tạo `suggestion_id`. Nếu có điểm đến, backend lưu input và kết quả theo email trong cache tiến trình. Gợi ý thường và tính lại hành trình không ghi bảng hành trình. Hạn mức thành viên vẫn có thể được cập nhật trong luồng gợi ý.
2. `POST /api/v1/trips/preview` nhận `suggestion_id`, `source` và danh sách cặp trạm–cổng. Cache kiểm tra chủ sở hữu và hạn dùng. Backend kiểm tra từng chặng, tạo `plan_id`, lưu bản xem trước cùng thông tin gợi ý trong cache thứ hai và trả toàn bộ chỉ số.
3. `POST /api/v1/trips` chỉ nhận `plan_id`. Backend kiểm tra cache, chủ sở hữu, source `manual` và mode ban đầu `MULTI_STOP_REQUIRED`. Khi lưu, backend **không định tuyến lại** hoặc tính lại khả thi. Repository xác minh và khóa chia sẻ tài khoản và xe cá nhân còn hợp lệ, xe thuộc chủ tài khoản và đúng mẫu xe của bản tính, rồi lưu snapshot từ preview. Hai cache có TTL 10 phút và tối đa 256 mục mỗi cache, có thể mất khi restart hoặc khi đầy. ID không còn hiệu lực hoặc không thuộc người gọi trả 404.
4. Một transaction tạo một hành trình, một phương án và các điểm dừng. Đồng bộ trên đối tượng preview giữ kết quả lần lưu đầu để trả lại cùng ID khi gửi lại cùng `plan_id` trong vòng đời cache. API thành công trả HTTP 201 với `trip_id` và `route_plan_id`.
5. Mobile truy xuất thư viện qua `GET /api/v1/saved-trips`. Controller hiện công bố phân trang và `keyword`. Service lọc theo chủ tài khoản, trạng thái `saved` và chưa xóa mềm. Service cũng có truy vấn chi tiết tóm tắt theo ID và các bộ lọc riêng cho điểm đi, điểm đến, ngày lưu, nhưng controller này không công bố chúng. Màn hình thư viện hiện đọc danh sách tóm tắt. API gợi ý theo ID có thể tính lại từ tham số hành trình đã lưu.

| Bảng | Dữ liệu được ghi trong luồng lưu |
|---|---|
| `trips` | Chủ tài khoản, mẫu xe, xe cá nhân, điểm đi/đến, SOC đầu/mục tiêu/dự phòng, trọng số hiệu lực, bán kính, trạng thái `saved` |
| `route_plans` | FK `trip_id`, ID preview, source, số điểm dừng, tổng cự ly/thời gian/điện nạp/chi phí, hình học JSONB. Hạng và WSM null với phương án thủ công |
| `route_stops` | FK đến phương án, trạm và cổng, thứ tự từ 1, cự ly và thời gian chặng đến, SOC đến/rời, năng lượng, công suất, thời gian sạc, giá snapshot và chi phí |

Schema cho phép `trips 1–N route_plans 1–N route_stops`. Cặp `(route_plan_id, sequence)` duy nhất. Hai FK độc lập lưu trạm và cổng tại điểm dừng. Việc kiểm tra cổng thuộc trạm được thực hiện trong preview. V14 thêm `user_vehicle_id` tùy chọn, `reserve_soc`, hình học và cho phép thời gian chờ null. V15 đổi tên sang `search_radius_km`. V16 bỏ FK hãng trực tiếp của trạm. Cấu trúc thời gian chờ, `traffic_snapshot`, `price_snapshot` tổng hợp và các cột bổ sung của phương án không đồng nghĩa đã có logic ghi hoặc xử lý tất cả. Đơn giá snapshot đang được ghi tại `route_stops.price_per_kwh_snapshot`. SOC ở đích được trả trong preview, không có cột riêng được ghi trong `route_plans`. [TripPreviewCache](../../backend/src/main/java/com/smart/evcharging/backend/service/impl/TripPreviewCache.java) · [SavedTripRepository](../../backend/src/main/java/com/smart/evcharging/backend/repository/SavedTripRepository.java) · [DriverLibraryService](../../backend/src/main/java/com/smart/evcharging/backend/service/DriverLibraryService.java) · [SavedTripsScreen](../../mobile/src/features/trips/screens/SavedTripsScreen.tsx) · [Migration](../../backend/src/main/resources/db/migration)

### B.7. Giả mã và sơ đồ

```text
HÀNH_LANG(tuyến G, bán_kính):
  truy vấn cổng tương thích trong bounding box của G
  nhóm cổng theo trạm
  chiếu mỗi trạm lên đoạn gần nhất của G
  giữ trạm có khoảng cách tới tuyến ≤ bán_kính
  sắp theo vị trí dọc tuyến rồi UUID, trả toàn bộ danh sách

XEM_TRƯỚC(người_lái, suggestion_id, source, stops):
  đọc gợi ý thuộc người_lái và kiểm tra source với mode
  previous ← điểm đi, soc ← SOC đầu
  tổng_km, tổng_lái, tổng_sạc, tổng_nạp, tổng_giá ← 0
  với mỗi stop theo thứ tự đã gửi:
    đọc cổng còn hợp lệ và kiểm tra cổng thuộc trạm
    lấy Route previous → stop
    nếu pin khi đến thấp hơn dự phòng ngoài dung sai: báo lỗi
    tính SOC rời, điện nạp, công suất, thời gian sạc và chi phí
    nếu thiếu công suất hợp lệ hoặc giá: báo lỗi
    cộng chỉ số vào tổng và ghép hình học
    previous ← stop, soc ← SOC rời
  lấy Route previous → đích, kiểm tra pin và cộng chặng cuối
  lưu preview theo chủ sở hữu, trả plan_id và chỉ số

LƯU(người_lái, plan_id):
  đọc preview thuộc người_lái
  yêu cầu preview thủ công của chế độ nhiều điểm
  nếu đã lưu preview này: trả ID cũ
  trong một transaction:
    kiểm tra lại tài khoản, xe và mẫu xe
    ghi trip, plan và stops theo thứ tự từ snapshot
  trả trip_id và route_plan_id
```

```mermaid
flowchart TD
    A["Route cơ sở và danh sách trạm hành lang"] --> B["Người lái chọn cổng và thứ tự 2–5 trạm"]
    B --> C["Kiểm tra ID gợi ý, chủ sở hữu và chế độ"]
    C --> D["Truy vấn lại cổng và lấy Route từng chặng"]
    D --> E{"Mọi chặng đạt dự phòng và đủ dữ liệu sạc?"}
    E -- Không --> F["Báo lỗi, người lái chỉnh điểm dừng"]
    F --> B
    E -- Có --> G["Tạo bản xem trước và plan_id"]
    G --> H["Người lái xác nhận lưu"]
    H --> I["Kiểm tra chủ sở hữu, xe và yêu cầu lưu"]
    I --> J["Ghi hành trình, phương án và điểm dừng"]
```

Với $n$ trạm và $\ell$ đoạn, lọc hành lang sau truy vấn là $O(p+n\ell+n\log n)$ thời gian và $O(p+n+\ell)$ bộ nhớ. Với $m$ điểm dừng, preview thực hiện $m$ lượt đọc cổng và $m+1$ lời gọi Route tuần tự nếu thành công, tức 3–6 lời gọi cho preview thủ công. Nếu tổng số điểm hình học trả về là $g_p$, tính nội bộ và ghép hình học dùng $O(m+g_p)$ thời gian và bộ nhớ, ngoài chi phí DB và mạng. Lưu không gọi VietMap. Số dòng nghiệp vụ ghi là $m+2$, chưa kể chi phí kiểm tra, chỉ mục và độ dài JSON polyline. Các thao tác cache có quét hạn dùng khi thêm bản ghi, với dung lượng tối đa cố định.

### B.8. Ví dụ hành trình nhiều điểm dừng

Dùng xe giả định ở A.13. Giả sử tuyến trực tiếp $L=390$ km, lớn hơn $R_0+R_1=313{,}64$ km. Hệ thống trả mode nhiều điểm và cận lý thuyết $\lceil(390-109{,}09)/204{,}55\rceil=2$. Người dùng chọn A và C theo thứ tự. Các số chặng dưới đây là dữ liệu Route giả định. Tại A dùng 60 kW và 3.000 VND/kWh, tại C dùng 100 kW và 1.500 VND/kWh.

| Chặng | Điểm xuất phát | Điểm đến | Khoảng cách | Năng lượng tiêu thụ | SOC xuất phát | SOC đến | Năng lượng bổ sung | SOC sau sạc | Thời gian sạc | Chi phí sạc | Khả thi |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| 1 | O | A | 90 km | 19,80 kWh | 50,00% | 17,00% | 40,80 kWh | 85,00% | 40,80 phút | 122.400 VND | Có |
| 2 | A | C | 170 km | 37,40 kWh | 85,00% | 22,67% | 37,40 kWh | 85,00% | 22,44 phút | 56.100 VND | Có |
| 3 | C | D | 150 km | 33,00 kWh | 85,00% | 30,00% | 0 kWh | — | 0 phút | 0 VND | Có |

Tổng cự ly **410 km**, tiêu thụ **90,20 kWh**, điện nạp **78,20 kWh**, chi phí **178.500 VND**, pin đích **30%**. Nếu thời gian lái 90, 150 và 130 phút, tổng lái là 370 phút, tổng sạc 63,24 phút và tổng ước tính **433,24 phút**. Kiểm tra cân bằng năng lượng $30+78{,}20-90{,}20=18$ kWh, đúng bằng 30% của 60 kWh.

**Ví dụ không khả thi.** Nếu đổi chặng A–C thành 210 km, khởi hành tại A với 85% thì năng lượng dùng là $46{,}20$ kWh. Chỉ còn $51-46{,}20=4{,}80$ kWh, tương đương SOC 8%, dưới dự phòng 10%. Mức hụt 2 điểm phần trăm lớn hơn dung sai SOC $0{,}001\cdot0{,}22/60$. Preview dừng tại chặng này và không tính chặng đến đích.

## C. Đánh giá phương pháp và cơ sở lựa chọn

| Quyết định | Bằng chứng trong dự án | Nhận định kỹ thuật |
|---|---|---|
| Tiêu thụ tuyến tính với hệ số điều chỉnh | Cấu hình và `RangeCalculator` ghi rõ fallback NEDC và hệ số | Tính được từ ít dữ liệu và dễ tái lập. Một hệ số cố định không đại diện được mọi tuyến hoặc phương tiện |
| SOC dự phòng | DTO, cấu hình và điều kiện preview dùng riêng $q_r$ | Đặt ngưỡng an toàn có thể giải thích. Hệ số chỉnh tiêu thụ và SOC dự phòng có thể tích lũy mức bảo thủ |
| Haversine trước Matrix | Service lọc vòng tròn, lọc tầm địa lý và giới hạn Matrix | Giảm tải DB/API và thời gian chờ. Tiền chọn, bán kính và giới hạn số trạm có thể bỏ qua phương án tốt ngoài tập xét |
| Min–Max và WSM | `StationRanker` cùng tài liệu API mô tả công thức và tie-break | Dễ giải thích, trộn được đơn vị khác nhau. Nhạy với ứng viên cực trị và trọng số, điểm chỉ có ý nghĩa tương đối |
| Trọng số bằng nhau | Yêu cầu thiết kế báo cáo nêu cân bằng. Code và tài liệu API dùng 0,4/0,3/0,3 mặc định | 1/3 cho mỗi tiêu chí là giả định minh bạch khi thiếu bằng chứng thực nghiệm. Có thể so độ nhạy với bộ mặc định bằng dữ liệu chung |
| Chuỗi nhiều điểm chọn thủ công | UI và API kiểm tra chuỗi do người dùng gửi | Giới hạn công việc vào kiểm chứng một tuyến và giữ quyền quyết định ở người lái. Không có bằng chứng repository giải thích động cơ lựa chọn ngoài phạm vi tính năng đã ghi |
| Công suất không đổi, chờ chưa xác định | DTO và tài liệu cho biết chờ null, công suất hiệu dụng lấy min | Sạc thực tế chịu ảnh hưởng của SOC, nhiệt độ, tình trạng cổng và chia tải. Đường vòng, giờ tiếp cận, giá điện hoặc ùn tắc có thể làm kết quả khác ước tính |

Hướng nghiên cứu có thể đánh giá gồm hiệu chỉnh tiêu thụ bằng dữ liệu tuyến thực, mô hình sạc theo từng đoạn SOC, cập nhật độ khả dụng và thời gian chờ có nguồn xác minh, phân tích độ nhạy trọng số, và tìm đường có ràng buộc tài nguyên trên đồ thị trạm cho bài toán nhiều điểm. Khi so sánh, cần cố định bộ tuyến và xe, ghi điều kiện giá và công suất, rồi báo cáo tỷ lệ tìm được phương án khả thi, sai số SOC/thời gian, chi phí và số lượt gọi API. Đây là các hướng đánh giá, chưa phải chức năng hiện thực. [Tài liệu gợi ý](../station-suggestion.md) · [Đặc tả](../srs.md)

## D. Truy vết và kiểm tra nhất quán

| Nội dung kỹ thuật | Công thức/quy tắc | Tệp | Class/Method | Dòng liên quan | Trạng thái |
|---|---|---|---|---|---|
| Điều phối API mobile | `suggestions/stations`, `trips/preview`, `trips` | [TripWorkflowController.java](../../backend/src/main/java/com/smart/evcharging/backend/controller/TripWorkflowController.java#L19) | `suggest`, `preview`, `save` | 19–33 | Đã hiện thực đầy đủ |
| Tính lại theo chuyến | Đọc chuyến thuộc tài khoản và dùng lõi chung | [StationSuggestionServiceImpl.java](../../backend/src/main/java/com/smart/evcharging/backend/service/impl/StationSuggestionServiceImpl.java#L42) | `suggest` | 42–45 | Đã hiện thực đầy đủ |
| Đổi đơn vị SOC | Phần trăm chia 100 khi gửi | [tripSuggestionInput.ts](../../mobile/src/features/trips/utils/tripSuggestionInput.ts#L7) | `toSuggestionInput` | 7–23 | Đã hiện thực đầy đủ |
| Quyền và tương thích | Chuẩn xe, cổng, chính sách nhà vận hành | [StationSuggestionRepository.java](../../backend/src/main/java/com/smart/evcharging/backend/repository/StationSuggestionRepository.java#L72) | `ports` | 72–111 | Đã hiện thực đầy đủ với quy tắc hiện tại |
| Năng lượng | $e=e_0(1+\alpha)$, $R_0,R_1$ | [RangeCalculator.java](../../backend/src/main/java/com/smart/evcharging/backend/service/suggestion/RangeCalculator.java#L10) | `calculate` | 10–27 | Đã hiện thực đầy đủ mô hình tuyến tính |
| Phân loại và đánh giá | Biên $R_0$ và $R_0+R_1$, Matrix có hướng | [StationSuggestionServiceImpl.java](../../backend/src/main/java/com/smart/evcharging/backend/service/impl/StationSuggestionServiceImpl.java#L192) | `classify`, `evaluate` | 192–254 | Đã hiện thực đầy đủ |
| Hình học tuyến | Haversine, phép chiếu đoạn, nội suy dự phòng | [CorridorFilter.java](../../backend/src/main/java/com/smart/evcharging/backend/service/suggestion/CorridorFilter.java#L27) | `bounds`, `project`, `reservePoint`, `distance` | 27–86 | Đã hiện thực đầy đủ |
| Sạc và giá | $P_{\rm eff}=\min(P_v,P_p)$, $t_c=60E_c/P_{\rm eff}$ | [FeasibilityChecker.java](../../backend/src/main/java/com/smart/evcharging/backend/service/suggestion/FeasibilityChecker.java#L13) | `evaluate`, `charge` | 13–33 | Đã hiện thực một phần so với mô hình vận hành thực tế |
| Min–Max và WSM | Chuẩn hóa, sắp điểm, gộp trạm, Top-K | [StationRanker.java](../../backend/src/main/java/com/smart/evcharging/backend/service/suggestion/StationRanker.java#L13) | `normalized`, `eligible`, `rank` | 13–61 | Đã hiện thực đầy đủ |
| Trọng số mặc định bằng nhau | Có thể gửi 1/1/1 qua API | [TripWorkflowServiceImpl.java](../../backend/src/main/java/com/smart/evcharging/backend/service/impl/TripWorkflowServiceImpl.java#L38) | `suggest` | 38–47 | Chưa hiện thực làm mặc định, API hỗ trợ bộ tùy chỉnh |
| Định tuyến ngoài | Chuyển đơn vị và Matrix theo batch | [VietMapClient.java](../../backend/src/main/java/com/smart/evcharging/backend/service/suggestion/VietMapClient.java#L97) | `route`, `matrix`, `direction`, `get` | 97–174, 176–209 | Đã hiện thực đầy đủ |
| Nhiều điểm | Truyền SOC qua từng chặng, quyền cổng, snapshot | [TripWorkflowServiceImpl.java](../../backend/src/main/java/com/smart/evcharging/backend/service/impl/TripWorkflowServiceImpl.java#L52) | `preview`, `save`, `checkedArrival` | 52–134 | Đã hiện thực đầy đủ cho chuỗi thủ công |
| Trì hoãn do chờ | Có cột nhưng thời gian chưa có nguồn | [SavedTripRepository.java](../../backend/src/main/java/com/smart/evcharging/backend/repository/SavedTripRepository.java#L39) | `save` | 39–61 | Có cấu trúc dữ liệu nhưng chưa sử dụng để tính |
| Tối ưu tự động chuỗi trạm | Trình chọn thủ công, backend kiểm tra thứ tự gửi | [TripWorkflowServiceImpl.java](../../backend/src/main/java/com/smart/evcharging/backend/service/impl/TripWorkflowServiceImpl.java#L52) | `preview` | 52–92 | Chưa hiện thực |
| Schema runtime | Lịch sử migration thật, dữ liệu trạm đang chạy | [Flyway migrations](../../backend/src/main/resources/db/migration) | PostgreSQL | V1–V20 trong repo | Không đủ thông tin để xác nhận database đang chạy |

### Sai lệch cần lưu ý khi viết báo cáo

1. **Trọng số.** Mặc định mobile khi gọi backend là 0,4/0,3/0,3 do mobile bỏ trường trọng số. Thiết kế 1/3 cần ghi là giả định phân tích hoặc bộ trọng số tùy chỉnh.
2. **Tầm hoạt động và bán kính.** Bốn bán kính hợp lệ được áp dụng tại luồng bản nháp và mobile. API tính lại dùng dữ liệu lịch sử và kiểm tra bán kính dương, có thể đọc giá trị ngoài bốn lựa chọn. Schema dùng tên cột V15, còn DTO nội bộ và tài liệu có thể dùng thuật ngữ hành lang tương ứng với từng mode.
3. **Hành lang và UI.** API trả điểm dự phòng, vị trí chiếu, cận số điểm sạc và trạm hành lang. Bản native vẽ polyline và hai đầu tuyến, rồi trình bày danh sách ở phần kết quả. Bản web mặc định trả về null cho thành phần bản đồ. Màn hình chưa vẽ hành lang hoặc điểm dự phòng. Khi pin thấp có đích, cờ thủ công của response có thể true, nhưng bộ chọn mobile và backend preview chỉ cho chế độ nhiều điểm.
4. **Giới hạn kiểm tra.** Mobile loại trùng trạm và chỉ cho chọn danh sách hành lang. Backend kiểm tra lại tương thích và từng chặng nhưng không áp dụng hai giới hạn này cho yêu cầu thủ công gửi trực tiếp.
5. **Xếp hạng so với preview.** Một điểm dừng xếp hạng theo Matrix. Preview gọi Route từng chặng nên có thể cho cự ly, thời gian và tính khả thi khác. Backend chấp nhận preview đi thẳng và một điểm dừng, nhưng chỉ lưu phương án thủ công nhiều điểm.
6. **Cột lưu và mô hình thực tế.** Thời gian chờ chưa tính, điểm WSM không được lưu cho phương án thủ công và dữ liệu giá dùng snapshot từng điểm. Tài liệu API ghi mỗi phép tính dùng một Route trong phần cấu hình. Nhánh không có đích là ngoại lệ thể hiện rõ trong mã.
7. **Đọc trạm từ schema cuối.** V4 bỏ số lượng gộp ở cổng, V5 chuyển giá sang trạm, V12 thêm chuẩn xe và thông số công suất, V16 bỏ `stations.brand_id`. Quan hệ hãng dùng cho chính sách tiếp cận đi qua hãng mẫu xe và danh sách hãng được phép. Các Entity `VehicleInfo`, `UserVehicle`, `Station` và `Connector` hỗ trợ mô hình này. Truy vấn gợi ý và lưu hành trình kết hợp JPA và JDBC.

### Bằng chứng từ kiểm thử có sẵn

- `SuggestionAlgorithmsTest` kiểm tra ưu tiên mức tiêu thụ danh mục, fallback NEDC, tầm chạy, biên phân loại, phép chiếu có điểm trùng, công suất hiệu dụng và chuẩn hóa trước khi lấy Top-K. [Test thuật toán](../../backend/src/test/java/com/smart/evcharging/backend/service/suggestion/SuggestionAlgorithmsTest.java)
- `StationSuggestionServiceTest` kiểm tra nhánh gần chỉ gọi Matrix chiều vào, nhánh gần đích không dùng Matrix, kiểm tra hai chiều khi một điểm dừng, kết quả rỗng sau cắt tập, tiêu chí thiếu, biên bán kính và truyền lỗi provider. [Test service](../../backend/src/test/java/com/smart/evcharging/backend/service/suggestion/StationSuggestionServiceTest.java)
- `VietMapClientTest` kiểm tra thứ tự tọa độ, đơn vị, chiều Matrix, bổ sung thời gian và phân loại lỗi bằng phản hồi giả lập. [Test tích hợp adapter](../../backend/src/test/java/com/smart/evcharging/backend/service/suggestion/VietMapClientTest.java)
- `AuthIntegrationTests` chứa luồng gợi ý–preview–lưu, phản hồi với chủ tài khoản khác, từ chối lưu trực tiếp hoặc một điểm, lỗi khi chặng không khả thi, lưu đúng thứ tự và không tạo trùng khi gửi lại. `trip-workflow.test.cjs` kiểm tra khôi phục nháp, đổi SOC, kiểm tra response, phân tách suggest/preview/save và mở quyền thao tác theo mode. [Integration test](../../backend/src/test/java/com/smart/evcharging/backend/AuthIntegrationTests.java#L338) · [Test mobile](../../mobile/scripts/trip-workflow.test.cjs)

## E. Bố cục đề xuất cho báo cáo

### 4.2.2. Thiết kế thuật toán gợi ý trạm sạc

1. Phát biểu bài toán và phân biệt với tra cứu trạm.
2. Biến đầu vào, đơn vị SOC và nguồn dữ liệu.
3. Tiêu thụ điều chỉnh, năng lượng dự phòng và tầm chạy khả dụng.
4. Bảng phân loại chế độ, vùng tìm kiếm và phép kiểm chứng đường bộ.
5. Tương thích cổng, ước tính khoảng cách, thời gian và chi phí.
6. Chuẩn hóa Min–Max, WSM, thứ tự xử lý điểm bằng nhau và Top-K. Tách bộ trọng số triển khai khỏi kịch bản thử nghiệm trọng số đều.
7. Giả mã, lưu đồ, ví dụ và giới hạn hiệu năng.

### 4.2.3. Thiết kế phương pháp lập kế hoạch di chuyển đường dài

1. Điều kiện chuyển chế độ và trách nhiệm của người lái/backend.
2. Tuyến VietMap, dải hành lang và điểm chạm dự phòng.
3. Lựa chọn và sắp thứ tự trạm, cổng.
4. Mô hình truyền SOC theo chặng và điều kiện khả thi.
5. Tổng hợp chỉ số, xem trước, xác nhận lưu và liên kết với ERD mục 4.2.1.
6. Giả mã, lưu đồ và ví dụ đối chứng khả thi/không khả thi.

