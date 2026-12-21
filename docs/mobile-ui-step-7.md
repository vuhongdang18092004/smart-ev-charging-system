# ChargeOps Mobile · Bước 7 · Kiểm thử hồi quy và điều kiện phát hành

Mục tiêu là xác định khả năng dùng Preview APK để demo. Không build, không publish, không giao dịch hoặc gọi dịch vụ production. Các đường dẫn mã nguồn tính từ mobile/.
Baseline Bước 6 gồm 159/159 test, tsc, lint, dependency check, Doctor 20/20, Hermes 6,4 MB và fingerprint Android `6eeeaba40995473eb58829d640a4a1e84bbe5690`.

## 7.1 · Đã kiểm kê

- Trước sửa có 57 file modified (+1683/−1021 dòng), 24 untracked, 0 staged. Hai checkpoint 5/6 khớp. Diff tracked nằm trong mobile. Các phần tích lũy gồm theme, layout, home, xe, bản đồ, trạm, favorites, trip, tài khoản, chat, tin tức, VIP và kiểm thử. Không thể gán từng dòng cho từng bước chỉ bằng Git.
- Baseline thực chạy 159/159, 13 suite, không skip. Không tìm thấy TODO/FIXME trong app và src. DesignSystemShowcase không có route. Không xóa component chỉ dựa trên tìm kiếm. Mã màu còn trong theme và QR tương phản. Không thấy fixture trong luồng sản phẩm.
- Đã rà logger theo whitelist, lifecycle timer OTP, polling, draft, sheet, preview, viewport, khóa submit. Quét mẫu credential chỉ báo hai file test auth-session/trip-workflow có fixture. Không phải chứng nhận bảo mật.
- Chưa có ADB hoặc emulator trên PATH và thư mục SDK mặc định. Không đo FPS, RAM hay chụp màn hình.
- Tiếp theo đối chiếu 22 route, workflow, replay bản đồ, accessibility, ảnh, defect và cấu hình Preview.

## 7.2 · Ma trận route

22 route và 3 layout. S = PASS kiểm tra tĩnh ánh xạ route, header, params và nhánh UI. T = PASS cho phần được test trong cột cuối, không phải E2E. NT = NOT TESTED. E = emulator và A = điện thoại, cả hai BLOCKED vì thiếu ADB. Không suy ra PASS thao tác thật từ JSX. Các test chỉ bao phủ một phần từng màn hình.

| Route | Source | Test | E | A | Phạm vi và điểm cần kiểm tra tay |
|---|---|---|---|---|---|
| / | S | T | BLOCKED | BLOCKED | Hero, form, fixed header. Cần kiểm tra quota thiếu |
| /stations | S | T | BLOCKED | BLOCKED | Bản đồ hoặc danh sách theo q/preset, bộ lọc, cuộn |
| /ai | S | T | BLOCKED | BLOCKED | Chat, lỗi và composer ngoài ScrollView |
| /news | S | T | BLOCKED | BLOCKED | Search, thứ tự, refresh, phân trang |
| /profile | S | T | BLOCKED | BLOCKED | Tên dài, nhóm điều hướng, logout |
| /login | S | T | BLOCKED | BLOCKED | Credentials login, result, session giả lập |
| /register | S | T | BLOCKED | BLOCKED | Schema đăng ký, xác nhận mật khẩu |
| /forgot-password | S | T | BLOCKED | BLOCKED | Hai email, thông báo trung lập và route OTP |
| /verify-otp | S | T | BLOCKED | BLOCKED | Challenge verify/reset, paste và timer |
| /vehicles | S | T | BLOCKED | BLOCKED | Form, lựa chọn, đơn vị, thiếu model |
| /saved-trips | S | T | BLOCKED | BLOCKED | A/B, ngày, trống |
| /favorites | S | T | BLOCKED | BLOCKED | Header, nút và khóa yêu thích |
| /vip | S | T | BLOCKED | BLOCKED | Hạn mức, giá, tạo đơn |
| /vip-payment | S | T | BLOCKED | BLOCKED | UUID, QR, foreground, fulfilled |
| /payment-history | S | T | BLOCKED | BLOCKED | Badge và chuyển payment_id |
| /station-map | S | T | BLOCKED | BLOCKED | q/manual/preset, loading, trở lại danh sách |
| /station-list | S | T | BLOCKED | BLOCKED | scope/location, lọc và ảo hóa, nút Back |
| /stations/[id] | S | T | BLOCKED | BLOCKED | ID, lỗi, giá, connector và ảnh |
| /stations/[id]/feedback | S | T | BLOCKED | BLOCKED | id, mode review/report, gửi một lần |
| /news/[slug] | S | T | BLOCKED | BLOCKED | Slug, title, fallback ảnh, retry. Share native NT |
| /trip-suggestion-results | S | T | BLOCKED | BLOCKED | id phiên, Back và sheet. Có lỗi hết hạn đi thẳng cần kiểm thử |
| /modal | S | NT | BLOCKED | BLOCKED | Route được bảo vệ, dismissTo /, không thấy nút mở trong app |

