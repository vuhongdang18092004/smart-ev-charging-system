# Chạy ChargeOps bằng Docker Compose

**Trạng thái hiện tại:** đã cutover sang Demo trên volume `chargeops_pgdata_official`. Xem kết quả chính thức và lệnh vận hành ở cuối tài liệu.

## Kiến trúc

| Dịch vụ | Trong Docker | Truy cập từ máy chạy Docker |
| --- | --- | --- |
| PostgreSQL 18.4 | `postgres:5432` | Không publish cổng |
| Spring Boot, Java 21 | `backend:8080` | `http://localhost:8080/api` và qua IP LAN khi cổng được phép |
| Next.js, Node.js 22 | `frontend:3000` | `http://localhost:3000` |
| ngrok | Forward đến `http://backend:8080` | Inspector ở `http://127.0.0.1:4040` |

Next.js BFF dùng `WEB_BACKEND_API_URL=http://backend:8080/api` ở runtime. Trình duyệt tiếp tục gọi các route BFF cùng origin. Auth giữ cookie Secure/HttpOnly ở production. Dùng `http://localhost:3000` cho bản chạy local. Nếu đổi cổng web, cập nhật cả `WEB_AUTH_ORIGIN`. Dùng HTTPS khi triển khai web qua tên miền khác. Expo tiếp tục chạy riêng.

## Database hiện tại và chiến lược bảo toàn

Đã xác minh bằng truy vấn chỉ đọc. Backend đang trỏ tới PostgreSQL **18.4** trên Windows tại `localhost:5432`, database `ev_charging_system_db`, Flyway mới nhất đã thành công là **V19**. Docker hiện có PostgreSQL 13 của dự án ETL và các volume thuộc dự án khác. Compose ChargeOps yêu cầu một **volume external có tên do người vận hành chỉ định**. Compose không tự tạo volume hoặc lấy volume của dự án khác và `docker compose down` giữ lại volume external.

**Cần duyệt riêng trước khi chuyển dữ liệu.** Phương án là dump bản nhất quán ở Windows, kiểm tra archive bằng `pg_restore --list`, phục hồi thử vào volume Docker riêng chạy cùng PostgreSQL major version, đối chiếu Flyway history, số bản ghi và liên kết. Chỉ chốt thời điểm chuyển sau khi xác nhận bản phục hồi và có phương án quay lại Backend Windows. Dùng logical dump/restore thay cho gắn trực tiếp thư mục dữ liệu Windows vào PostgreSQL Linux. Mặc định `CHARGEOPS_FLYWAY_ENABLED=false` để tránh chạy migration ngoài kế hoạch. PostgreSQL dùng `POSTGRES_*` để khởi tạo volume rỗng. Khi volume đã có dữ liệu, các biến này phải khớp role và database hiện có.

Ví dụ tạo archive từ máy Windows, chỉ dùng sau khi duyệt quy trình sao lưu:

```powershell
pg_dump -h localhost -p 5432 -U <db-user> -d ev_charging_system_db -Fc -f chargeops.backup
pg_restore --list chargeops.backup
```

Lưu archive ngoài Git, cấp quyền truy cập phù hợp. Khi phục hồi, dùng database đích rỗng đã duyệt, xử lý role/owner theo môi trường và chạy với `--exit-on-error`. Giữ database Windows và bản sao đến khi kết thúc xác minh. Nếu chạy Docker có giao dịch mới, đối soát chênh lệch trước khi quay lại Windows. Tránh `docker compose down -v`, `flyway clean` và xóa volume.

## Cấu hình lần đầu

