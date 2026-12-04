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

## Chạy bằng Docker Compose

Chạy các lệnh ở thư mục gốc. Trên Windows dùng Docker Desktop ở chế độ Linux containers. Trên Ubuntu dùng Docker Engine và Compose v2.24.4 trở lên để dùng cấu hình HTTPS.

1. Tạo `.env.deploy` từ `.env.deploy.example`. Trên PowerShell dùng `Copy-Item .env.deploy.example .env.deploy` khi file đích chưa tồn tại. Trên Ubuntu dùng `cp -n .env.deploy.example .env.deploy` và `chmod 600 .env.deploy`.
2. Điền ba giá trị riêng cho `MYSQL_ROOT_PASSWORD`, `MYSQL_APP_PASSWORD` và `JWT_SECRET`. Trên Ubuntu có thể chạy `openssl rand -hex 32` riêng cho từng giá trị. Với bản thử giữ `APP_PORT=3001`, `FRONTEND_ORIGIN=http://localhost:3001` và `AI_MODE=mock`.
3. Khởi động và kiểm tra.

   ```text
   docker compose --env-file .env.deploy -f compose.deploy.yml up --build -d --wait
   docker compose --env-file .env.deploy -f compose.deploy.yml ps
   curl -fsS http://localhost:3001/ready
   ```

   Trên PowerShell có thể dùng `Invoke-RestMethod http://localhost:3001/ready`. Khi thấy `Connected`, mở [website thử](http://localhost:3001/). App kết nối `mysql:3306` qua mạng riêng. MySQL dùng volume `giasu2t-deploy_mysql_data` và không publish cổng.

### Schema và tài khoản

MySQL tự nạp [GiaSu2T_Final.sql](backend/GiaSu2T_Final.sql) từ `/docker-entrypoint-initdb.d` trong lần khởi động đầu trên volume trống. Khởi động lại sẽ dùng dữ liệu trong volume. Nếu đã có **volume của stack này** nhưng database còn trống, có thể nạp thủ công bằng lệnh sau. Chỉ dùng lệnh cho database mới.

```sh
docker compose --env-file .env.deploy -f compose.deploy.yml exec mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot < /docker-entrypoint-initdb.d/01-giasu2t.sql'
```

Trên Ubuntu, nhập thông tin admin và mật khẩu demo trong Bash. Biến đi vào container chạy lệnh một lần.

```bash
read -rp 'Email admin: ' ADMIN_EMAIL
read -rsp 'Mật khẩu admin: ' ADMIN_PASSWORD; printf '\n'
read -rsp 'Mật khẩu tài khoản demo: ' SEED_PASSWORD; printf '\n'
export ADMIN_EMAIL ADMIN_PASSWORD SEED_PASSWORD
docker compose --env-file .env.deploy -f compose.deploy.yml run --rm --no-deps -e ADMIN_EMAIL -e ADMIN_PASSWORD app npm run admin:create
docker compose --env-file .env.deploy -f compose.deploy.yml run --rm --no-deps app npm run seed:addresses
docker compose --env-file .env.deploy -f compose.deploy.yml run --rm --no-deps -e SEED_PASSWORD app npm run seed:demo
unset ADMIN_EMAIL ADMIN_PASSWORD SEED_PASSWORD
```

Trên Windows, đặt ba biến trong PowerShell bằng `$env:ADMIN_EMAIL = Read-Host 'Email admin'`, `$env:ADMIN_PASSWORD = Read-Host 'Mật khẩu admin' -MaskInput` và `$env:SEED_PASSWORD = Read-Host 'Mật khẩu demo' -MaskInput` (PowerShell 7). Dùng ba dòng `docker compose ... run` như trên, rồi chạy `Remove-Item Env:ADMIN_EMAIL,Env:ADMIN_PASSWORD,Env:SEED_PASSWORD`.

`admin:create` dành cho database chưa có admin. Hai tài khoản demo để thử nhanh là `demo.parent1@example.test` và `demo.tutor1@example.test`. Mở [trang đăng nhập](http://localhost:3001/login.html) và dùng mật khẩu đã đặt. Dừng bản chạy thử với `docker compose --env-file .env.deploy -f compose.deploy.yml down`. Lệnh này giữ volume cho lần chạy sau.

### Bật HTTPS trên Ubuntu

Trỏ DNS của tên miền về IP công khai của máy ảo và cho phép TCP 80/443 qua firewall của máy và nhà cung cấp. UDP 443 hỗ trợ HTTP/3 nếu được mở. Điền `SITE_DOMAIN` chỉ gồm tên miền và đặt `FRONTEND_ORIGIN=https://tên-miền` trong `.env.deploy`. Giữ cùng thư mục và tên dự án Compose để dùng lại volume MySQL.

```sh
docker compose --env-file .env.deploy -f compose.deploy.yml -f compose.https.yml up --build -d --wait
docker compose --env-file .env.deploy -f compose.deploy.yml -f compose.https.yml ps
curl -fsS https://tên-miền/ready
```

Cấu hình HTTPS bỏ ánh xạ cổng của app và đưa lưu lượng qua Caddy. Caddy lưu chứng chỉ và cấu hình trong hai volume riêng. Xem [điều kiện cấp HTTPS tự động](https://caddyserver.com/docs/automatic-https) nếu tên miền chưa cấp được chứng chỉ.
