# Cải tiến AI Support Phase 1 — Truy xuất và phân giải dữ liệu

## 1. Tóm tắt

Tầng AI dùng chung dữ liệu catalog PostgreSQL cho search, chi tiết, so sánh, tương thích, ước tính và chọn mẫu cho proposal xe cá nhân. Chuẩn hóa hỗ trợ `ATTO3`, `VF 5` và các biến thể dấu cách. Kết quả truy xuất có outcome riêng và dấu vết nguồn lưu trong Backend. Thay đổi này xử lý lỗi lookup khi công cụ được gọi. Việc model bỏ qua công cụ và prose không được xác thực thuộc phase sau.

## 2. Thay đổi triển khai

- Dùng chung predicate catalog và xe cá nhân trong EvKnowledgeRepository. DriverAiTools chuyển truy vấn catalog trùng lặp sang repository này.
- Chuẩn hóa tên hiển thị từ hãng/model. Model lưu trong PostgreSQL được bảo toàn.
- Bổ sung outcome cho read tools và metadata provenance. Giữ execution status, nội dung proposal, action và cấu trúc SSE.
- DTO mẫu xe chỉ chứa thông số dùng được trong AI và chuẩn sạc.

## 3. Chuẩn hóa tên

PostgreSQL chuẩn hóa NFKC, lower và gom dấu cách. Sau đó tách ranh giới chữ–số, ví dụ VF5 → vf 5. Dùng hãng tách đầu model nếu tên gốc đã có hãng. Matching ưu tiên tên mẫu chuẩn hóa khớp toàn phần, rồi tên có hãng khớp toàn phần, sau đó mới tìm chuỗi các từ nguyên vẹn. Exact và normalized exact ở cùng hạng để phát hiện bản ghi đụng khóa sau chuẩn hóa. Các phiên bản, chữ số và trường dữ liệu gốc vẫn riêng biệt. Không dùng khoảng cách chỉnh sửa, bỏ dấu tiếng Việt, dịch tên hãng hay tự gộp bản ghi.

## 4. Kiến trúc phân giải

`AiTools → DriverAiTools hoặc EvKnowledgeTools → EvKnowledgeRepository → PostgreSQL`. Repository thực hiện lọc/xếp hạng; handler phân biệt search danh sách và phân giải một mẫu. Search trả tối đa 10 dòng và giữ ordinal theo thứ tự ổn định. Phân giải một mẫu lấy nhóm hạng tốt nhất, tối đa 6, từ chối nếu còn nhiều ứng viên. previous_vehicle và ordinal dùng ID Backend giữ theo hội thoại. Lần đọc lại kiểm tra tồn tại, soft-delete, owner và lấy dữ liệu hiện tại. Nickname của xe cá nhân tiếp tục là tìm tên không phân biệt hoa/thường; nhánh mẫu dùng cùng chuẩn hóa.

## 5. Truy xuất dữ liệu

Catalog không cần REST gọi nội bộ. Không mở quyền cho DRIVER vào REST catalog quản trị. Cổng sạc theo quan hệ catalog/connector hiện có. Station, operator, brand policy và loại cổng giữ các bộ lọc hiện hữu. Yêu thích và hành trình dùng DriverLibraryService. VehicleInfoService và public REST giữ nguyên. Phép tính dùng EvEstimates, với nguồn giá giả định hoặc giá trạm và cờ estimated hiện có.

## 6. Lookup outcome

| Outcome | Khi nào |
| --- | --- |
| FOUND | Kết quả hợp lệ. Search có nhiều bản ghi vẫn FOUND |
| EMPTY | Truy xuất thành công mà không có bản ghi |
| AMBIGUOUS | Phân giải một entity nhưng nhiều ứng viên cùng hạng hoặc cần chọn cổng |
| INVALID_INPUT | Thiếu tham chiếu, sai schema hoặc thiếu thông số đầu vào |
| NOT_ACCESSIBLE | Quyền bị từ chối hoặc tham chiếu đã xác minh trước đó không còn đọc được |
| ERROR | Lỗi hệ thống/upstream. Lỗi runtime vẫn có terminal error và evidence ERROR |

`lookup_outcome` bổ sung cho kết quả read-only phù hợp. `status=SUCCESS` và `entries=[]` vẫn tương thích nhưng có `lookup_outcome=EMPTY`. Không phân biệt xe bị xóa và ID không còn được phép đọc qua tham chiếu cá nhân. Với tìm theo nickname, không tìm thấy được trả giống nhau cho dữ liệu không tồn tại hoặc thuộc người khác.