1. Bật Docker Desktop ở chế độ Linux containers. Nếu root chưa có `.env`, sao chép từ `.env.example`.
2. Điền `POSTGRES_VOLUME`, `POSTGRES_USER`, `POSTGRES_PASSWORD` và nếu cần `POSTGRES_DB`. Volume phải tồn tại trước khi start. Với dữ liệu hiện tại, chọn volume đã phục hồi và xác minh theo quy trình trên. Với demo mới, tạo volume trống riêng bằng `docker volume create <volume-demo>`, đặt biến volume tương ứng và bật `CHARGEOPS_FLYWAY_ENABLED=true` cho demo.
3. Giữ biến auth JWT/OTP, SMTP, VietMap, Cloudinary và PayOS trong `backend/.env`, theo `backend/.env.example`. Compose override host, port, tên và thông tin kết nối DB từ root `.env`. Có thể chọn file khác qua `CHARGEOPS_BACKEND_ENV_FILE`. Bật `AUTH_ENABLED=true` và khai báo các khóa auth hiện có khi dùng đăng nhập JWT.
4. Điền `NGROK_AUTHTOKEN` ở root `.env`. Giữ `NGROK_DOMAIN=lesser-snazzy-gorged.ngrok-free.dev` và `PAYOS_WEBHOOK_URL=https://lesser-snazzy-gorged.ngrok-free.dev/api/webhooks/payos` ở Backend. Kênh PayOS phải đăng ký URL đó trong dashboard. Giữ agent ngrok cũ đến thời điểm chuyển. Khi sẵn sàng chuyển, dừng agent standalone và giải phóng cổng `8080` nếu Backend Windows vẫn đang chạy trước khi bật Compose với cổng mặc định. Không dừng PostgreSQL Windows chỉ để chạy Compose vì dịch vụ Docker không publish 5432.
5. Kiểm tra cấu hình bằng `docker compose config --quiet`. Dùng tùy chọn `--quiet` khi chia sẻ kết quả để tránh in môi trường có secrets.

## Vận hành

```shell
docker compose up -d
docker compose up -d --build
docker compose ps
docker compose logs -f
docker compose down
```

Có thể khởi động PostgreSQL, Backend, Frontend riêng để kiểm tra trước khi chuyển ngrok bằng `docker compose up -d postgres backend frontend`. Dùng `docker compose logs -f backend` để xem startup và migration. Lần build đầu cần tải Docker images, dependency Maven/npm và font Google do Next.js hiện dùng `next/font/google`.

