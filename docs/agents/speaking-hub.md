# ĐÃ GỠ: Speaking Hub (thay bằng `shadowing.md`)

Khu `/speaking` (kịch bản, nhiệm vụ, truyện, tranh luận, thử thách ngày, báo cáo, lịch sử, thẻ từ buổi nói) đã bị gỡ. Thay thế:
- Bài nghe nói theo: `/listening/:setId?mode=shadowing`, xem [`shadowing.md`](shadowing.md).
- Nói với AI: nút micro và chế độ giọng nói ngay trong Trợ lý `/assistant` (relay `/api/v1/ai/voice/ws` không có `kind`, `settings.conversation_id` nối vào cuộc chat đang mở).
- `/voice` và `/speaking/*` chỉ còn là chuyển hướng về `/assistant` (trong `client/src/App.tsx`).

Đã xóa: `server/app/routers/speaking.py`, `services/speaking_content.py`, `services/speaking_store.py`, phần lưu phiên/XP/thống kê âm của Hub trong `ai_voice.py` (relay chỉ còn lọc settings cũ, bỏ `kind/ref/plan`), toàn bộ `client/src/pages/Speaking`, `components/speaking`, `services/speaking.ts`, và các trường nhiệm vụ trong `voiceReducer`.

Còn lại trong code nhưng không dùng nữa:
- ai-service: `app/voice/` phần kế hoạch/nhiệm vụ/báo cáo (`plan_prompt`, `missions.py`, `report.py`, `fluency.py`, `sounds.py`, sự kiện `mission_update`/`help`/`rescue_ack`, task `speak_help`, `session_report`, `mission_check`, `scenario_generate`) cùng test `tests/test_speaking_hub.py`, `tests/test_speaking_tasks.py`. Client và relay không gửi `kind/plan` nữa nên các nhánh này không chạy.
- Các bảng `speaking_*` (migration `20261116_01_add_speaking_hub.sql`) giữ nguyên, không ai ghi hay đọc. Không DROP khi chưa có quyết định riêng và bản sao lưu.
- `schedule.auto_complete(..., speaking_dates=())` giữ tham số; router chỉ truyền ngày shadowing (từ `user_listening_progress`).

Muốn dọn tiếp: xóa code `app/voice/` nói trên trong một đợt riêng, cùng test của nó.
