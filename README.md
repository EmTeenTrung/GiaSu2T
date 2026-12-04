# Gia sư 2T

Ứng dụng quản lý trung tâm gia sư với frontend HTML/CSS/JavaScript, backend Node.js + Express và MySQL. Express phục vụ cả giao diện và API trên cùng cổng.

## Chạy trên máy phát triển

1. Cài Node.js 22 trở lên và MySQL 8.4.
2. Trên MySQL dành cho dự án, dùng [schema GiaSu2T_Final.sql](backend/GiaSu2T_Final.sql) để khởi tạo database mới. Nếu đã có database Gia sư 2T, kiểm tra schema hiện tại trước khi chạy script.
3. Trong thư mục `backend`, chạy các lệnh sau trên PowerShell.

   ```powershell
   npm.cmd ci
   if (-not (Test-Path .env.giasu2t)) { Copy-Item .env.example .env.giasu2t }
   ```

4. Điền host, cổng, user và mật khẩu MySQL phù hợp với máy của bạn trong `.env.giasu2t`. Đặt `JWT_SECRET` ngẫu nhiên ít nhất 32 ký tự. File này được Git bỏ qua.
5. Chạy `npm.cmd start` trong `backend` rồi mở [Gia sư 2T](http://localhost:3000/). Xem [trạng thái kết nối database](http://localhost:3000/ready).

Trên database mới, điền `ADMIN_EMAIL` và `ADMIN_PASSWORD` trong cấu hình local rồi chạy `npm.cmd run admin:create` từ `backend`. Chạy `npm.cmd run seed:addresses` để thêm danh mục địa bàn. Nếu cần dữ liệu demo, đặt `SEED_PASSWORD` rồi chạy `npm.cmd run seed:demo`.

Kiểm tra bằng `npm.cmd test` trong `backend` và `npm.cmd run check` trong `frontend`. Test tích hợp `npm.cmd run test:mysql` chạy trong `backend` và dùng MySQL 8.4 tạm trên Docker.

## Deploy demo bằng Vercel và TiDB Cloud

### 1. Tạo database demo TiDB

1. Tạo một **TiDB Cloud Starter tương thích MySQL** riêng cho demo. Mở **Connect**, chọn **Public** và lấy host, cổng (thường là `4000`) và tên user quản trị đầy đủ. Starter yêu cầu tiền tố của instance trong tên user, ví dụ `PREFIX.root`. Dùng lệnh MySQL Client mà Connect cung cấp cho hệ điều hành và giữ `--ssl-mode=VERIFY_IDENTITY`. [Kết nối TiDB Cloud](https://docs.pingcap.com/tidbcloud/connect-via-standard-connection-serverless/) · [Tiền tố user](https://docs.pingcap.com/tidbcloud/select-cluster-tier/?compatibility=mysql&plan=starter)
2. Từ thư mục gốc repo, tạo hai file SQL, thay `PREFIX` bằng tiền tố của instance.

   ```powershell
   npm.cmd --workspace backend run prepare:tidb -- PREFIX.giasu2t_app
   ```

3. Từ cùng thư mục, mở MySQL Client bằng lệnh ở bước 1. Trong `mysql>`, nạp schema vào database demo mới và tạo user riêng cho ứng dụng. Thay `PREFIX` và `MAT_KHAU_RIENG` bằng giá trị thực.

   ```sql
   SOURCE backend/build/tidb/GiaSu2T_TiDB.sql;
   CREATE USER 'PREFIX.giasu2t_app'@'%' IDENTIFIED BY 'MAT_KHAU_RIENG' REQUIRE SSL;
   SOURCE backend/build/tidb/grants.sql;
   ```

   Dòng `SET GLOBAL tidb_enable_check_constraint = ON` trong schema cần chạy thành công. Nếu cluster từ chối bật CHECK hoặc import báo lỗi, dừng tại đó và kiểm tra quyền/cấu hình cluster trước khi deploy. Bản TiDB giữ khóa ngoại, CHECK và UNIQUE, đồng thời dùng collation `utf8mb4_0900_ai_ci` cho so sánh không phân biệt hoa thường và dấu. TiDB không có trigger, nên `grants.sql` chỉ cấp `SELECT, INSERT` trên `audit_logs` cho user ứng dụng. Dùng đúng user riêng này trên Vercel. [CHECK trong TiDB](https://docs.pingcap.com/tidbcloud/constraints/) · [Tương thích MySQL](https://docs.pingcap.com/tidbcloud/mysql-compatibility/)

### 2. Điền biến và deploy Vercel

Import `EmTeenTrung/GiaSu2T`. Chọn **Root Directory `.`**, **Framework Preset Express**, **Node.js 22.x** và **Install Command `npm ci`**. Giữ **Build Command** và **Output Directory** mặc định. Bật **Automatically expose System Environment Variables** để app nhận `VERCEL=1`. Vercel phục vụ HTML, CSS và JavaScript đã có trong `public/`. Express phục vụ `/api`, `/health` và `/ready` trên cùng domain. Có thể chạy `npm run build` ở máy local để kiểm tra mã giao diện. [Express trên Vercel](https://vercel.com/docs/frameworks/backend/express)

| Biến | Giá trị |
| --- | --- |
| `DB_ENGINE` | `tidb` |
| `DB_HOST`, `DB_PORT` | Host công khai và cổng từ Connect |
| `DB_NAME` | `giasu2t` |
| `DB_USER`, `DB_PASSWORD` | `PREFIX.giasu2t_app` và mật khẩu đã đặt |
| `DB_TLS` | `1` để xác minh chứng chỉ và hostname qua CA tin cậy của Node.js |
| `JWT_SECRET` | Chuỗi ngẫu nhiên ít nhất 32 ký tự |
| `FRONTEND_ORIGIN` | URL Vercel thực tế, ví dụ `https://giasu2t.vercel.app` |
| `AI_MODE` | `mock` |

### 3. Tạo admin, seed và kiểm tra

Tạo `backend/.env.tidb-demo` trên máy và điền các biến `DB_*` giống Vercel. Thêm `GIASU_TIDB_DEMO_HOST` bằng đúng `DB_HOST`, cùng `ADMIN_EMAIL`, `ADMIN_PASSWORD` và `SEED_PASSWORD` do bạn đặt. Từ thư mục gốc, chạy:

```powershell
npm.cmd ci
cd backend
node --env-file=.env.tidb-demo scripts/audit-database.js
node --env-file=.env.tidb-demo scripts/create-admin.js
node --env-file=.env.tidb-demo scripts/seed-address-catalog.js
node --env-file=.env.tidb-demo scripts/seed-demo.js
```

Chỉ tiếp tục seed khi audit không có lỗi. Hai script tạo admin và seed demo yêu cầu hostname TiDB được ghim chính xác, database `giasu2t` và TLS. Dùng terminal chưa đặt biến kết nối đến database khác. File `.env.tidb-demo` được Git bỏ qua.

Mở `/ready` trên domain Vercel. Sau khi nhận `Connected`, thử `/api/subjects` và `/login.html`. Đăng nhập bằng admin đã tạo hoặc `demo.parent1@example.test` / `demo.tutor1@example.test` với `SEED_PASSWORD`.

Test tích hợp TiDB trên Windows dùng `docker pull pingcap/tidb:v8.5.4`, sau đó chạy `$env:GIASU_TEST_ENGINE='tidb'` và `npm.cmd run test:mysql` trong `backend`. Xóa biến `GIASU_TEST_ENGINE` để quay về test MySQL.
