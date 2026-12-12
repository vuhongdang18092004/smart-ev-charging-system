# Audit UI/UX và Design System — ChargeOps Mobile

> Phạm vi: phân tích hiện trạng. Không thay đổi mã, luồng nghiệp vụ, API, dependency hay Stitch.

## 1. Kết luận và mức bằng chứng

Mobile đã có nền tảng token, kiểu chữ Inter, layout dùng chung và một số control tái sử dụng. Ưu tiên cao nhất là làm rõ ba quyết định của tài xế: **đi đâu để sạc, trạm đó có phù hợp không, và thao tác tiếp theo là gì**. Hiện Home đặt lập hành trình, truy xuất đề xuất và tìm theo khu vực vào cùng một luồng cuộn. Danh sách, bản đồ và chi tiết trạm cung cấp các mảnh thông tin cần thiết nhưng dùng bố cục và điều hướng phân tán.

- **[Code]**: hành vi hoặc cấu trúc đọc được trong implementation. Khi nói “có thể”, đó là rủi ro cần xác minh, không phải lỗi đã quan sát trên thiết bị.
- **[Stitch]**: màn hình/tokens do Stitch MCP trả về. Không dùng thông số trong Stitch làm bằng chứng con số đang render trên app.
- **[Render]**: chỉ dành cho màn hình app đã mở và nhìn thấy trực tiếp, ghi rõ platform và giới hạn.

<!-- RENDER -->

## 2. Kiến trúc giao diện và navigation [Code]

Rà soát [AGENTS.md](../AGENTS.md), [Mobile.md](../mobile/Mobile.md), [SRS](srs.md), routes, UI, dữ liệu và state liên quan trong Mobile. SRS đặt tìm trạm, xem trạng thái cổng, gợi ý và dẫn đường trong phạm vi DRIVER. Inventory dưới thống kê **16 route có file màn**, ngoài ba layout và trạng thái khôi phục phiên do root render.

- Expo Router đặt entry point dưới `mobile/app`, logic giao diện thật ở `mobile/src/features/*`. Root nạp Inter và chọn React Navigation light/dark theme theo hệ điều hành, bọc AuthProvider và TanStack Query theo session. Root dùng protected stacks phân guest/DRIVER. Web hiện luôn rẽ vào `AuthStatusScreen web`.
- `(tabs)` gồm Home, Trạm sạc, Blog, Hồ sơ. Chi tiết trạm, bản đồ, xe, yêu thích, bài viết và feedback là màn Stack ngoài tabs. Tab dùng Ionicons và HapticTab. Chưa có tab AI. Route `/modal` vẫn đăng ký ở stack authenticated, chứa nội dung mẫu Expo bằng tiếng Anh.
- `vehicleStore` giữ xe chọn, `stationFilterStore` giữ filter/preset, AsyncStorage lưu nháp hành trình theo driver. TanStack Query quản lý resource/API, Axios giữ kết nối và refresh phiên. UI tôn trọng API hiện có. Đây là điểm cần giữ khi xây design system.

### Luồng người dùng

| Luồng | Đường đi hiện tại | Điểm cần xác minh |
| --- | --- | --- |
| Vào app | Restore phiên → Home hoặc Login; register/forgot → Verify OTP → Login | Keyboard, focus OTP, cách user khôi phục khi offline |
| Khám phá trạm | Home nhập khu vực hoặc tab Trạm → tìm/lọc → card → chi tiết/chỉ đường, hoặc chuyển Map → marker/card → chi tiết | Duy trì state lọc khi đổi mode và tránh phải cuộn xuống hành động cần nhất |
| Lập hành trình | Home → xe → điểm đi/đến → SOC → gợi ý → phương án/điểm dừng → preview và lưu | Phân biệt nháp đầu vào, kết quả tính và trạng thái lưu. Route đã lưu có đăng ký nhưng chưa thấy entry trỏ tới trong UI hiện tại |
| Vòng đời trạm | Chi tiết → ảnh/cổng → yêu thích, chỉ đường, gọi điện, đánh giá hoặc báo cáo | Khi cổng nhiều, đường cuộn đến hành động dài; kiểm tra keyboard và upload ảnh |
| Tài khoản và nội dung | Hồ sơ → xe/yêu thích/đăng xuất; Blog → bài viết | Consistency của UX back giữa route riêng và form xe đổi state tại chỗ |

