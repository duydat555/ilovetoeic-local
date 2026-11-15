# Chạy local bằng Docker (Mac mini)

Stack gồm MySQL 8.0, Redis, backend FastAPI và frontend Vite. Chỉ dùng cho phát triển local, không liên quan production.

## Khởi động lần đầu

```bash
cp .env.example .env            # điền 3 giá trị bí mật, mỗi giá trị: openssl rand -hex 24
docker compose up -d mysql redis
# tạo DB rồi import dump (xem mục "Import dữ liệu"), tạo user toeic_app (mục dưới)
docker compose up -d backend frontend
```

| Dịch vụ | Địa chỉ | Ghi chú |
|---|---|---|
| Frontend | http://localhost:5173 | Vite dev, hot reload (mount `./client`) |
| Backend | http://localhost:8000 (`/docs`, `/api/v1/status`) | uvicorn `--reload` (mount `./server`) |
| MySQL | 127.0.0.1:3306, container `mysql-toeic` | volume `ilovetoeic_mysql-data` |
| Redis | chỉ trong mạng Docker | không lưu đĩa |

Tất cả cổng chỉ mở trên `127.0.0.1`. Muốn máy khác (laptop) truy cập thì đổi `127.0.0.1:` thành địa chỉ Tailscale/LAN trong `docker-compose.yml`, và cân nhắc kỹ vì backend đang mở CORS `*`.

## Voice Mode (ai-service nằm ngoài Docker)

`ai-service` chạy trực tiếp trên Mac (cần Metal/MLX), không chạy trong Docker. Backend container gọi tới nó qua `AI_PRIMARY_URL` (mặc định `http://host.docker.internal:8100`) với `AI_SERVICE_TOKEN` trong `.env`. Xem `docs/agents/local-ai.md`.

## Quy tắc quan trọng

- **Không tạo `server/.env` khi chạy Docker.** `app/config.py` nạp file đó với `override=True`, nó sẽ đè toàn bộ biến môi trường của container (DB_HOST, REDIS_HOST...).
- Backend kết nối bằng user `toeic_app` (chỉ có quyền trên `toeic_db`), không dùng root.
- `.env` ở thư mục gốc chứa mật khẩu và đã nằm trong `.gitignore`. Không commit, không dán vào chat.
- MySQL chạy `--skip-log-bin` (theo `database.md`: không bật binlog, tránh đầy đĩa).

## Import dữ liệu

Dump từ máy Windows nằm ở `~/Downloads/toeic_db/` (`toeic_db.sql`, `.sha256`, `source-row-counts.tsv`, `verify-row-counts.sql`).

1. Kiểm tra: `shasum -a 256 -c toeic_db.sql.sha256`.
2. Tạo DB **không dùng `IF NOT EXISTS`** để lệnh dừng nếu DB đã tồn tại (không ghi đè dữ liệu cũ):
   `docker exec mysql-toeic sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot -e "CREATE DATABASE toeic_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"'`
3. Import: `docker exec -i mysql-toeic sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot --default-character-set=utf8mb4 toeic_db' < toeic_db.sql`
4. Đối chiếu: chạy `verify-row-counts.sql` rồi so với `source-row-counts.tsv`. Kết quả mong đợi: **63 bảng, 74.482 dòng**.
5. Tạo user ứng dụng (mật khẩu lấy từ `DB_PASSWORD` trong `.env`, truyền qua stdin, đừng gõ trên dòng lệnh):
   `CREATE USER 'toeic_app'@'%' IDENTIFIED BY '<DB_PASSWORD>'; GRANT ALL PRIVILEGES ON toeic_db.* TO 'toeic_app'@'%';`

Không xóa `toeic_db` để chạy lại khi chưa chắc dữ liệu đích bỏ được. Nếu cần làm lại từ đầu: `docker compose down -v` (xóa volume, mất toàn bộ dữ liệu local).

## Lệnh thường dùng

```bash
docker compose ps
docker compose logs -f backend
docker compose exec frontend npm run build     # kiểm tra build trước khi merge (CLAUDE.md)
docker compose exec backend python tests/<file>.py
docker compose down                             # dừng, giữ dữ liệu
```

Media (audio bài nghe) không nằm trong repo; không có `server/static/media` thì phần phát audio nội bộ không có file.