## 7. Data provenance

Metadata `lookup_evidence` lưu operation, source types, outcome, thời gian, UUID đã xác minh, danh sách top-level field có giá trị và các cờ giả định/ước tính. Nguồn gồm catalog, station data, driver-owned, calculation và VietMap khi thực sự phân giải địa điểm. Kết quả thiếu bằng chứng không mang ID ứng viên. Lưu cùng JSONB metadata hiện có, không có migration, không replay provenance vào lịch sử model. ID và nguồn chi tiết không đưa vào tool response hoặc API Mobile. Dấu vết truy xuất chưa chứng minh câu văn của AI đúng.

## 8. Verified DTO

`VerifiedVehicleData` giữ các field wire hiện có gồm brand, name, model_and_version, catalog_battery_kwh, range_nedc_km, consumption_kwh_per_km, consumption_source, AC/DC power và charging_standards. Dùng BigDecimal và giữ null. Fallback pin chia tầm NEDC giữ `ESTIMATED_FROM_NEDC`. Không chứa SQL, tên bảng, UUID, audit fields, cấu hình hay dữ liệu user.

## 9. Tương thích registry

| Tool | Trước → Sau | Dùng chung phân giải | Kiểm tra |
| --- | --- | --- | --- |
| search_vehicle_models | JDBC riêng → EvKnowledgeRepository search | Có | Search fixture và SELECT thật |
| get_vehicle_model_details | Repository literal → chuẩn hóa và VerifiedVehicleData | Có | Tên, ordinal, owner, null, chuẩn sạc |
| compare_vehicle_models | Repository literal → chuẩn hóa theo mẫu | Có | Regression và collision fixture |
| check_vehicle_station_compatibility | Repository literal + StationService → catalog chuẩn hóa + service cũ | Có | Profile hãng và cổng tương thích |
| estimate_charging_cost | Lookup literal + EvEstimates → lookup chuẩn hóa + EvEstimates | Có | 36 kWh và 144.000 VND trong fixtures liên quan |
| estimate_charging_time | Lookup literal + EvEstimates → lookup chuẩn hóa + EvEstimates | Có | AC/DC và power regression |
| estimate_remaining_range | Lookup literal + EvEstimates → lookup chuẩn hóa + EvEstimates | Có | Fallback, SOC và reserve regression |
| prepare_add_user_vehicle | JDBC riêng → phân giải catalog chung | Có | Proposal và confirm regression |
| prepare_update_user_vehicle | JDBC riêng → phân giải catalog và xe owner chung | Có | Proposal/reject/confirm regression |

Audit fixture tiếp tục xác nhận 21 declarations. Tên và tham số tool giữ nguyên. Groq và Gemini tiếp tục truyền JSON như trước. Chỉ bổ sung field cho read outcomes. Không thêm tool Station Intent. Các read tools trạm, yêu thích, xe cá nhân và hành trình cũng có provenance. Các action điều hướng và mutation proposal giữ semantic riêng.

## 10. Quyền và xác nhận

Giữ JWT DRIVER, conversation ownership, bộ lọc active/soft-delete, context theo hội thoại và validation tham số. Truy xuất xe cá nhân vẫn giới hạn user_id. Các proposal chỉ dùng UUID nội bộ đã đọc và vẫn cần xác nhận riêng, expiry, precondition và transaction. Không thêm khả năng tự ghi qua AI.

## 11. Logging

`[AI_DATA] lookup_completed` ghi message ID, tên tool, outcome và số ID đã xác minh. Log thời lượng tool và token audit hiện hữu tiếp tục hoạt động. Không ghi raw argument/result, dữ liệu cá nhân, tọa độ hoặc credentials.

## 12. Kiểm thử

Chạy `mvnw.cmd clean verify` trên PostgreSQL tạm, **81 test pass**, gồm 16 ca tích hợp AI. Các regression test grounding cũ vẫn giữ nguyên các tình huống model trả claim sai. Fixture lookup được cập nhật kỳ vọng cho ATTO3 và thêm kiểm tra Unicode, ordinal, precision, đổi dữ liệu, soft-delete, outcome và evidence. Fixture riêng kiểm tra trùng model khác hãng, va chạm VF5/VF 5, VF8 và các biến thể XATTO 3. Không gọi provider thật.

