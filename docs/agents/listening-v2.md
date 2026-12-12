# Luyện nghe v2: thư viện mới + khung bài học thống nhất (hợp đồng server ↔ client)

Thiết kế: `designs/listening-v2/` (DESIGN-NOTES.md là nguồn chính; ảnh chụp trong scratchpad `design-v2/FINAL-*.png`). Kế thừa `docs/agents/shadowing.md` (Shadowing, `/shadow/ws`, tiến độ `shadowing`). Dưới đây chỉ là phần API mới/mở rộng.

## 1. `GET /api/v1/listening/sets` (mở rộng, giữ nguyên mọi trường cũ)
Mỗi bộ bài thêm các trường (camelCase):
- `kind`: `"ets" | "video" | "podcast" | "other"`: `video` nếu `hasVideo`; `podcast` nếu bài Xưởng (id bắt đầu `studio-`) không có video; `ets` nếu id dạng `set-<năm>-t<n>-p<m>`; còn lại `other`.
- `part`: số 1-4 với bài ETS (suy từ id/trường part), ngược lại `null`.
- `durationS`: số giây (end_time lớn nhất của các câu) hoặc `null`.
- `noteCount`: số ghi chú từ vựng đã lưu của người dùng cho bộ bài.
- `modeProgress`: 5 kỹ năng, mỗi kỹ năng `{rate: 0..1, done: số câu đạt, best: điểm cao nhất|null}`:
  `shadowing` (mode `shadowing`), `dictation` (mode `dictation`), `choose` (gộp `mean_select`, `word_select`, `listen_check`: lấy mode có `rate` cao nhất), `copy` (mode `transcribe`), `full` (mode `listen_full`).
- `lastMode`, `lastSentenceIndex`, `lastStudiedAt` (ISO, theo bản ghi tiến độ mới nhất của bộ bài), hoặc `null`.
- `needsReview` (bool) + `weakCount` (số câu yếu): câu yếu = điểm tốt nhất < 50 (Shadowing, thang 0-100) hoặc < 5 (các chế độ thang 1-10), VÀ lần luyện gần nhất cách đây ≥ 2 ngày (VN).
- Tham số lọc/sắp xếp mới (tuỳ chọn, giữ tương thích): `kind`, `part`, `status` (`learning|new|done|review`), `sort` (`suggested|recent|difficulty|title`), `search`. Nếu client hiện còn tải hết rồi lọc thì vẫn chạy; ưu tiên lọc phía server khi có thể.

## 2. `GET /api/v1/listening/summary`
```json
{"todayDone": 14, "dailyGoal": 20, "streakDays": 6,
 "week": [{"date":"2026-11-11","done":true}, ... 7 ngày, ngày cuối là hôm nay],
 "resume": {"setId":"studio-73a45d69","title":"...","mode":"shadowing","sentenceIndex":46,"total":112,"rate":0.14,"hasVideo":false,"coverImage":null,"lastStudiedAt":"..."},
 "counts": {"shadowing":13,"dictation":9,"choose":6,"copy":3,"full":5},
 "reviewCount": 5}
```
- `todayDone`: số câu đạt hôm nay (VN) ở mọi chế độ (từ `sentence_scores[*].completedAt`). `dailyGoal` cố định 20.
- `streakDays`/`week`: ngày có hoạt động nghe (≥1 câu đạt hoặc bản ghi `last_studied_at` trong ngày).
- `resume`: bộ bài + chế độ + câu của bản ghi tiến độ mới nhất chưa hoàn thành; `null` nếu chưa học gì.
- `counts`: số bộ bài đã luyện theo từng kỹ năng; `reviewCount`: số bộ bài `needsReview`.

## 3. `POST /api/v1/listening/progress`
Cho phép lưu **vị trí** không kèm hoàn thành: body `{setId, mode, sentenceIndex, completed:false, score:0}` chỉ cập nhật `current_sentence_index` và `last_studied_at`, không đổi điểm/số câu hoàn thành/XP. Client gửi (debounce ~800 ms) khi người học đổi câu, để "Tiếp tục" quay lại đúng câu.

## 4. Client
- Thư viện: `client/src/pages/Listening/ListeningListPage.tsx` + `components/listening/library/*` theo `designs/listening-v2/library.html`.
- Khung bài học thống nhất: một khung cho cả 8 chế độ (`?mode=shadowing|dictation|watch|mean_select|word_select|listen_check|transcribe|listen_full`): công tắc 3 chế độ chính (Shadowing / Nghe chép / Chỉ xem) + menu "Luyện thêm" (Chọn nghĩa, Chọn từ, Nghe check, Chép cả câu, Nghe cả bài), theo `designs/listening-v2/lesson-unified.html`.
- Onboarding: thành phần `client/src/components/onboarding/CoachMarks.tsx` thay driver.js cho trang `/listening` và bài học: `<CoachMarks storageKey="listening-library" steps={[{target:'#id', title, body}]} />`, hiện lần đầu, đóng bằng Esc/X/"Bỏ qua", có animation vào/ra, lưu `localStorage` (try/catch), bỏ qua bước nếu phần tử không tồn tại.

## Trạng thái
Đang làm: thư viện (C1), khung bài học (C2), CoachMarks (C3). Server (S) đã xong, không đổi schema (`server/tests/test_listening_v2.py`). Điểm lệch/chi tiết so với hợp đồng:
- `/sets`: `part` giờ là số 1-4 hoặc `null` (không còn chuỗi "Part 3"); `lastSentenceIndex`/`lastStudiedAt` lấy theo bản ghi mới nhất ở MỌI chế độ (trước đây chỉ dictation), `lastSentenceIndex` là `null` khi chưa học. Tham số `part` nhận `3` hoặc `Part 3`. Lọc `kind|part|status|sort|search` chạy trong SQL trước khi phân trang (`total` đúng); `status`: `learning` = tiến độ cao nhất 0<..<100, `new` = 0/chưa có, `done` = >=100 ở bất kỳ chế độ, `review` = needsReview. `sort=suggested`: đang học (gần nhất) rồi bài mới rồi đã xong.
- Bài Xưởng (`studio-`): `kind` video/podcast, `part` null, bị loại khỏi lọc `part`, khỏi category `ets-*`/`partN-*` và khỏi `set_count` của category ETS (vẫn có trong "all").
- `POST /progress`: lưu vị trí khi `completed:false, score:0` KHÔNG kèm `reset:true`. Muốn gỡ một câu khỏi danh sách đã hoàn thành (nút "làm lại câu") client PHẢI gửi `reset: true` (trước đây là `completed:false`). `sentence_id` có thể rỗng khi chỉ lưu vị trí. Mọi chế độ (kể cả shadowing) đều áp dụng.
- `/summary`: cần đăng nhập; `streakDays`/`week`/`todayDone` tính từ dữ liệu tiến độ nghe (không dùng streak toàn app).
