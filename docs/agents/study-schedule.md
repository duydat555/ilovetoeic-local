# Thời khóa biểu học (Phase C)

Code: `server/app/services/schedule.py` (logic thuần, không DB/mạng), `server/app/routers/schedule.py` (API + vòng nhắc học), migration `server/migrations/20261112_01_add_study_schedule.sql`, test `server/tests/test_schedule.py`.

## Bảng (chỉ CREATE TABLE IF NOT EXISTS)
| Bảng | Ghi chú |
|---|---|
| `study_plans` | id, user_id, title, goal, summary, start_date, end_date, `status` (active/archived), `source` (ai/manual). Mỗi user chỉ nên có 1 plan active. |
| `study_sessions` | id, plan_id (NULL nếu thêm tay), user_id, session_date, start_time, minutes, activity, part, level, title, note, `status` (planned/done/skipped), completed_at, auto_completed. |

Migration phải backup DB rồi mới apply (xem `database.md`).

## Quy tắc buổi học (dùng chung `clean_session`)
- activity thuộc: practice_level, mock_test, listening, vocabulary, flashcards, grammar, speaking, writing, voice, custom.
- practice_level bắt buộc part 1-7 và level 1-5; activity khác giữ part/level nếu hợp lệ, không thì NULL.
- minutes kẹp 10-180; giờ bắt đầu 05:00-23:30; title <= 120, note <= 500.
- Trong một ngày: buổi trùng giờ bị bỏ (giữ buổi sớm hơn); tổng phút/ngày <= max(60, 2 x daily_minutes).
- Không xếp lịch vào ngày đã qua (POST /plans, POST /sessions, đổi ngày PATCH, adjust).

## Hợp đồng `normalize_plan(raw, start_date, daily_minutes)`
Đầu vào `raw` (AI): `{title, weeks 1-8, summary_vi, sessions:[{weekday 1=T2..7=CN, start_time "HH:MM", minutes, activity, part (0=không), level (0=không), title, note}]}` - sessions là MỘT tuần mẫu. Hàm bỏ buổi không hợp lệ (ghi vào `warnings` tiếng Việt), áp quy tắc trên, trải mẫu qua `weeks` tuần bắt đầu từ tuần của `start_date` (chỉ lấy ngày >= start_date). Không có buổi nào hợp lệ -> `ValueError("Kế hoạch không có buổi học hợp lệ.")`.

Đầu ra:
```json
{"title": "Kế hoạch 800 TOEIC", "summary": "...", "weeks": 4, "startDate": "2026-11-10", "endDate": "2026-12-06",
 "sessions": [{"date": "2026-11-10", "weekday": 2, "startTime": "19:00", "minutes": 30, "activity": "practice_level",
               "part": 5, "level": 2, "title": "Luyện Part 5 - Level 2", "note": ""}],
 "warnings": ["Đã bỏ buổi ... vì trùng giờ với buổi khác."]}
```
`endDate` là Chủ nhật của tuần cuối cùng.

## Endpoint (`/api/v1/schedule`, cần đăng nhập; flag `ai_voice` bật hoặc admin)
| Method | Path | Request -> Response |
|---|---|---|
| GET | `/week?start=YYYY-MM-DD` | -> `{start, end, sessions:[{id, planId, date, startTime, minutes, activity, activityLabel, part, level, title, note, status, autoCompleted, link}], completion:{done,total,rate}, activePlan:{id,title,goal,summary,startDate,endDate,source}\|null, suggestAdjust}`. Tự động đánh dấu done (auto_completed=1) trước khi trả. |
| POST | `/plans` | `{plan:{title, goal?, summary?, startDate, endDate, sessions:[{date,startTime,minutes,activity,part,level,title,note}]}, replaceActive:true}` -> `{planId, sessions, warnings}`. Validate lại toàn bộ; plan cũ bị archive, buổi `planned` tương lai của nó bị xóa (buổi đã qua/done giữ). Một transaction. |
| GET | `/plans` | -> `{plans:[{id,title,goal,summary,startDate,endDate,status,source,sessions,createdAt}]}` |
| DELETE | `/plans/{id}` | archive + xóa buổi planned tương lai. 404 nếu không phải của user. |
| POST | `/sessions` | `{date,startTime,minutes,activity,part?,level?,title,note}` -> session (planId null) |
| PATCH | `/sessions/{id}` | bất kỳ trường: date,startTime,minutes,activity,part,level,title,note,status -> session. `done` set completed_at. |
| DELETE | `/sessions/{id}` | `{ok:true}` |
| GET | `/export.ics?from=&to=` | mặc định hôm nay .. +8 tuần; `text/calendar`, attachment `ilovetoeic-lich-hoc.ics` |
| POST | `/adjust` | `{weekStart?}` -> `{weekStart, summary, changes:[{action, sessionId\|null, before\|null, after\|null, reason}]}` |
| POST | `/adjust/apply` | `{changes:[{action, sessionId, after:{date,startTime,minutes,activity,part,level,title,note}}]}` -> `{applied}` |