## 13. Xác minh PostgreSQL thật

Chạy SELECT-only trên `ev_charging_system_db.public`, `transaction_read_only=on`, sử dụng biểu thức chuẩn hóa trích từ chính repository. Catalog có hai mẫu đang hiệu lực. BYD ATTO 3 vẫn có pin 60,48 kWh, NEDC 480 km, tiêu thụ 0,126 kWh/km, 7,00 kW AC, 87,97 kW DC, Type 2 và CCS2. Không cập nhật dữ liệu. VF5 thống nhất với dữ liệu đã audit.

## 14. Hiệu năng

Mỗi lookup catalog hoặc lookup xe cá nhân chạy một query, với kết quả bị giới hạn trong SQL. Details có thêm một query đọc active connector standards, so sánh tối đa ba mẫu dùng tối đa một lookup và một query chuẩn cổng mỗi mẫu như trước. Không tải catalog vào JVM. Mẫu EXPLAIN ANALYZE cho ATTO3 trên catalog hai xe trả một dòng, execution khoảng 0,37 ms trong mẫu đo. Truy vấn có thể vẫn scan các dòng active và tính expression khi catalog lớn; số đo này chưa đại diện tải production lớn. Không có index mới hay cache ngoài.

## 15. Trước và sau

| Input | Trước | Sau | Entity | Outcome |
| --- | ---: | ---: | --- | --- |
| BYD ATTO 3 | 1 | 1 | BYD ATTO 3 | FOUND |
| ATTO 3 | 1 | 1 | BYD ATTO 3 | FOUND |
| ATTO3 | 0 | 1 | BYD ATTO 3 | FOUND |
| BYD ATTO3 | 0 | 1 | BYD ATTO 3 | FOUND |
| VinFast VF5 | 1 | 1 | VinFast VF5 | FOUND |
| VinFast VF 5 | 0 | 1 | VinFast VF5 | FOUND |
| VF5 | 1 | 1 | VinFast VF5 | FOUND |
| VF 5 | 0 | 1 | VinFast VF5 | FOUND |
| ATTO 2 hoặc VF8 trên dữ liệu thật đã kiểm tra | 0 | 0 | — | EMPTY |
| VF5/VF 5 với hai bản ghi cùng khóa trong fixture | Có thể ưu tiên theo literal | 2 ứng viên cùng hạng | — | AMBIGUOUS khi yêu cầu một mẫu |

## 16. File mới

- `common/utils/CatalogVehicleNames.java`
- `dto/response/VerifiedVehicleData.java`
- `service/ai/LookupEvidence.java`
- Báo cáo này.

## 17. File chỉnh sửa

- `repository/EvKnowledgeRepository.java`
- `service/ai/DriverAiTools.java`, `EvKnowledgeTools.java`, `StationAiTools.java`
- `service/ai/AiTools.java`, `AiGenerationManager.java`, `AiMessageMapper.java`, `StationToolSession.java`
- `AiSupportIntegrationTests.java`, `AiTokenAuditTest.java`

## 18. Giới hạn

Matching theo quy tắc và chữ–số, giữ nguyên chữ số và hậu tố. Những cách viết khác biệt ngoài mẫu được hỗ trợ có thể trả EMPTY hoặc cần thêm brand/phiên bản. Nickname cá nhân dùng so khớp hoa/thường, không fuzzy. Tên cũ sai trong history chưa được làm sạch. Provenance xác nhận hoạt động truy xuất và trường được cung cấp, không xác nhận prose.

## 19. Vấn đề còn lại

AUTO vẫn cho model bỏ qua tool. Backend chưa bắt buộc lookup theo intent và chưa chặn prose sai/stream trước lookup. Chưa chọn tool động, rút prompt/history hay đổi rate-limit policy. Các mutation không thay đổi cơ chế xác nhận.

## 20. Sẵn sàng cho Phase 2

Có thể tái dùng repository, verified DTO, semantic outcome và các reference đã xác minh cho Intent Routing hoặc Direct Lookup. Phase 2 cần điều phối khi nào bắt buộc truy xuất. Phase 3 cần dùng evidence để kiểm tra nguồn và nội dung trước khi phát dữ liệu nghiệp vụ. Chưa triển khai các phase đó.