## 3. Screen inventory và ưu tiên [Code]

P0 = quyết định trạm/hành trình cốt lõi. P1 = tác vụ thường dùng hoặc điểm lỗi ảnh hưởng khả năng hoàn tất. P2 = hỗ trợ hoặc nội dung. Ưu tiên dựa vào vai trò trong flow và rủi ro xác nhận từ code, không chấm điểm thẩm mỹ.

| Screen | Current Purpose | UI/UX Issues | Priority | Recommended Improvements |
| --- | --- | --- | --- | --- |
| `/` · DriverHomeScreen | Xe hiện tại, nháp, gợi ý, tìm khu vực, map | Nhiều nhóm cùng trong ScrollView, CTA tìm nhanh và bản đồ ở cuối form/gợi ý | P0 | Tách tìm nhanh khỏi lập hành trình; đưa CTA chủ đạo và xe đang dùng lên đầu |
| `/stations` · StationSearchScreen | Tìm, lọc, phân trang trạm | Tìm, lọc, mở map dùng ba nút; preset có copy “Xóa bộ lọc AI” từ flow cũ | P0 | Gộp thanh tìm, active filters và list/map toggle; đổi copy theo nguồn preset còn hỗ trợ |
| `/station-map` · StationMapScreen | Xem marker, vị trí, card chọn | Cao cố định 380, vị trí và card dưới map; trạng thái marker chủ yếu bằng màu và chỉ tải một trang | P0 | Map-first, controls nổi, selected summary, nghĩa màu/marker rõ, đồng bộ filter và viewport |
| `/stations/[id]` · StationDetailsScreen | Giá, giờ, ảnh, cổng, feedback và navigation | Chỉ đường nằm sau danh sách cổng; tương thích/loại cổng chưa là yếu tố đọc nhanh | P0 | Header tóm tắt giá/giờ/cổng phù hợp, CTA chỉ đường dễ tới, nhóm cổng và review riêng |
| `/vehicles` · VehiclesScreen | Chọn, thêm, sửa, xóa, xem spec | List, form và detail cùng route qua state; hãng/model dựng danh sách button liên tiếp; dấu hiệu xe đang dùng chỉ là text | P1 | Selector tìm kiếm, thẻ xe active, gom tác vụ phụ, tiêu đề theo mode |
| `/stations/[id]/feedback` · mode review | Đánh giá và ảnh | Dùng cùng route với report, nhiều state/validation cục bộ | P1 | Nhóm điểm sao, nội dung, ảnh và action gửi; thông báo upload/lỗi theo trường |
| `/stations/[id]/feedback` · mode report | Báo sự cố | Nhiều lựa chọn loại lỗi và ảnh; thứ tự đọc bằng screen reader cần xác minh | P1 | Chọn loại sự cố trước, hiển thị thông tin trạm và progress gửi/ảnh rõ |
| `/saved-trips` · SavedTripsScreen | Đọc hành trình đã lưu | Chưa thấy entry trong màn được nối; trang chỉ hiện điểm đi/đến và thời điểm, phân trang riêng | P1 | Nối vị trí vào flow lưu/hồ sơ trong design, chuẩn hóa card và trạng thái rỗng |
| `/favorites` · FavoritesScreen | Xem/bỏ trạm lưu và nhập legacy nếu có | Reuse card tốt nhưng remove thêm CTA, state import/error riêng | P1 | Thao tác bỏ lưu gọn, xác nhận hoặc undo theo luồng được duyệt; CTA đi tìm trạm ở empty |
| `/login` · CredentialsScreen | Đăng nhập DRIVER | Nhánh quên mật khẩu, đăng ký, xác thực lại đều qua BaseButton đầy chiều cao | P1 | Một CTA đăng nhập, link phụ theo ngữ cảnh, ưu tiên lỗi và nút tiếp tục OTP |
| `/register` · CredentialsScreen | Tạo tài khoản | Cùng khung login, thêm input và xác nhận mật khẩu làm chiều dài tăng | P1 | Helper mật khẩu, lỗi theo field, kiểm keyboard ở màn nhỏ |
| `/verify-otp` · VerifyOtpScreen | OTP và đặt lại mật khẩu theo challenge | Hai mode cùng route, resend/timer và field đặt lại cùng hierarchy | P1 | Nêu mode, email, timer và hành động tiếp theo; kiểm autofill và đọc OTP |
| `/forgot-password` · ForgotPasswordScreen | Yêu cầu reset qua email | Shell giống auth, chưa có variant state riêng cho hướng dẫn/lỗi | P1 | Một bước rõ ràng, feedback phù hợp với chính sách tránh tiết lộ tài khoản |
| `/profile` · ProfileScreen | Tài khoản, xe, favorites, logout | Thao tác điều hướng trình bày dạng nút lớn; chưa có đường vào hành trình đã lưu | P2 | Nhóm tài khoản, thư viện và cài đặt; đặt CTA phá hủy ở vùng riêng |
| `/news` · NewsScreen | Feed bài viết | Card ảnh/thumbnail có layout riêng; thứ bậc featured/list và fallback ảnh cần xác minh | P2 | Mẫu editorial nhẹ với ảnh, tiêu đề, ngày; không dùng density như dashboard |
| `/news/[slug]` · NewsArticleScreen | Đọc bài | Text có size/line-height riêng, chiều dài và tương phản cần xem render | P2 | Token bài dài, nhịp paragraph, trạng thái lỗi/ảnh nhất quán |
| `/modal` · ModalScreen | Template Expo có route | Nội dung tiếng Anh và link về Home, không thấy flow DRIVER dùng | P2 | Đánh giá đưa ra khỏi UX công khai trước redesign |
| Trạng thái AuthStatusScreen · không phải route | Restore phiên, lỗi hoặc thông báo web không hỗ trợ | Nạp font có nhánh root trả null, loading text và spinner; cần đo thời gian blank thực tế | P1 | Trạng thái khởi động nhất quán, retry và lỗi local theo tình huống |