Tab dùng SafeArea Android bên ngoài, các trang stack có title riêng bỏ inset trên khi thích hợp. Chưa nghiệm thu hệ điều hành, hình ảnh, TalkBack, bàn phím và luồng deep link thực tế. TSC mở rộng phát hiện một import React thừa trong app/(tabs)/_layout.tsx.

## 7.3 · Nghiệp vụ

| Nhóm | Đã kiểm tra bằng source + mock | Chưa xác minh thực tế |
|---|---|---|
| Auth | Validation, OTP 6 số, số 0 đầu, cooldown 60s, hết hạn 300s, forgot/reset, khóa submit, refresh đồng thời, logout, mapping lỗi | Đăng ký, gửi thư, reset, SecureStore thật |
| Xe | Form thêm/sửa, luồng xóa/chọn trong source, thông số thiếu, AC/DC, kWh/km trực tiếp từ consumption_kwh_per_km | CRUD đủ chu kỳ trên tài khoản test |
| Trạm | Map/list, bộ lọc, giá, công suất, trạng thái độc lập, tim, review/report, đường chim bay | GPS, ảnh và gửi thực |
| NEARBY | Gần điểm đi, không tạo điểm đến, preview đến trạm | Tọa độ và đường thật |
| NO_CHARGE_REQUIRED | SOC 0, danh sách trống quanh đích, preview A→B và B→trạm | Nút tính sau hạn cần chặn |
| SINGLE_STOP_POSSIBLE | Rank, connector gợi ý, preview một trạm, không lưu | Kết quả máy chủ |
| MULTI_STOP_REQUIRED | Chọn trạm, progress, giữ cặp cổng, đổi thứ tự, từ chối, timeline, tối đa 5, lưu manual hợp lệ | Đường thật, lưu và xem lại |
| INSUFFICIENT_INITIAL_RANGE | Cảnh báo dự phòng, không tự đổi mode | Kịch bản thật |
| NO_FEASIBLE_SINGLE_STOP | Thông báo không có phương án, không mở manual | Kịch bản thật |
| Sheet | 50/60, chiều cao cuộn, footer, Back, X, revision, focus, phản hồi trễ, cache, identity | Cuộn chạm và mount native |
| AI | Nháp, khóa gửi, giữ hội thoại khi lỗi, tra cứu có cấu trúc. Source giới hạn 500 ký tự và 12 lượt | Gemini, bàn phím và reset thật |
| Tin tức | Thứ tự, search, phân trang, refresh, lỗi ảnh, route slug | Share hệ thống |
| Hồ sơ/VIP | Tên dài, địa chỉ email, menu, FREE/VIP, quota, giá, ngày reset. FREE không có hạn không chứng minh từng là VIP | Đổi theme, logout và trạng thái thật |
| Payment | Chống tạo trùng, QR, PayOS, foreground, lịch sử, CREATING/PENDING/PAID có và thiếu fulfilled_at/CANCELLED/EXPIRED/FAILED/REVIEW_REQUIRED. Cancel và reconcile kiểm tra source | Không thanh toán, hủy hay đối soát thật |

