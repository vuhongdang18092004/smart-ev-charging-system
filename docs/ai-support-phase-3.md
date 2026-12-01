# ChargeOps AI Support — Phase 3

## Luồng xử lý

Gemini chọn tool chỉ đọc từ registry. Backend xác minh tài khoản DRIVER, validate tham số, resolve thực thể và truy vấn cùng `StationService.search` phục vụ `GET /api/stations`. Tool trả kết quả gọn cho Gemini. Backend tự tạo action và lưu trong JSONB của tin ASSISTANT đã hoàn tất. Mobile phát SSE như Phase 2, sau đó đọc action từ bản ghi chuẩn và chỉ điều hướng khi tài xế bấm.

## Function Calling

| Tool | Đầu vào | Đầu ra |
|---|---|---|
| `search_stations` | `keyword`, `area`, `location_name` hoặc `use_current_location`, `radius_km`, `operator_names`, `brand_names`, `connector_codes`, `statuses`, `min_power_kw`, `max_power_kw`, `min_price_per_kwh`, `max_price_per_kwh`, `min_price_exclusive`, `max_price_exclusive`, `available_connector_only`, `limit`, `refine`. | `status`, `total_count`, `has_more`, tối đa 10 tóm tắt tên và địa chỉ. Lỗi dùng status có cấu trúc, ví dụ `UNKNOWN_OPERATOR`, `INVALID_RANGE` hoặc `AMBIGUOUS_LOCATION`. |
| `get_station_details` | Một tham chiếu trong `name`, `result_number` (bắt đầu từ 1), `previous_station` hoặc `station_id` đã xuất hiện trong ngữ cảnh. `navigate` chọn action chỉ đường. | `status`, tên, địa chỉ, operator, trạng thái và chính sách trạm/operator, giá VND/kWh, tổng cổng hoạt động, số cổng khả dụng, tối đa 15 tóm tắt cổng, tối đa 10 hãng trong danh sách operator. Tên mơ hồ trả gợi ý làm rõ. |

Hai tool gộp resolve location và resolve entity vào search/detail. Operator và hãng xe resolve theo tên chuẩn không phân biệt hoa thường. Connector resolve theo code hoặc tên sau khi bỏ dấu phân cách ASCII, ví dụ CCS2, CCS 2 và Type 2 nếu dữ liệu danh mục tương ứng. Tham số không resolve được trả lỗi. Gemini không quyết định mã trạm hoặc vị trí GPS.

Google REST streaming giữ nguyên part model của lượt gọi tool, kể cả `thoughtSignature`, ghép `functionResponse` theo tên và ID rồi tiếp tục stream. Giới hạn 4 vòng tool và 8 lời gọi trong một generation. Arguments trùng trong cùng generation tái sử dụng kết quả. Tool được kiểm tra cancellation trước và sau khi chạy. Cancel đóng upstream nếu có thể. Action chỉ lưu khi generation hoàn tất. Không ghi tool args, khóa truy cập hoặc tọa độ GPS vào log.

## Bộ lọc và tọa độ

Điều kiện giữa các nhóm kết hợp AND. Các operator, chuẩn cổng hoặc trạng thái trong cùng nhóm dùng IN. Danh sách hãng xe yêu cầu trạm cho phép từng hãng theo chính sách trạm/operator. Trạm xóa mềm và operator không hoạt động bị loại. Connector type, dải công suất định mức và availability kiểm tra trong cùng một `EXISTS` trên một cổng đang có loại active. Giá đọc trực tiếp theo `stations.price_per_kwh`, không quy đổi. Cờ exclusive phân biệt dưới/trên với không quá/từ. Thứ tự theo tên và ID, kể cả khi có pagination.