## 4. Component inventory và khả năng tái sử dụng [Code]

| Nhóm | Existing component | Đánh giá và hướng giữ lại |
| --- | --- | --- |
| Shell | DriverScreen, DriverCard | Safe area, max-width, padding, heading và card tone đã dùng rộng. Giữ làm nền, tách container, list và map shell theo nhu cầu. |
| Forms | KeyboardAwareScreen, BaseInput, BaseButton, ChoiceChip, OtpInput, AuthHeading | Inputs có label, secure toggle, keyboard props. Giữ API ổn định, bổ sung token cho focus, invalid, pressed, loading, disabled và biến thể CTA rõ ràng khi tới implementation. |
| Data states | DriverResults, DriverPagination, AuthStatusScreen, RefreshControl | DriverResults chỉ chuẩn hóa loading/error. Các feature vẫn tự render empty/success. Pagination hiện có chữ, cần thống nhất với saved trips và feedback trạng thái. |
| Stations | StationCard, StationFilterSheet, StationPresetFilters, StationReviews, PreviewImage | StationCard dùng chung list/map/favorites, tránh tạo card mới riêng từng màn. Tách summary/compact variants. Quy định sheet header/apply/reset/close. Giữ gallery zoom/swipe và prev/next có nhãn. |
| Map và trip | StationMapCanvas, TripRouteMap, TripSetupForm, TripPointField, TripRecommendations | Native MapView và các phiên bản fallback tách platform. Giữ xử lý marker/selection và logic đề xuất. UI cần quy ước map controls, legend, selected station và thẻ kết quả theo mode. |
| Personal/editorial | VehicleSpecifications, DriverCard, NewsScreen, NewsArticleScreen, FavoritesScreen | Giữ VehicleSpecifications làm thành phần đọc dữ liệu. Blog có flow nội dung riêng, phù hợp với editorial tokens. |
| Nền cũ / nền chung | ThemedText, ThemedView, HapticTab, IconSymbol, ExternalLink, Collapsible, ParallaxScrollView, HelloWave | ThemedText/View và HapticTab là lớp nền đang dùng. Các component Expo template cần kiểm phạm vi sử dụng khi chọn tái dùng. Không lấy chúng làm chuẩn UI mặc định. |

## 5. Design system hiện tại [Code]