Nguồn trọng tâm: trips/screens/TripSuggestionResultsScreen.tsx, hooks/useStationPreview.ts, schemas/manualProgress.ts và components/TripResultsPanel.tsx trong src/features/trips. Kiểm tra quota thiếu trên CTA, phiên đi thẳng hết hạn và tham số location sai kiểu trong 7.7.

## 7.4 · VietMap

Chạy cùng scripts/viewport-replay.test.cjs với MAP_BASELINE=1 (đọc revision ad527f0 của 4.1), sau đó bỏ cờ, dùng implementation 4.2 hiện hành. Không có bản đo vật lý 4.2 để so sánh. Hai lượt hiện hành (baseline 7.1 và replay) trùng số liệu.

| Mock | Trước 4.2 | 4.2 hiện hành |
|---|---:|---:|
| GET / mở / pan liên tục / pan sát biên | 10 / 2 / 3 / 1 | 5 / 1 / 0 / 0 |
| Trùng khóa / hủy / lỗi mô phỏng / tái dùng | 0 / 1 / 1 / 4 | 0 / 1 / 1 / 5 |
| Lượt gọi render trong fixture / mảng | 45 / 10 | 37 / 5 |
| Giữ khi chờ / sau lỗi / cuối | 11 / 11 / 11 | 11 / 11 / 11 |

- Không tăng timeout 20s hay settle 350ms. Buffer 30%, giảm dần gần giới hạn 50 km. Fresh 45s, GC 90s. Truy vấn sau viewport thật, dùng chung khóa theo vùng và bộ lọc, kiểm tra signal trước và sau từng trang. Preview trạm 400ms và cache 3 phút tách biệt.
- Fixture 11 ID khác nhau, tọa độ hợp lệ, không trùng vị trí. Các test riêng bao phủ pagination, ID trùng, vị trí trùng, hủy, phản hồi cũ, lỗi, retry và stable identity. Canvas nhận vùng đệm, danh sách dùng visible. Số annotation có thể lớn hơn số trạm trong khung. Không suy số bitmap thực vẽ từ mock.
- Chưa đo Android, thời gian tải, FPS, memory, mount khi chuyển tab, renderer sau background. Khi nghiệm thu đối chiếu log complete, viewport, annotations requested và UI totals. Không kết luận lỗi Backend hoặc SDK khi chưa có log.

## 7.5 · Responsive và accessibility

Tests giao diện có ma trận 320/360/412 dp × font 1.0/1.3/1.5 cho grid trạm, tin tức và các ca xe, light/dark. Đây là giả lập props, không phải phép đo pixel toàn app. Kiểm tra token tương phản, focus, nút disabled, giá lớn, tên dài, nhãn icon, khoảng đệm fixed header, OTP một input. Nút camera 44 dp, IconButton 48 dp. Chưa có bằng chứng va chạm để đổi sheet. Ưu tiên kiểm chứng tay phần footer có cả lỗi và nút tính lại, header chữ lớn, bàn phím chat, OTP, attribution.

## 7.6 · Branding đã xác minh, chưa đạt nhận diện