Khu vực lọc trên địa chỉ hiện có. Tìm quanh địa điểm dùng VietMap Geocode v4 và Place v4 chỉ khi cần resolve tên. Chỉ tiếp tục khi ứng viên xác định được. Bán kính mặc định 5 km, cho phép từ 0,1 đến 50 km. Lọc trong PostgreSQL bằng khoảng vĩ độ và khoảng cách cung, không gọi Route/Matrix. Tên địa điểm đã xác minh được tái sử dụng trong ngữ cảnh hội thoại. GPS gửi riêng qua `current_location`, chỉ sử dụng cho yêu cầu hiện tại, không đưa sang Gemini hoặc lưu vào metadata. Mở action GPS cũ yêu cầu vị trí mới. [Geocode v4](https://maps.vietmap.vn/docs/map-api/geocode-version/geocode-v4/) · [Place v4](https://maps.vietmap.vn/docs/map-api/place-v4/).

Metadata lưu bộ lọc, tên địa điểm, ID trạm theo thứ tự kết quả và trạm đã tham chiếu. `refine=true` giữ các trường trước, giá trị null xóa bộ lọc tương ứng. Tìm kiếm độc lập dùng bộ điều kiện mới. Vị trí nêu tên có thể lưu tọa độ đã resolve trong metadata của hội thoại. Với yêu cầu quanh vị trí tài xế, metadata chỉ giữ điều kiện cùng bán kính.

## Mobile Navigation

| Action | Hành vi |
|---|---|
| OPEN_STATION_SEARCH | Mở tab Trạm sạc với preset đã validate. Dùng API trạm chuẩn và pagination. |
| OPEN_MAP | Mở bản đồ hiện có với cùng preset, dùng tâm đã resolve nếu có. |
| OPEN_STATION_DETAIL | Mở chi tiết thật và tải mới từ Backend. |
| OPEN_NAVIGATION | Tải tọa độ hiện tại của bản ghi trạm rồi dùng tiện ích chỉ đường sẵn có. |
| OPEN_FAVORITES / OPEN_MY_VEHICLES | Ánh xạ vào màn hình hiện có. |
| OPEN_SAVED_TRIPS | Chưa ánh xạ vì Mobile chưa có route cho danh sách hành trình đã lưu. |

Preset nằm trong bộ nhớ, phân vùng theo tài khoản. URL chỉ mang ID điều hướng tạm. Tùy chọn thủ công cũ không tự đi vào preset mới. Người dùng có thể thay đổi từ khóa, khu vực, bán kính, khoảng giá/công suất hoặc bỏ nhóm điều kiện đã áp dụng. Danh sách và bản đồ dùng cùng cách serialize bộ lọc. Không seed cache bằng tóm tắt từ Gemini. Mở action cũ dùng điều kiện đã lưu rồi lấy dữ liệu trạm hiện tại qua chính sách Query thông thường.

## Kiểm thử và giới hạn

Chạy backend Maven verify trên PostgreSQL tạm với Gemini và VietMap giả lập. Các ca mới kiểm tra hai lời gọi có correlation, bộ lọc kết hợp trên cùng connector, loại trạm đã xóa/operator không hoạt động, tái dùng tọa độ danh định, lookup theo thứ tự và tạo action. Mobile test kiểm tra schema và route whitelist cho list/map cùng serializer của API trạm. Kiểm tra native GPS, tab, marker và ứng dụng chỉ đường trên điện thoại. Chạy thử provider thật bằng tài khoản thử có khóa hợp lệ nếu cần xác nhận dữ liệu và model thực tế.

Phase 3 giữ thứ tự tên/ID và không phân giải riêng tên mẫu xe sang chuẩn tương thích. Gemini nhận tóm tắt ngắn, câu chữ do model tạo. Trạng thái quá trình vẫn dùng SSE hiện có. Không có bảng mới, migration hoặc dependency.

Kiểm tra live riêng từng nhà cung cấp ghi nhận Geocode v4 trả HTTP 200 với `ref_id`, còn request Gemini phát function call trả HTTP 503. Vì vậy luồng đầu-cuối với Gemini thật và Place v4 thật vẫn cần kiểm tra. Bộ test transport kiểm tra Place v4 trên phản hồi giả lập.

### Kiểm tra trên thiết bị

Khởi động lại Backend đang chạy V17 với `GEMINI_API_KEY`, `GEMINI_MODEL` và `VIETMAP_DEFAULT_API_KEY` có quyền phù hợp. Mở bản Mobile mới và thử tuần tự:

1. Tìm trạm quanh một địa điểm công khai trong 5 km. Sau đó đổi bán kính thành 10 km trong cùng hội thoại.
2. Kết hợp hãng xe, chuẩn cổng, công suất và cổng khả dụng. Bấm danh sách rồi bản đồ để kiểm tra hai màn hình dùng cùng điều kiện.
3. Hỏi giá hoặc chi tiết của kết quả thứ hai nếu có, sau đó yêu cầu dẫn đường đến trạm đó. Xác nhận điều hướng chỉ mở sau khi bấm.
4. Tìm quanh vị trí hiện tại với quyền GPS bật và tắt. Quay về Chat để kiểm tra hội thoại và bản nháp.
5. Bấm Dừng khi trợ lý đang xử lý. Kiểm tra trạng thái cuối theo Backend, và xác nhận tin bị hủy không có action mới.

## Tệp triển khai

- Backend DTO và truy vấn. `StationFilter.java`, `StationSearchFilters.java`, `StationService.java`, `StationServiceImpl.java`, `AiRequests.java`, `AiResponses.java`, `AiRepository.java`.
- Backend AI và VietMap. `AiProvider.java`, `AiTools.java`, `AiGenerationManager.java`, `AiContextBuilder.java`, `AiMessageMapper.java`, `AiSupportServiceImpl.java`, `GeminiClient.java`, `StationAiTools.java`, `StationToolSession.java`, `VietMapClient.java`.
- Mobile AI. `AIActionButton.tsx`, `ChatMessage.tsx`, `actions.ts`, `submission.ts`, `aiChatService.ts`, `useAIChat.ts`, `AIChatScreen.tsx`, `constants.ts`.
- Mobile trạm, bản đồ và GPS. `stationFilterStore.ts`, `stationSearch.ts`, `useSearchPreset.ts`, `StationPresetFilters.tsx`, `StationSearchScreen.tsx`, `StationMapScreen.tsx`, `stationService.ts`, `useCurrentPosition.ts`.
- Kiểm thử. `StationAiSearchIntegrationTests.java`, `GeminiClientTest.java`, `VietMapClientTest.java`, `ai-chat.test.cjs`.