| Trục | Hiện trạng | Nhận định kỹ thuật |
| --- | --- | --- |
| Color và theme | `mobile/constants/theme.ts` có hai palette. Light dùng nền #F9F9FF, text #111C2D, surface trắng, tint #006D37; dark nền #111C2D, surface #1B273A, tint #90F5AB. Có subtle/outline/danger/success/warning. | Hệ semantic đã có nhưng icon cũng dùng làm secondary text, tint dùng cho CTA/chọn/mở/marker. Cần tách vai trò và bổ sung trạng thái riêng của trạm. Overlay tô rgba trực tiếp trong sheet. |
| Typography | Inter 400/600/700 nạp ở root. `src/constants/theme.ts` có 12/14/18/24/30. ThemedText 14/24 và 24/32 cho body/title. BaseButton/BaseInput dùng Text nguyên bản với Inter. | Cỡ chữ có token nhưng line-height, weight, tracking và vai trò code chưa thành bộ đồng nhất. NewsArticle tự định 16/26. Native Stack header và các label cần kiểm font/line-height thực tế. |
| Spacing và sizing | 4/8/12/16/24/32; touch 48, icon 20, contentMax 560. Shell thường padding 16, bottom 32. | Một số literal lặp như gap 8 ở DriverResults, OTP/thumbnail, map padding. Chiều cao map và ảnh là kích thước đặc thù, nên tách component tokens thay vì ép vào scale spacing. |
| Shape, elevation và border | control 8, card 12, sheet 24, pill 999. DriverCard dùng chung shadow elevation 2, opacity 0,07 và radius 8. Input giữ hairline outline. | Outline light #D8E3FB khá sát white theo màu tính toán; cần đo actual focus/boundary. Card đều có elevation nhẹ, ô dữ liệu và action dễ cạnh tranh về trọng tâm nếu dùng cùng biến thể. |
| Icon | Ionicons là họ chính, có code template IconSymbol riêng theo platform. Tab dùng icon 24, control thường 20. | Dùng icon nhất quán về outline/filled và trạng thái selected. Tránh icon trang trí có focus, thêm nhãn cho icon-only và tình huống map. |
| Buttons/inputs/chips | BaseButton primary/secondary/destructive, pressed/disabled giảm opacity; input label/placeholder/show password; chip có selected. | Thiếu contract chuẩn cho loading, focus visible và error text theo field. CTA phụ hiện thường có cùng kích thước với CTA chính. |
| Modal/sheet | Filter sheet Modal trong suốt, backdrop, safe-area đáy và nút áp dụng/reset/đóng. PreviewImage là modal riêng, có swipe và pinch. | Chưa có shell overlay chung, policy dismiss, focus restore và layout đáp ứng bàn phím/chữ lớn. Không thấy drag handle hay scroll riêng trong filter sheet. |
| Responsive | DriverScreen/KeyboardAwareScreen maxWidth 560, ScrollView, safe-area trái/phải/top/bottom có option; form tránh bàn phím iOS. | Màn ngoài tabs trộn Stack header và insetTop=false; màn tabs cần kiểm double bottom padding. Dòng nút/metric có nơi flexWrap, có nơi row không wrap. Kiểm ở màn hẹp, landscape và font scale lớn. |

## 6. Map, thông tin trạng thái và khả năng dùng [Code]

- **Map:** StationMapCanvas native tự fit markers khi data đổi, hoặc recenter theo location; selected tint, trạm chưa chọn dùng danger, vị trí tài xế cũng dùng tint. Màu đỏ không biểu thị mọi trạm đang lỗi. Vị trí tài xế, điểm hành trình và trạm cần mã hình/nhãn riêng. Điều khiển native toolbar đã tắt. Marker không thay thế lối vào list/card. Dữ liệu map giới hạn 40/trang và có báo số mục có tọa độ; cần phân biệt “kết quả đã tải” với “tất cả trạm trong vùng”. TripRouteMap dùng polyline và đầu/cuối, nên thống nhất legend với map trạm.
- **Loading:** DriverResults spinner có nhãn; SavedTrips/Vehicles có text tự dựng; root nạp font có thể trả null trước khi AuthStatusScreen xuất hiện. Có rủi ro layout nhảy giữa loading, ready và errors. Chưa thấy skeleton shared.
- **Empty:** nhiều màn dùng câu text độc lập. Nên phân biệt không có dữ liệu lần đầu, không có kết quả theo bộ lọc, không có tọa độ và chưa xác định vị trí. CTA reset lọc/quay về danh sách có ích ở đúng ngữ cảnh.
- **Error:** có retry ở DriverResults và nhiều screen, nhưng lỗi tổng quát trùng lặp; input wrapper chưa hướng dẫn lỗi ngay tại field. Module trip đã tách lỗi mạng/validation và có thể tận dụng messages đó.
- **Success:** vehicles, auth và save trip có `accessibilityLiveRegion`; feedback thường điều hướng trở về chi tiết theo flow. Cần consistency về notice, chặn double submission và chìa khóa điều hướng sau thao tác. Không suy ra mất trạng thái chỉ vì UI có ít thông báo.
- **Chi tiết trạm:** code soạn card giá/trạng thái và render danh sách connector trước nút chỉ đường. Những thông tin quan trọng cho quyết định sạc nên đọc được nhanh hơn. Dữ liệu khả dụng là trạng thái hệ thống ghi nhận; design cần tránh khẳng định realtime nếu nguồn không cung cấp.