Đã mở thumbnail của 10 PNG trong assets/images, rà inventory Git và expo config public. icon.png 1024² và favicon 48² là Expo. Android dùng android-icon-foreground.png và android-icon-background.png 512² (dấu Expo và nền lưới), android-icon-monochrome.png 432². Không dùng adaptive-icon.png riêng. splash-icon.png 1024² là lưới mẫu, contain 200 trên nền trắng/đen. Bốn PNG còn lại là React. AuthHeading dùng chữ ChargeOps và Ionicons. Chưa thấy logo sản phẩm độc lập phù hợp trong repo. Chưa xác minh crop hoặc tương phản khi chạy.
Đề xuất nhận PNG icon 1024², foreground trong suốt và background 1024², monochrome một màu với biểu tượng nằm trong vùng an toàn trung tâm, splash trong suốt 1024² và logo auth 512² có biến thể sáng/tối. Thay native assets cần phê duyệt, đo fingerprint lại và build APK mới. Không đổi asset ở Bước 7.

## 7.7 · Defect register

| ID | Mức / phạm vi | Tái hiện, bằng chứng và nguyên nhân | Xử lý, file và test | Trạng thái |
|---|---|---|---|---|
| ENV-01 | P0 · Preview, bản đồ | EAS env:list preview cả project và account không liệt kê EXPO_PUBLIC_VIETMAP_TILE_KEY. Không có trong eas.json, .env bị loại. Khi thiếu, src/features/maps/config/vietmap.ts:1 và components/VietMapSurface.native.tsx:33 không mount MapView. | Bổ sung đúng public Tile Key cho preview trước khi build, xác minh lại. Test missing key trong vietmap-surface.test.cjs. Không đổi EAS. | OPEN, blocker cấu hình, chưa chạy APK |
| MAP-01 | P1 · station-list | Mock location lặp dạng mảng gây TypeError split. Chuỗi "105.8," trước đó bị Number biến phần rỗng thành 0. Chưa thấy lỗi luồng GPS chuẩn. | src/features/maps/screens/StationDiscoveryListScreen.tsx:30 kiểm tra kiểu và hai phần không rỗng. scripts/station-ui.test.cjs kiểm tra mảng, chuỗi thiếu, số 0 hợp lệ. | FIXED |
| TRIP-01 | P2 · đi thẳng | Sau expiresAt, nhấn xem trước vẫn gửi 1 mutation. Thiếu kiểm tra ở CTA và callback. | src/features/trips/components/TripResultsPanel.tsx:95 và screens/TripSuggestionResultsScreen.tsx:140 trong cùng feature. Disable, hướng dẫn và chặn ở handler. scripts/trip-ui.test.cjs và trip-workflow.test.cjs xác minh 0 request và giữ quyền lưu manual độc lập. | FIXED |
| HOME-01 | P2 · Trang chủ | Mock total_remaining null hiển thị chữ null. Khi hết lượt, ngày thiếu có thể làm Intl ném lỗi. | src/features/trips/components/TripRecommendations.tsx:68 kiểm tra giá trị và ngày. scripts/home-vehicles.test.cjs thử thiếu, 0 và 4. | FIXED |
| BRAND-01 | P2 · nhận diện | Ảnh thật trong 7.6 còn Expo. | Cần asset chính thức và phê duyệt native, không tự sửa. | OPEN |
| TAB-01 | P3 · tabs | TS6133 với noUnusedLocals. | Bỏ duy nhất import React dư trong app/(tabs)/_layout.tsx, kiểm tra lại tsc mở rộng. | FIXED |

Bốn kiểm tra đỏ trước sửa, sau sửa 67/67 test liên quan đạt. Không thay đổi SDK, debounce, thuật toán, cặp cổng, giao thức, dependency hay native. File khác duy nhất của bước này là docs/mobile-ui-step-7.md. Chờ hoàn tất kiểm tra phát hành.

## 7.8 · NOT READY cho demo Preview