Mở web ở `http://localhost:3000` và kiểm tra Backend ở `http://localhost:8080/api/public/blog-posts?size=1`. Ngrok dùng official image và tham số `--url`. Inspector chỉ bind loopback. Tunnel chuyển tiếp đến Backend, nên tránh đưa dữ liệu nhạy cảm từ inspector vào log hoặc ảnh báo cáo. [Docker image ngrok](https://ngrok.com/download/docker) · [Agent CLI](https://ngrok.com/docs/gateway/agent/cli)

### Mobile và demo

Trên điện thoại Android cùng Wi-Fi, mở `http://<IPv4-máy-chạy-Docker>:8080/api/public/blog-posts?size=1` trong trình duyệt để kiểm tra HTTP. Nếu Backend dùng cổng host riêng, dùng cổng đó. Cho phép cổng Backend qua Windows Firewall ở mạng Private nếu cần. Trong `mobile/.env`, đặt `EXPO_PUBLIC_API_BASE_URL=http://<IPv4-máy-chạy-Docker>:8080/api`, rồi chạy `npx.cmd expo start --lan`. Emulator Android thường dùng `10.0.2.2` thay IP LAN. Khi demo PayOS, mở ngrok inspector để đối chiếu request webhook và kiểm tra trạng thái đơn qua API. Dùng môi trường và đơn thử đã duyệt.

Nếu phát triển độc lập, backend giữ cấu hình `backend/.env` như hiện tại và Next.js dùng `frontend/.env.local` trỏ Backend qua localhost. Có thể đặt `CHARGEOPS_BACKEND_PORT`, `CHARGEOPS_FRONTEND_PORT`, `CHARGEOPS_NGROK_INSPECTOR_PORT` ở root để tránh trùng cổng.

## Kết quả xác minh ban đầu trước cutover

- `docker compose config --quiet` đạt. Build multi-stage Maven/JDK 21 và Next.js/Node 22 thành công. Frontend cũng đạt `npm run lint` và `npx tsc --noEmit`.
- Dùng project `chargeops-smoke`, volume external `chargeops-compose-smoke-20261203` và cổng host 18080/13000 để cô lập. Cả PostgreSQL, Backend và Frontend đạt healthcheck. PostgreSQL không có port binding.
- Flyway áp dụng V1–V19 vào database trống. Lần thử trên schema chứa bảng kiểm tra nhưng thiếu migration history bị Flyway từ chối như dự kiến. Dữ liệu thử còn sau `docker compose restart postgres`. Volume external vẫn hiện diện sau `docker compose down`.
- Đăng nhập ADMIN thử qua `POST /api/auth/login` của Next.js và gọi `GET /api/bff/brands` đều trả HTTP 200. Backend trả HTTP 200 qua IPv4 LAN từ chính máy host. Chưa thử trên điện thoại Android vật lý vì không có thiết bị kết nối.
- Cấu hình ngrok v3 hợp lệ qua `ngrok config check` trên Windows và trong image chính thức. Endpoint PayOS cục bộ trả HTTP 503 đúng kỳ vọng trên backend thử thiếu credentials. Chưa chuyển agent sang Docker, xác minh domain qua container hoặc chạy PayOS thật.
- npm audit trong lần cài dependency ghi nhận 15 cảnh báo trên cây phụ thuộc hiện có. Cấu hình Docker giữ nguyên lockfile. Tình trạng ảnh hưởng đến runtime chưa được phân loại.
- Chưa sửa `.env` đang dùng, chưa chuyển hoặc áp dụng migration vào PostgreSQL Windows. Chưa dừng Backend Windows hay agent ngrok hiện tại.

## Development và Demo

Cả hai chế độ dùng cùng project và cùng `POSTGRES_VOLUME` từ root `.env`. Dừng chế độ cũ trước khi bật chế độ mới để giải phóng cổng và domain ngrok. Cả hai dùng chung ngrok inspector tại `127.0.0.1:4040`.

| Thành phần | Development | Demo |
| --- | --- | --- |
| PostgreSQL | Docker, `127.0.0.1:15432` dành cho IDE | Docker, chỉ truy cập nội bộ trên `postgres:5432` |
| pgAdmin | Docker, `http://localhost:5050` | Docker, `http://localhost:5050` |
| Backend | IDE, cổng 8080 | Docker, cổng 8080 |
| Frontend | `npm run dev`, cổng 3000 | Docker, cổng 3000 |
| ngrok upstream | `http://host.docker.internal:8080` | `http://backend:8080` |
| Mobile | Expo Go | Expo Go |

Khai báo `PGADMIN_DEFAULT_EMAIL` và `PGADMIN_DEFAULT_PASSWORD` trong root `.env`. Trong pgAdmin, đăng ký server `postgres:5432` với tài khoản DB Docker. PgAdmin lưu cấu hình vào volume riêng. Hai cổng host có thể đổi bằng `CHARGEOPS_PGADMIN_PORT` và `CHARGEOPS_DEV_POSTGRES_PORT`. [Cấu hình pgAdmin](https://www.pgadmin.org/docs/pgadmin4/9.18/container_deployment.html)

**Development sau cutover**

```powershell
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d postgres pgadmin
# Chạy Backend từ IDE và chạy npm run dev trong frontend trước khi bật ngrok.
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d ngrok
```

Ở Run Configuration của IDE, đặt `DB_HOST=127.0.0.1`, `DB_PORT=15432`, `DB_NAME` và credential của PostgreSQL Docker. Giữ `SERVER_PORT=8080` và `FLYWAY_ENABLED=false` trong lần chuyển. Frontend dùng `WEB_BACKEND_API_URL=http://localhost:8080/api`. Khi đổi chế độ, dùng `docker compose -f docker-compose.yml -f docker-compose.dev.yml down`, rồi dừng Backend và Frontend ở host.

**Demo sau cutover**

```powershell
docker compose up -d --wait
docker compose ps
docker compose logs -f backend
docker compose up -d --build backend
docker compose up -d --build frontend
```

Khi đổi sang Development, dùng `docker compose down` trước. Cả hai lệnh `down` giữ volume PostgreSQL external và volume cấu hình pgAdmin.

## Kết quả phục hồi ngày 03/12/2026

- `pg_dump` định dạng custom và kiểm kê nội dung dùng chung snapshot READ ONLY. Archive **109.528 byte**, SHA-256 `f0382a0fe21e896b67cfac657dba77b132340e97fa07c06b4bb9d0af6c066777`. Bản kiểm chứng nằm trong `.chargeops-backups/2026-12-03/chargeops.backup`, được Git bỏ qua. Archive chứa dữ liệu thật. Cần lưu ở nơi sao lưu có kiểm soát trước khi chạy Maven clean.
- `pg_restore --list` đọc được archive. `pg_restore --exit-on-error --single-transaction` thành công với image PostgreSQL 18.4 và volume `chargeops_pgdata_restore_verified_20261203`. Container kiểm tra đã được dừng. Credential PostgreSQL dùng cho thử nghiệm sẽ được bố trí riêng ở cutover. Logical dump theo database không sao lưu role toàn cụm hoặc mật khẩu máy chủ PostgreSQL.
- **29 bảng, 216 dòng** khớp cả số lượng và nội dung. Mỗi bảng được kiểm tra bằng hash SHA-256 của tập hash dòng JSONB đã sắp xếp, giữ cả dòng trùng và chuẩn hóa timezone UTC. Kiểm tra bao gồm hash mật khẩu ứng dụng, 1 ADMIN, 6 OPERATOR, 1 DRIVER, 16 trạm, 45 cổng, 2 mẫu xe và 1 membership. Bảng payment có **0 đơn** ở cả hai phía.
- **91 index** hợp lệ. Hai sequence khớp giá trị và cờ `is_called`. Cả hai phía có **60 CHECK, 42 FK, 179 NOT NULL, 29 PK, 12 UNIQUE** hợp lệ và được thực thi. DDL khớp sau khi chuẩn hóa 31 biểu diễn tương đương của cast mảng trong CHECK và partial index. Extension `pgcrypto 1.4` và `plpgsql 1.0` khớp. Kiểm tra lại sau restart xác nhận các liên kết operator, trạm, cổng, xe và membership toàn vẹn.
- Flyway giữ nguyên **16 bản ghi**, gồm baseline V4 đã tồn tại và V5–V19 thành công. Checksum và dữ liệu history khớp. Nguồn và đích dùng UTF-8. Locale mặc định là `English_United States.1252` trên Windows và `en_US.utf8` trên Linux. Cần kiểm tra tìm kiếm và sắp xếp tiếng Việt trong ứng dụng khi cutover.

### Số dòng từng bảng

| Bảng | Windows | Docker |
| --- | ---: | ---: |
|`public.ai_conversations` | 2 | 2 |
|`public.ai_messages` | 19 | 19 |
|`public.ai_pending_actions` | 0 | 0 |
|`public.blog_posts` | 0 | 0 |
|`public.brands` | 2 | 2 |
|`public.connector_types` | 3 | 3 |
|`public.connectors` | 45 | 45 |
|`public.driver_memberships` | 1 | 1 |
|`public.favorites` | 0 | 0 |
|`public.flyway_schema_history` | 16 | 16 |
|`public.membership_config` | 1 | 1 |
|`public.operator_allowed_brands` | 6 | 6 |
|`public.operator_profiles` | 6 | 6 |
|`public.otp_verifications` | 7 | 7 |
|`public.payment_orders` | 0 | 0 |
|`public.refresh_tokens` | 54 | 54 |
|`public.review_media` | 1 | 1 |
|`public.reviews` | 1 | 1 |
|`public.route_plans` | 0 | 0 |
|`public.route_stops` | 0 | 0 |
|`public.station_images` | 20 | 20 |
|`public.station_report_media` | 0 | 0 |
|`public.station_reports` | 0 | 0 |
|`public.stations` | 16 | 16 |
|`public.trips` | 0 | 0 |
|`public.user_vehicles` | 2 | 2 |
|`public.users` | 8 | 8 |
|`public.vehicle_connector_types` | 4 | 4 |
|`public.vehicles_infor` | 2 | 2 |

## Kế hoạch cutover đã duyệt

1. Chốt cửa sổ bảo trì. Ngắt các nguồn ghi, dừng Backend và Frontend standalone, ngừng các job ghi và kiểm tra phiên DB để bảo đảm không có writer còn hoạt động. Ghi nhận webhook hoặc đơn đang xử lý.
2. Tạo backup cuối từ Windows, phục hồi vào volume đích mới với PostgreSQL 18.4, đối chiếu schema, lịch sử, dữ liệu cùng snapshot và credential kết nối. Giữ archive, volume thử và database Windows.
3. Trỏ root `.env` vào volume đích, giữ `CHARGEOPS_FLYWAY_ENABLED=false`, rồi chạy PostgreSQL, pgAdmin, Backend và Frontend để kiểm tra health, login, BFF và Android qua LAN. Chỉ dừng ngrok standalone ngay trước khi bật agent Docker cùng domain. Giữ nguyên URL webhook PayOS.
4. Kiểm tra public API, inspector và webhook bằng payload thử vô hại, sau đó mở lại traffic. Đối soát webhook và thanh toán đến trong cửa sổ chuyển đổi.

**Rollback.** Nếu Docker chưa nhận ghi, dừng Docker app và ngrok, giữ volume, chạy lại Backend và Frontend standalone với PostgreSQL Windows rồi bật ngrok standalone. Nếu Docker đã nhận ghi, dừng ghi ở cả hai phía, sao lưu DB Docker và đối soát dữ liệu mới, đặc biệt payment và membership, trước khi chuyển lại. Tránh `docker compose down -v`.

## Kiểm thử hai chế độ

- `docker compose config --quiet` hợp lệ. Bản Compose Development liệt kê `postgres`, `pgadmin`, `ngrok` và trỏ ngrok tới `host.docker.internal:8080`. HTTP GET từ container tới Backend Windows qua host.docker.internal trả 200. Bản Demo trỏ ngrok tới `backend:8080`.
- Với volume smoke test riêng, Development chạy PostgreSQL và pgAdmin đạt healthcheck. Demo chạy PostgreSQL, pgAdmin, Backend và Frontend đạt healthcheck, giữ Flyway V19 trên cùng volume. `docker compose build backend` và `docker compose build frontend` chạy riêng đều thành công. Backend API và trang đăng nhập trả HTTP 200.
- Đăng nhập ADMIN và BFF đã được kiểm thử trong lần smoke test nền với tài khoản giả lập. Không dùng tài khoản thực để đăng nhập trong bản phục hồi. Chưa có kết quả trên Android vật lý.
- Domain ngrok hiện có được kiểm tra qua agent standalone. Public GET trả HTTP 200. Webhook POST với payload rỗng và không có chữ ký trả HTTP 400. Không phát sinh đơn hoặc giao dịch. Chưa chạy tunnel công khai bằng agent Docker vì cần duyệt cutover.

## Cutover chính thức ngày 03/12/2026

Hệ thống chuyển sang **Demo bằng Docker Compose**. Cả Demo và Development trỏ tới volume `chargeops_pgdata_official`, chứa PostgreSQL 18.4 và database `ev_charging_system_db`. Backend standalone và ngrok standalone đã dừng. Frontend standalone không chiếm cổng tại thời điểm chuyển. PostgreSQL Windows vẫn được giữ làm nguồn dự phòng. Cấu hình IDE hiện dùng PostgreSQL Docker qua `127.0.0.1:15432` khi chạy Development.

### Bản sao cuối và dữ liệu

Hai kết nối pgAdmin Windows đang idle, không có transaction, được đóng trước khi chụp bản sao cuối. Tại thời điểm xuất snapshot, không còn kết nối client nào khác đến database nguồn. `pg_dump` và đối chiếu nguồn dùng cùng snapshot chỉ đọc. Archive cuối ở `.chargeops-backups/cutover-final/chargeops.backup` có **109.528 byte**, SHA-256 `112334ccf1240c3c0b0a0c6692ae9a5c69337450a3c7b9ab9d6fab0c4ba904af`. File archive, manifest xác minh và bản cấu hình Windows dùng để quay lui đều nằm trong thư mục local được Git bỏ qua.

`pg_restore --exit-on-error --single-transaction` thành công. **29 bảng, 216 dòng**, constraints, **91 index**, **2 sequence**, extension và **16 bản ghi Flyway** khớp nguồn trước khi mở lại hệ thống. Bảng đối chiếu trong phần phục hồi thử có cùng số dòng từng bảng với snapshot cuối. So sánh nội dung bằng hash từng dòng và DDL chuẩn hóa biểu diễn phép ép kiểu. Flyway vẫn giữ baseline V4 và lịch sử V5–V19, giữ `FLYWAY_ENABLED=false` cho lần chuyển.

### Kết quả kiểm thử

| Hạng mục | Kết quả |
| --- | --- |
| Healthcheck | PostgreSQL, pgAdmin, Backend, Frontend và ngrok đều healthy khi đưa Demo lên. Healthcheck ngrok xác minh domain từ API inspector nội bộ. |
| Đăng nhập và quản lý | ADMIN sẵn có đăng nhập qua Next.js BFF HTTP 200. Danh sách operator và trạm qua BFF HTTP 200. DRIVER kiểm thử đăng nhập HTTP 200. |
| Tìm kiếm và gợi ý | Tìm “Xuân Mai” HTTP 200, trả 2 trạm. Chi tiết trạm HTTP 200. Gợi ý HTTP 200, chế độ NEARBY. |
| Membership và quota | HTTP 200. Một lần gợi ý thành công đưa FREE của DRIVER thử từ 30 xuống 29. |
| PayOS | Tạo link HTTP 200 và có checkout URL. Hủy đơn chưa thanh toán HTTP 200, đơn `CANCELLED`. Không chuyển tiền. |
| ngrok và webhook | Public GET HTTP 200 trên domain hiện tại. POST webhook thiếu chữ ký trả HTTP 400 với `error.payment-webhook-invalid`. Giữ nguyên URL webhook đã đăng ký. |
| Ghi dữ liệu | Bản ghi DRIVER thử có 1 ở Docker và 0 ở Windows. Các tài khoản và xe thử đã được soft-delete. Đơn thử đã hủy được giữ trong lịch sử. |
| Locale | Sắp xếp theo tên trạm, thương hiệu, mẫu xe và số kết quả tìm “Xuân Mai” khớp trên dữ liệu đã kiểm tra giữa Windows và Docker. |
| Mobile | `EXPO_PUBLIC_API_BASE_URL=http://192.168.2.106:8080/api`. Kiểm tra HTTP 200 qua IP LAN từ máy host. Thiết bị Android vật lý chưa kết nối để chạy thử. |
| Development ↔ Demo | Chuyển cấu hình và giữ cùng dữ liệu đã được thử trên volume smoke. Hệ thống chính thức đang ở Demo. |
| Persistence và rebuild | Đơn thử đã hủy vẫn còn sau khi restart PostgreSQL chính thức. Cả năm dịch vụ trở về healthy. Lệnh build riêng Backend và Frontend đều thành công. |

### Truy cập pgAdmin và Mobile

- **pgAdmin** mở tại `http://localhost:5050`. Đăng nhập pgAdmin bằng email và password local trong root `.env` dưới `PGADMIN_DEFAULT_EMAIL` và `PGADMIN_DEFAULT_PASSWORD`.
- Trong nhóm **ChargeOps**, chọn **ChargeOps - PostgreSQL Docker (chinh thuc)**. Host `postgres`, port `5432`, database `ev_charging_system_db`, username `postgres`. Khi pgAdmin hỏi mật khẩu PostgreSQL, dùng giá trị `POSTGRES_PASSWORD` từ root `.env`. IDE trên Windows dùng host `127.0.0.1` và port `15432` khi Development đang chạy.
- **Android thật** kết nối cùng Wi-Fi với máy chạy Docker. Mở `http://192.168.2.106:8080/api/public/blog-posts?size=1` trong trình duyệt điện thoại để xác minh đường mạng. Trong thư mục `mobile`, chạy `npx.cmd expo start --lan`, quét QR bằng Expo Go và đăng nhập DRIVER. Nếu IP Windows đổi, cập nhật `EXPO_PUBLIC_API_BASE_URL` rồi khởi động lại Expo. Kiểm tra Windows Firewall mạng Private nếu điện thoại không kết nối được.

### Lệnh dùng hằng ngày

| Công việc | Lệnh hoặc thao tác |
| --- | --- |
| Bật Development | `docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d postgres pgadmin`, chạy Backend trong IDE và `npm run dev` trong frontend, sau đó `docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d ngrok` |
| Bật Demo | `docker compose up -d --wait` |
| Dừng | Demo dùng `docker compose down`. Development dùng `docker compose -f docker-compose.yml -f docker-compose.dev.yml down` và dừng IDE/frontend |
| Rebuild Backend | `docker compose up -d --build backend` |
| Rebuild Frontend | `docker compose up -d --build frontend` |
| Xem trạng thái và log | `docker compose ps`, `docker compose logs -f backend` hoặc `docker compose logs -f ngrok` |
| Mở pgAdmin | `http://localhost:5050` |
| Mở Mobile | `npx.cmd expo start --lan` trong thư mục mobile |
| Backup và restore | Dùng archive custom và phục hồi thử trên volume riêng theo mục dưới |
| Rollback | Dừng ghi, sao lưu Docker, đối soát dữ liệu mới, sau đó dùng bản cấu hình Windows giữ trong thư mục backup |

### Backup và phục hồi

Tạo backup trên volume hiện tại qua PostgreSQL container, sau đó chép file nhị phân ra host:

```powershell
$backupName = "chargeops-$(Get-Date -Format yyyyMMdd-HHmmss).backup"
docker compose exec -T postgres pg_dump -U postgres -d ev_charging_system_db -Fc -f "/tmp/$backupName"
docker compose cp "postgres:/tmp/$backupName" ".chargeops-backups/$backupName"
Get-FileHash ".chargeops-backups/$backupName" -Algorithm SHA256
```

Để phục hồi thử, dùng shell riêng. Chọn **tên volume và tên database mới**, khác volume chính thức. Ví dụ sau chỉ chạy PostgreSQL trong project cô lập. Thay đường dẫn archive bằng bản cần kiểm tra:

```powershell
$env:POSTGRES_VOLUME = "chargeops_restore_$(Get-Date -Format yyyyMMddHHmmss)"
$env:POSTGRES_DB = "chargeops_restore_check"
docker volume create $env:POSTGRES_VOLUME
docker compose -p chargeops-restore up -d --wait postgres
docker compose -p chargeops-restore cp ".chargeops-backups/cutover-final/chargeops.backup" "postgres:/tmp/chargeops.backup"
docker compose -p chargeops-restore exec -T postgres pg_restore --list /tmp/chargeops.backup
docker compose -p chargeops-restore exec -T postgres pg_restore -U postgres -d chargeops_restore_check --single-transaction --exit-on-error /tmp/chargeops.backup
docker compose -p chargeops-restore down
```

Dùng shell mới khi quay lại vận hành. Đối chiếu schema, counts, hash, sequence và Flyway trước khi dùng bản phục hồi. Luồng rollback Windows yêu cầu dừng ghi và đối soát các bản ghi đã phát sinh từ lúc cutover. Backup cuối là điểm khôi phục trước cutover, còn dữ liệu mới đang ở volume Docker chính thức.