## 7. Accessibility [Code]

- Nền tảng: accessibilityRole/state trên BaseButton và ChoiceChip, label input/password/OTP, trạng thái slider/switch, nút gallery có nhãn, modal safe-area và role alert ở nhiều màn. `sizing.touch=48` tăng vùng chạm trên control dùng primitive. Chưa thể suy ra rằng mọi chip/marker/touch target native thực tế đều đạt.
- Ước tính từ token sRGB: text light/nền **16,31:1**, chữ trắng/tint light **6,48:1**, text onTint dark/tint **12,95:1**, icon dark/surface **5,75:1**. Outline light/white **1,29:1**, dark/surface **1,99:1**. Cần kiểm boundary, focus và pressed/disabled khi render, nhất là nếu đường viền là dấu hiệu duy nhất. So sánh text thường với mức tham chiếu 4,5:1, không tuyên bố đạt WCAG toàn app. [W3C Contrast Minimum](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)
- Ưu tiên thử TalkBack/VoiceOver: thứ tự focus lúc vào screen/sheet, nút Đóng, selected marker, CTA sau loading; chip chương/ảnh feedback; font scale lớn và long Vietnamese labels. Map phải có đường thay thế qua list/card. Trạng thái mở/cổng khả dụng cần nhãn chữ ngoài màu. [W3C Target Size Minimum](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)

## 8. Đối chiếu Stitch [Stitch + Code]

