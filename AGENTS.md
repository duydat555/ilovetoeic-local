# Local development repository

This repository is duydat555/ilovetoeic-local, for development on a local machine only.
Do not deploy to VPS, configure production services, or connect to production databases.
The inherited production documentation below is reference material for the source project.
The deployment workflow is disabled (deploy.yml.disabled). Push changes only to ilovetoeic-local.

# Project collaboration rules

Đây là **dự án phát triển local** (repo `duydat555/ilovetoeic-local`, chạy trên máy cá nhân bằng Docker), **không phải production**. Repo này không vận hành VPS, domain `ilovetoeic.com` hay người dùng thật nào. Dự án gốc (TOEICMaster / ilovetoeic.com) chỉ là tài liệu tham khảo. Vẫn giữ kỷ luật kỹ thuật: tránh breaking change không cần thiết, backup DB local trước thao tác phá huỷ (drop/import lại), luôn cân nhắc edge case.

Chi tiết theo từng mảng được tách trong `docs/agents/`. Dựa vào loại task đang làm, đọc đúng file tương ứng trước khi bắt đầu:

| Task liên quan tới... | Đọc file |
|---|---|
| Schema DB, migration, backup, connection pool, cache DB | `docs/agents/database.md` |
| Deploy, CI/CD, VPS, secrets (chỉ tham khảo từ dự án gốc, không áp dụng cho repo local) | `docs/agents/deployment.md` |
| Khởi động frontend, màn hình trắng, lỗi tải trang | `docs/agents/frontend-startup.md` |
| Ứng dụng React Native, Swift, điều hướng native và chia sẻ code web/mobile | `docs/agents/mobile-app.md` |
| Thiết kế giao diện app mobile: khung màn hình, nút quay lại, nút gọn/menu, thẻ vs danh sách, biểu mẫu, bong bóng chat | `docs/agents/mobile-design.md` |
| Modal, dialog, animation, motion | `docs/agents/ui-motion.md` |
| API endpoint, cache logic, performance backend | `docs/agents/backend-api.md` |
| Thách đấu Arena, ghép trận, cược XP, phòng chơi | `docs/agents/arena.md` |
| Bôi đen dịch AI, từ điển ngữ cảnh, lemmatization | `docs/agents/highlight-to-translate/README.md` |
| Luyện theo Levels, phân loại độ khó, ngân hàng câu sai | `docs/agents/practice-by-level/README.md` |
| Dashboard tiến độ, XP/Streak, Phân tích AI & BXH | `docs/agents/progress-gamification/README.md` |
| Lưu câu hỏi, bộ lọc Đã lưu | `docs/agents/saved-questions.md` |
| Toolbar, highlight, nét vẽ và ghi chú trong bài thi | `docs/agents/exam-annotations.md` |

## Quy tắc an toàn (áp dụng chung, luôn đọc trước khi sửa gì)

- Không deploy lên VPS, không cấu hình dịch vụ production, không kết nối DB production. Workflow deploy đã tắt (`.github/workflows/deploy.yml.disabled`).
- Chỉ push lên `duydat555/ilovetoeic-local` và chỉ khi được yêu cầu. Repo này là **public**: không commit secret, `.env`, keystore/`.p12`, dump DB hay token.
- DB local được import từ dump của dự án gốc nên có thể chứa email người dùng thật: không commit dump, không đưa dữ liệu ra ngoài. Backend hiện được mở ra internet qua Tailscale Funnel cổng 8443 cho app mobile (`https://mac-mini-cua-le.tailaac89a.ts.net:8443`); tắt bằng `tailscale funnel --https=8443 off` khi không cần.
- Giao diện mobile phải được soi bằng ảnh phóng to theo checklist (padding đều, khoảng cách, dàn hai đầu, cắt chữ, đồng nhất với thành phần anh em) ở mọi trạng thái trước khi bàn giao; lỗi bố cục lặp lại phải thành luật trong `mobile/tests/helpers/ui-audit.ts`, xem `docs/agents/mobile-app.md` mục "Quy tắc kiểm chứng".
- Không được kết luận "đã hoạt động" chỉ vì code xong: mọi sửa lỗi/tính năng mobile phải có test kiểm chứng (đỏ khi bỏ bản sửa) và chạy thật trên máy ảo, xem `docs/agents/mobile-app.md` mục "Quy tắc kiểm chứng".
- Không hardcode secret/API key/password vào code hoặc commit. Nếu phát hiện secret bị lộ, báo ngay và đề xuất rotate.
- Trước khi merge, phải chạy `npm run build` (client) và kiểm tra server khởi động được không lỗi (có thể chạy trong container, xem `docs/agents/local-docker.md`).
- Nếu task chạm vào nhiều mảng cùng lúc (ví dụ vừa sửa API vừa động tới DB), đọc tất cả file liên quan trong bảng trên trước khi code.
- Khi thêm domain rule mới không thuộc các mảng ở trên: tạo file mới trong `docs/agents/`, rồi thêm 1 dòng vào bảng routing này — không nhét thẳng vào AGENTS.md.
