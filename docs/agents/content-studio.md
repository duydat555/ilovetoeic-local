# Xưởng nội dung AI (Content Studio, chỉ dành cho admin)

Trang `/admin/studio`. Admin tải một tệp âm thanh/video để AI tách thành bài luyện nghe có phụ đề, hoặc nhờ AI soạn câu hỏi TOEIC Part 5. Mọi thứ là **bản nháp** trong bảng `studio_projects` cho đến khi admin bấm Xuất bản. Phụ thuộc AI local, xem `local-ai.md`.

## Luồng

1. **Luyện nghe từ tệp.** `POST /api/v1/studio/projects/upload?filename=&title=&language=` (body là tệp thô, tối đa 200 MB, ghi thẳng ra đĩa tại `MEDIA_DIR/studio/<id>/source.<ext>`, không cần multipart). Backend tạo dự án `processing` rồi chạy nền:
   - ai-service `POST /media/transcribe`: ffmpeg đọc tệp → Whisper có mốc thời gian từng từ → `app/media/sentences.py` gom thành câu (cắt ở dấu câu, quãng nghỉ >0,9s, hoặc quá 14s/28 từ; câu <1,2s được gộp).
   - ai-service `/text/studio_enrich` (6 câu/lượt): bản dịch tiếng Việt + 2-4 từ cần điền. Từ cần điền bắt buộc có trong câu, thiếu thì lấy từ nội dung dài nhất. Lượt nào lỗi thì câu đó để trống bản dịch và dự án vẫn dùng được ("Dịch các câu còn thiếu").
   - Đo thực tế: 23s âm thanh → xong trong ~20s.
2. **Soạn câu hỏi.** `POST /projects/questions` (chủ đề, số câu ≤12, level 1-5, trọng tâm). ai-service sinh theo lượt 4 câu, rồi `studio_verify` cho model tự giải lại: **câu nào đáp án khác khóa thì bị loại** (số bị loại hiện ở trình soạn). Backend loại thêm câu trùng ý (độ giống từ ≥0,6) và gửi các câu đã có cho lượt sau để tránh lặp. Đo thực tế: ~110s cho 5 câu.
3. **Chỉnh sửa.** Dự án luyện nghe có timeline kiểu CapCut (`components/studio/Timeline.tsx`): kéo cạnh để đổi thời gian, kéo khối để dời, cắt tại thanh đỏ (S), gộp, thêm, xóa, hoàn tác/làm lại, lặp một câu, thu phóng, sóng âm (giải mã trong trình duyệt, bỏ qua nếu tệp >80 MB). Luật chỉnh (không vượt hàng xóm, độ dài tối thiểu 0,3s) là hàm thuần trong `timelineLogic.ts`, có test. Trên điện thoại kéo khối bị tắt để cuộn được, dùng nút ±0,1s ở từng câu.
4. **Word.** Xuất/nhập `.docx` (`app/services/studio_docx.py`, thư viện `python-docx`): bảng `# | Bắt đầu | Kết thúc | English | Tiếng Việt | Từ cần điền` cho luyện nghe; `1. câu / A..D / Answer: B / Explanation:` cho câu hỏi (nhận cả "Đáp án:", "Giải thích:"). Nhập chỉ **đọc** tệp và đưa vào trình soạn (hoàn tác được, chưa lưu), không ghi DB.
5. **Xuất bản.** `POST /projects/{id}/publish`, trong một transaction:
   - Luyện nghe → `listening_sets` + `listening_sentences` (id `studio-<8 ký tự>`, `audio_url` dạng tương đối `/media/studio/...`). Trình phát của học viên chỉ hỗ trợ YouTube hoặc âm thanh, không phát tệp video trực tiếp, nên bài từ video được xuất bản là **chỉ âm thanh** (`has_video=0`, dùng tiếng của chính tệp mp4); trình soạn của admin vẫn hiện video. Bắt buộc mỗi câu có nội dung, bản dịch và từ cần điền; học viên thấy ngay.
   - Câu hỏi → `tests` (id `ai-<8 ký tự>`, source "AI Studio") + `questions` (Part 5, số câu từ 101). Có tùy chọn **ẩn**: đề hiện sẽ xuất hiện trong danh sách đề thi và vào ngân hàng "Luyện theo Level" theo level đã chọn (cache tổng kết level giữ tối đa 10 phút).
   - Dự án đã xuất bản chỉ đọc; sửa tiếp sẽ không đổi bộ đã xuất bản. Không cho xóa dự án luyện nghe đã xuất bản (vì dùng chung tệp âm thanh).

## Quy tắc và lưu ý

- Mọi endpoint dùng `require_admin`. Tệp chỉ có tên do server đặt (`source.<ext>`, phần mở rộng trong danh sách cho phép), id dự án phải là UUID, nên không có path traversal.
- Migration `20261110_01_add_studio_projects.sql` chỉ thêm bảng (đã sao lưu DB trước khi áp dụng). `server/static/media/` nằm trong `.gitignore`.
- Chất lượng AI: bản dịch tốt nhưng đôi khi dùng từ chưa tự nhiên; câu hỏi sinh ra vẫn có thể mơ hồ dù đã qua kiểm tra chéo, **admin phải đọc lại trước khi xuất bản**. Học viên chưa xem được hình của video (xem trên).
- Chưa làm: Part 6/7 và câu hỏi nghe, tạo đề trọn bộ, tách giọng người nói, tự canh lại mốc thời gian sau khi sửa lời, nhập Word cập nhật vào bản đã xuất bản.

## Test

- `ai-service/tests/test_studio.py` (gom câu, từ cần điền, lọc câu hỏi, kiểm tra chéo, ffmpeg thật), `server/tests/test_studio.py` (Word hai chiều, tải lên, công việc nền, xuất bản), `client/tests/studio-timeline.test.mjs` (`docker compose exec -T frontend node --test tests/studio-timeline.test.mjs`).
- Trình duyệt thật: `client/tests/studio-editor.browser.mjs`, dữ liệu giả lập hoàn toàn. Container frontend là Alpine nên Chromium của Playwright không chạy; cài `apk add chromium` rồi `docker compose exec -T -e CHROMIUM_PATH=/usr/bin/chromium frontend node tests/studio-editor.browser.mjs`.