- Đã kiểm tra Expo public config, app.json, eas.json, .gitignore và .easignore. ChargeOps 1.0.0, scheme chargeops, com.chargeops.mobile, @vuhongdangs-team/chargeops-mobile. Project 8376fa34-9e41-47e1-9510-6a5a3a5bdd10 khớp URL u.expo.dev. Policy fingerprint, version source remote.
- development là dev client internal APK channel development. preview là standalone internal APK, environment và channel preview, autoIncrement. production là app-bundle, environment và channel production, autoIncrement. Preview không cần Metro, laptop, Docker khi cấu hình đúng. Chưa xác nhận cài đặt, channel trỏ branch hay nhận OTA thực tế. Phải cùng platform, runtime, channel phù hợp và đưa cùng biến public vào bundle cập nhật.
- Đọc EAS Preview project và account, chỉ đối chiếu trạng thái. EXPO_PUBLIC_API_BASE_URL đúng https://smart-ev-charging-system-production.up.railway.app/api. Không thấy EXPO_PUBLIC_VIETMAP_TILE_KEY ở cả hai scope. CLI short vẫn in tên với biến ẩn. Không có nguồn thay thế trong config. ENV-01 chặn demo. Chỉ dùng Tile Key dành cho client, giá trị EXPO_PUBLIC nằm trong bundle. Không đưa Services Key, Gmail, Gemini, PayOS hoặc token Backend vào app.
- Stage archive local Android preview thành công, 199 file, 1.484.141 byte sau giải nén. 0 file source thiếu khi đối chiếu app/src/assets/components/constants/hooks. Có .gitignore, lockfile, config, VietMap. 0 mục khớp mẫu cấm gồm .env, backup, cache, log, APK, keystore và ứng dụng khác. Đây là kiểm tra tên và quy tắc, không chứng minh tuyệt đối không có bí mật. Không sửa ignore.
- Kết quả cuối 162/162, 0 fail, 0 skip. Auth 7, design 16, layout 22, home 12, remaining 14, report 2, discovery 20, station UI 15, trip UI 15, trip workflow 25, surface 9, replay 1, VIP 4. TypeScript chuẩn và noUnused, ESLint, expo install --check, Expo Doctor 20/20, git diff --check đạt. Bundle Hermes local 6,4 MB. Android fingerprint 6eeeaba40995473eb58829d640a4a1e84bbe5690 khớp. Không ép fingerprint. Không cần build lại Development APK vì các sửa JS này nếu APK có runtime tương ứng.
- Kết quả contrast tối thiểu các tone được test 5,30 sáng và 6,38 tối. Không suy ra mọi tổ hợp trên màn hình đã đạt. Một số promise GPS, chat và thao tác async vẫn có thể hoàn tất sau khi rời màn hình. Chưa tái hiện lỗi do unmount, không tự đổi chính sách request.
- Tất cả 7.1–7.8 đã thực hiện đến giới hạn môi trường. Bước tiếp theo là chủ dự án cấu hình ENV-01, xác minh lại, quyết định branding và nghiệm thu trên Android. Không có thay đổi ngoài Mobile và checkpoint. Chưa staged, commit, push, build cloud hoặc OTA.

## Checklist thủ công · NOT TESTED toàn bộ

Dùng tài khoản và dữ liệu thử nghiệm được phép. Không giao dịch thật. Với Development APK khớp runtime, từ mobile chạy `npx expo start --dev-client`. Khi có Android Platform Tools chạy `adb devices -l`, `adb shell dumpsys package com.chargeops.mobile` để đối chiếu phiên bản. Khi có bản preview được duyệt, tắt Metro và thử Wi-Fi, 4G. Chỉ chia sẻ log đã lọc.