MCP đọc được **18 thiết kế mobile** trong dự án [SmartCharge EV App UI](https://stitch.withgoogle.com/projects/3450213523824180643); danh sách dự án shared không có mục khác trả về trong phiên. Đã đọc metadata màn và design theme, không cập nhật Stitch.

| Nhóm trong Stitch | Ánh xạ source và điểm chênh lệch xác định được |
| --- | --- |
| 1-Login, Đăng ký, Quên mật khẩu, Đặt lại mật khẩu | Có login/register/forgot. Đặt lại nằm trong mode của /verify-otp. Không thấy artboard Verify OTP độc lập trong inventory. |
| 2-Home, 3-Filter, 4-Results, 5-StationDetail, Bản đồ | Home/StationDetail/Map có route. Filter là sheet, Results nằm trong tab /stations, không có route riêng. Kết quả thuật toán hành trình cũng là section tại Home và khác với danh sách tìm kiếm, cần phân biệt khi ghép design. |
| Hồ sơ, Quản lý xe, Thêm xe, Chỉnh sửa thông số xe | Có profile và /vehicles. Ba trạng thái của xe thực tế chung route. Edit trong app chọn mẫu catalog và đổi biệt danh; không cho driver tùy sửa thông số kỹ thuật catalog. |
| Blog, Chi tiết Blog, yêu thích, đánh giá, báo cáo | Có source tương ứng. Đánh giá và báo cáo là hai mode của một route. |
| Còn thiếu trong bộ màn được liệt kê | Không thấy Saved Trips, Auth Restore, standalone Verify OTP và các trạng thái lỗi/rỗng theo từng luồng. Không suy ra từ đó rằng Stitch không chứa biến thể ngoài inventory. |

Theme Stitch là **light, Inter, Round Eight**, custom seed #0F9D58, semantic primary #006A39, secondary #006D37, background #F9F9FF, body-md 14/20. Code dùng #006D37 làm tint/primary, cùng nền light nhưng body 14/24, có card 12, sheet 24 và dark riêng. Đây là khác biệt token và tổ chức màn; khoảng cách pixel giữa thiết kế và bản native vẫn cần screenshot đối chiếu.

## 9. Design direction ở mức tổng quan

1. **Core mobility:** chọn trạm và chỉ đường là thông tin ưu tiên. Home làm điểm bắt đầu với hai luồng rõ ràng là tìm gần và lên hành trình. Station list/map dùng cùng bộ lọc và thông tin summary có giá/giờ/công suất được ghi nhận.
2. **Hierarchy:** một hành động chính cho mỗi trạng thái; biến thể secondary, tertiary và destructive rõ ràng; hành động thường dùng nằm gần đầu, action phá hủy giữ xác nhận. Dùng compact station card cho map và danh sách, variant chi tiết khi cần.
3. **Tokens:** semantic colors độc lập cho action/surface/text/status/focus; type scale Inter có weight và line-height, thống nhất số đo và đơn vị; quy chuẩn spacing/radius/elevation/hit areas. Kiểm light/dark bằng cùng bộ component states.
4. **Shared patterns:** tái dùng DriverScreen, DriverCard, BaseButton, BaseInput, ChoiceChip, StationCard, PreviewImage, DriverResults và VehicleSpecifications. Chuẩn hóa control states, status badges, inline validation, sheet shell, feedback và retry trước khi làm hàng loạt màn.
5. **Ưu tiên thiết kế sau review:** Search + Map + Station Detail → Home/Trip form/results → Auth và Vehicles → feedback, Favorites/Saved Trips → Profile/Blog. Design spec đầu tiên nên có width nhỏ và lớn, font scale lớn, light/dark, offline/no results/loading/success, GPS bị từ chối và dữ liệu không có giá/ảnh.

## 10. Điểm đối chiếu trong mã nguồn

- [Root layout](../mobile/app/_layout.tsx), [Tab layout](../mobile/app/(tabs)/_layout.tsx), [Colors/Fonts](../mobile/constants/theme.ts), [UI tokens](../mobile/src/constants/theme.ts), [ThemedText](../mobile/components/themed-text.tsx).
- [DriverScreen](../mobile/src/components/layout/DriverScreen.tsx), [KeyboardAwareScreen](../mobile/src/components/layout/KeyboardAwareScreen.tsx), [BaseButton](../mobile/src/components/base/BaseButton.tsx), [BaseInput](../mobile/src/components/base/BaseInput.tsx), [DriverResults](../mobile/src/components/base/DriverResults.tsx), [PreviewImage](../mobile/src/components/base/PreviewImage.tsx).
- [Home](../mobile/src/features/profile/screens/DriverHomeScreen.tsx), [Station Search](../mobile/src/features/stations/screens/StationSearchScreen.tsx), [Station Filter](../mobile/src/features/stations/components/StationFilterSheet.tsx), [Station Card](../mobile/src/features/stations/components/StationCard.tsx), [Station Detail](../mobile/src/features/stations/screens/StationDetailsScreen.tsx).
- [Native Map Canvas](../mobile/src/features/maps/components/StationMapCanvas.native.tsx), [Map Screen](../mobile/src/features/maps/screens/StationMapScreen.tsx), [TripSetupForm](../mobile/src/features/trips/components/TripSetupForm.tsx), [SavedTripsScreen](../mobile/src/features/trips/screens/SavedTripsScreen.tsx), [VehiclesScreen](../mobile/src/features/vehicles/screens/VehiclesScreen.tsx).

## 11. Đồng bộ giao diện sau audit

- Web dùng bộ token sáng/tối của Antigravity. Nút chính và marker dùng màu chữ theo nền. Màn hình VIP và thanh toán dùng chung tiêu đề quản trị. Modal, chi tiết giao dịch và sidebar thích ứng với vùng hiển thị hẹp.
- Mobile giữ bộ màu và bộ chọn giao diện sáng, tối hoặc theo hệ thống. Yêu thích, hành trình đã lưu và lịch sử thanh toán dùng chung cách hiển thị khi chưa có dữ liệu. Màn hình AI sử dụng nhãn tập trung và cho phép xuống dòng ở cụm nút. Màn hình thanh toán dùng vùng an toàn theo header điều hướng.
- Khi duyệt trực quan, đối chiếu cả hai chế độ màu, chiều cao màn hình thấp, cỡ chữ lớn, danh sách rỗng và thao tác đóng modal. Các mục audit trước đó mô tả trạng thái tại thời điểm khảo sát.