## Tự hoàn thành
practice_level ngày D done khi có >= 10 câu trả lời của part đó trong D (`user_question_activity`); flashcards done khi có lượt ôn trong D (`ai_flashcards.last_reviewed_at`). Chỉ buổi `planned` có ngày <= hôm nay (giờ Việt Nam). Thiếu bảng -> bỏ qua, không lỗi.
`suggestAdjust` = tuần trước có >= 3 buổi và tỉ lệ hoàn thành < 0.6.

## Điều chỉnh bằng AI
`POST /adjust` (cần `_allowed` của ai_text: flag + ai-service): tuần đích = tuần này nếu hôm nay là thứ Hai, ngược lại tuần sau (hoặc `weekStart`). Gửi `ai_router.post_task("plan_adjust", {context, last_week:{sessions, completion, accuracy_by_part}, sessions:[{index, weekday, start_time, minutes, activity, part, level, title, status}]}, timeout=180)`. ai-service trả `{summary_vi, changes:[{action keep|move|shorten|extend|replace|remove|add, session_index (-1 khi add), weekday, start_time, minutes, activity, part, level, title, reason_vi}]}`. Server đổi sang preview theo buổi cụ thể của tuần đích, validate lại (bỏ `keep`, buổi đã done, index sai/lặp, buổi trùng giờ, dữ liệu sai). Người dùng chọn các thay đổi giữ lại rồi gọi `/adjust/apply` (một transaction, kiểm tra quyền sở hữu từng sessionId; buổi không còn `planned` bị bỏ qua).

## Vòng nhắc học
`reminder_loop()` (đăng ký trong lifespan của `server/main.py`, hủy khi shutdown) chạy mỗi 60 giây qua `asyncio.to_thread`:
- `send_due_reminders`: buổi `planned` bắt đầu trong (now, now+15 phút], user có `notification_preferences.study_reminders = 1` (không có dòng = bật) -> `create_notification(..., dedupe_key="study-session:{id}")`.
- `send_adjust_nudges`: thứ Hai sau 08:00, user có plan active và tuần trước hoàn thành < 0.6 (>= 3 buổi) -> thông báo tới `/schedule`, `dedupe_key="plan-adjust:{monday}"`; chạy 1 lần/ngày/tiến trình.
- Mọi exception được log và nuốt, vòng không bao giờ crash (chưa apply migration thì chỉ log cảnh báo).
- Thông báo dùng type `reminder` (`NOTIFICATION_TYPES` chỉ có homework/achievement/reminder/system).

## .ics
RFC 5545: CRLF, gấp dòng 75 octet (không cắt giữa ký tự UTF-8), escape `, ; \` và xuống dòng, VTIMEZONE Asia/Ho_Chi_Minh (+07:00), UID `{id}@ilovetoeic`, `DTSTART;TZID=...`, `DURATION:PT{m}M`, VALARM `-PT15M`.

## Tự hoàn thành buổi Voice/Speaking
- `schedule.auto_complete(..., speaking_dates=())`: buổi `voice` hoặc `speaking` (đã tới ngày, đang `planned`) tự thành `done` nếu ngày đó có buổi shadowing (`user_listening_progress.mode = 'shadowing'`, giờ Việt Nam). Không còn đọc `speaking_sessions` (bảng giữ nguyên, không dùng).
- Link của buổi: `speaking` mở `/listening`, `voice` mở `/assistant`.

## Shadowing (server)

- `schedule.auto_complete(..., speaking_dates, listening_dates)`: buổi `listening` đã lên lịch tự chuyển `done` khi ngày đó (giờ Việt Nam) người dùng có tiến độ trong `user_listening_progress` (`last_studied_at` lưu UTC, router cộng 7 giờ khi gom theo ngày).
- Ngày có tiến độ chế độ `shadowing` cũng tính cho buổi `speaking`/`voice` (gộp vào `speaking_dates`).
- Truy vấn nằm trong try/except trong `_auto_complete_week` (`server/app/routers/schedule.py`): lỗi chỉ ghi log, không làm hỏng `/week`.