| # | Thao tác | Kết quả cần thấy |
|---|---|---|
| 1 | Login đúng/sai, khởi động lại | Sai báo lỗi, đúng vào app, giữ phiên hợp lệ |
| 2 | Trang chủ | Hero, header cố định, hạn mức đúng, không hiện null |
| 3 | Chọn xe, mở form và hủy | Đúng xe đang dùng, pin và kWh/km |
| 4 | Nhập SOC | Từ chối giá trị hoặc quan hệ mức pin không hợp lệ |
| 5 | Nhập A/B và bỏ B | Tọa độ khớp địa chỉ, không giữ B cũ |
| 6 | Mở discovery | Tải nền, logo, attribution, không lặp retry |
| 7 | Pan nhỏ, kéo liên tục, zoom, dừng, quay lại | Không GET dồn, vùng mới tải sau settle |
| 8 | So số lượng marker | So total/received/valid/unique/samePosition, visibleCount và annotations, zoom kiểm tra trùng tọa độ |
| 9 | GPS cấp và từ chối quyền | Focus đúng hoặc thông báo có thể phục hồi |
| 10 | Tìm và lọc, mở danh sách | Đúng tiêu chí, số trạm, khoảng cách, không lẫn dữ liệu cũ |
| 11 | Mở trạm | Tên, ảnh, giá, trạng thái và công suất đúng |
| 12 | Tim và bỏ tim trạm thử | Đồng bộ favorites, không gửi trùng |
| 13 | Dùng dữ liệu test cho đủ sáu mode mục 7.3 | Banner, ranking, preview đúng phản hồi, không đổi mode |
| 14 | Cuộn đến cuối, X và đóng khi pending | 50/60, footer chạm được, không tự mở lại |
| 15 | Chọn từ marker hoặc list, thêm đến 5 trạm | Chỉ thêm khi xác nhận, không chọn tay cổng, chặn trạm 6 |
| 16 | Partial, trạm vượt tầm, quay lại | Không SOC đích giả, giữ các cặp đã duyệt |
| 17 | Đổi thứ tự, bỏ trạm test, tính lại | Đúng thứ tự, giữ trạng thái khi lỗi, xác nhận trước tính lại |
| 18 | Complete và chờ hết hạn | Tổng khớp response, không gửi preview đi thẳng sau hạn |
| 19 | Lưu manual hợp lệ một lần | Không lưu invalid, xem A/B và ngày trong danh sách |
| 20 | AI, câu hỏi mẫu, phản hồi dài | Không tự gửi, không trùng, giữ nháp khi lỗi, mở chi tiết |
| 21 | News, refresh, trang sau, ảnh lỗi, Share | Thứ tự đúng, ảnh dự phòng, mở đúng slug, hủy chia sẻ |
| 22 | Profile tên dài, menu và logout cuối buổi | Nhãn đọc được, điều hướng đúng, logout về login |
| 23 | FREE, VIP, quota 0 | Không tự suy hạn cũ, giá và thời hạn đúng |
| 24 | Đơn sandbox, về từ PayOS | Chỉ thành công khi PAID và fulfilled_at, kiểm tra polling foreground |
| 25 | Lịch sử | Ngày, tiền, badge và đơn khớp, phân trang |
| 26 | OTP và quên mật khẩu qua môi trường test | Paste số 0 đầu, sai/hết hạn, countdown, reset trung lập |
| 27 | Light/dark, 320/360/412 dp, font 1/1.3/1.5 | Không che, cắt, mất contrast hoặc mất selection |
| 28 | Bàn phím và TalkBack | Nhãn đúng, form cuộn được, nút gửi và CTA chạm được |
| 29 | Back từ sheet, list, chi tiết, modal | Đúng tầng, không replay camera |
| 30 | Mất mạng và kết nối lại | Giữ marker/plan hợp lệ, retry có kiểm soát, không request storm |

Thu thập log Metro Development theo [VietMap] và [Discovery], chỉ số tổng hợp và mã lỗi đã làm sạch. Dùng `adb shell dumpsys gfxinfo com.chargeops.mobile framestats` và `adb shell dumpsys meminfo com.chargeops.mobile` trước/sau cùng kịch bản. Ghi model, Android, mạng, thời gian, retry, mount, marker. Không gọi frame stats là FPS riêng của JS. Không chia sẻ URL có khóa, tọa độ cá nhân hoặc log auth.
<!-- progress -->
