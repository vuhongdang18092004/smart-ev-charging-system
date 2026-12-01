# ChargeOps AI Support — Phase 5

Phase 5 tái sử dụng AI Chat, các endpoint JWT dành cho DRIVER, vòng lặp Gemini Function Calling, SSE, cancellation và action điều hướng hiện có. Các công cụ chỉ đọc dữ liệu. Các thao tác thay đổi yêu thích, xe cá nhân và hành trình vẫn đi qua xác nhận riêng của Phase 4.

## Công cụ và hợp đồng

Tên thuộc tính dưới đây là tên gửi qua Function Calling. Các trường SOC là số từ 0 đến 1. Trường giá dùng VND/kWh, công suất dùng kW. Công cụ trả đối tượng có `status`, kèm trường dữ liệu của kết quả nếu tính được. Khi thiếu dữ liệu hoặc kết quả không duy nhất, trợ lý cần hỏi lại.

| Công cụ | Input | Output chính |
| --- | --- | --- |
| `get_vehicle_model_details` | Tham chiếu xe | Tên hãng, `model_and_version`, `catalog_battery_kwh`, `range_nedc_km`, `consumption_kwh_per_km`, `consumption_source`, `ac_max_power_kw`, `dc_max_power_kw`, `charging_standards` gồm mã và AC/DC |
| `compare_vehicle_models` | `vehicle_names`, từ 2 đến 3 mục | `vehicles` gồm các kết quả tra cứu. Tầm hoạt động được ghi rõ là NEDC |
| `check_vehicle_station_compatibility` | Tham chiếu xe và trạm | Tên trạm, tên xe, `station_operational`, `brand_access_allowed`, `technically_compatible`, số cổng tương thích, số cổng tương thích ghi nhận khả dụng, chuẩn cổng, `result`, `data_limitations`. Có thể mở chi tiết trạm từ action đã xác minh |
| `estimate_charging_cost` | Tham chiếu xe, `initial_soc`, `target_soc`, giá giả định `price_vnd_per_kwh` hoặc tham chiếu trạm | Dung lượng pin, SOC, `energy_required_kwh`, `price_vnd_per_kwh`, `price_source`, `estimated_cost_vnd`, `currency`, giới hạn. Khi thiếu giá chỉ trả năng lượng và `PRICE_MISSING` |
| `estimate_charging_time` | Tham chiếu xe, `initial_soc`, `target_soc`, cổng giả định với `charging_type` và `connector_power_kw` hoặc tham chiếu trạm, có thể chỉ định `connector_code` hoặc `connector_standard` | `energy_required_kwh`, loại sạc, công suất cổng và giới hạn xe, `effective_power_kw`, `ideal_minutes`, giới hạn. Trả `CHOOSE_CONNECTOR` và các lựa chọn khi các cổng phù hợp có loại/công suất khác nhau |
| `estimate_remaining_range` | Tham chiếu xe, `current_soc`, `reserve_soc` tùy chọn | Dung lượng pin, nguồn mức tiêu thụ, `estimated_range_km` và `estimated_range_after_reserve_km` nếu có dự phòng, giới hạn |

Tham chiếu xe gồm `vehicle_name` và `brand` tùy chọn, `own_vehicle` hoặc `nickname`, hay `result_number` từ kết quả tra cứu đã xác minh. Phiên bản nằm trong tên mẫu xe của danh mục. `previous_vehicle` dùng lại tham chiếu từ cùng hội thoại, có kiểm tra lại chủ sở hữu và tình trạng bản ghi. Khi có nhiều kết quả, yêu cầu tên hoặc phiên bản cụ thể. Tool chỉ nhận vị trí theo thứ tự trong kết quả cũ hay tham chiếu đã được Backend lưu, và chỉ trả thông số cho Gemini. Tham chiếu trạm là `station_name` hoặc `previous_station`. Với phép tính tiếp nối rõ ràng, `previous_vehicle` cùng `previous_calculation` dùng lại SOC, giá giả định, loại sạc và công suất mà người dùng đã cung cấp, tùy loại phép tính và dữ liệu hiện có. Tham chiếu và dữ liệu tính tiếp nối nằm trong JSONB metadata hiện có. Đổi xe sẽ bỏ các giá trị tính toán cũ. SOC là thông tin trong hội thoại, không phải telemetry.

## Tương thích và giả định tính toán

- Trạm mở và đơn vị vận hành hoạt động được xét riêng với quyền thương hiệu. Chính sách `inherit` lấy chính sách operator. Trạm không thể nới hạn chế thương hiệu của operator. Chuẩn cổng và trạng thái khả dụng được kiểm tra trên cùng cổng. Giá trị thiếu có thể trả `UNKNOWN` hoặc trường null.
- Năng lượng bổ sung vào pin bằng dung lượng danh mục nhân chênh lệch SOC. Chi phí bằng năng lượng nhân giá VND/kWh từ trạm hoặc giá giả định của tài xế. Ví dụ 60 kWh, 20–80%, 4.000 VND/kWh cho 36 kWh và 144.000 VND. Kết quả chưa tính hao hụt, phụ phí và phần năng lượng tính tại đồng hồ.
- Thời gian lý tưởng theo công suất không đổi bằng năng lượng chia cho giá trị nhỏ hơn giữa công suất định mức cổng và công suất tối đa AC/DC của xe, nhân 60. Với cổng 120 kW và xe giới hạn 60 kW, 36 kWh mất 36 phút lý tưởng. Kết quả chưa tính thời gian chờ, nhiệt độ, đường cong sạc và chia sẻ công suất. Khi người dùng chỉ cung cấp AC/DC và kW, kết quả là giả định cho một cổng phù hợp.
- Quãng đường ước tính bằng năng lượng pin khả dụng cho phép tính chia mức tiêu thụ. Ưu tiên mức tiêu thụ danh mục. Khi thiếu, dùng dung lượng pin chia tầm hoạt động NEDC nếu cả hai hợp lệ và gắn nhãn `ESTIMATED_FROM_NEDC`. Dự phòng lớn hơn hoặc bằng SOC hiện tại cho quãng đường sử dụng bằng 0. Đây là phép tính vật lý cơ sở bằng BigDecimal. Hệ số hiệu chỉnh của thuật toán gợi ý không nằm trong kết quả này. Quãng đường thực tế thay đổi theo tốc độ, nhiệt độ, tải trọng, điều hòa và địa hình.

## Ranh giới và kiểm thử

Gemini nhận các trường nghiệp vụ được phép qua công cụ có tên cố định. Công cụ không nhận user ID, truy cập mã nguồn, schema, secrets hoặc chức năng gợi ý trạm. Không có Route, Matrix, Geocoding hay thanh toán trong các công cụ Phase 5. Không có dependency hoặc migration mới. Phần UI dùng các chức năng hiển thị, stream, TTS, copy và action đã tồn tại. Phase 5 tập trung kiến thức EV và các phép tính hỗ trợ người lái. Giải thích nội bộ thuật toán và một nhóm tính năng hướng dẫn ứng dụng mới nằm ngoài phạm vi.

Chạy `mvnw.cmd clean verify` với PostgreSQL kiểm thử và `AUTH_INTEGRATION_TEST=true` để chạy cả các ca HTTP/JWT/SSE. Test tự động dùng Gemini giả lập. Kiểm tra Mobile bằng `npx tsc --noEmit`, `npm run lint` và `npm run test:ai`. Kiểm tra trên thiết bị gồm gửi các câu hỏi kiến thức, tra cứu và tính toán liên tiếp, dừng phản hồi, đọc tiếng Việt, xem trạm và kiểm tra thẻ xác nhận khi xin thay đổi dữ liệu. Kiểm tra này cần thiết bị và phiên DRIVER. Station Intent tiếp tục phụ thuộc vào việc triển khai service nghiệp vụ.
