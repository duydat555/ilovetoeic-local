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
   - Luyện nghe → `listening_sets` + `listening_sentences` (id `studio-<8 ký tự>`, `audio_url` dạng tương đối `/media/studio/...`). Ba trường hợp: **tệp video tải lên** → `has_video=1`, `video_source_type='file'`, `video_url` mỗi câu = chính tệp đó (trình phát của học viên dùng thẻ `<video>`, xem `MediaStage.tsx`, `isPlayableVideoFile`); **link YouTube** → `youtube` (xem dưới); **tệp âm thanh** → `audio_only`, không có video. `cover_image` = ảnh bìa của dự án (xem dưới), hiện ở thư viện luyện nghe. Bắt buộc mỗi câu có nội dung, bản dịch và từ cần điền; học viên thấy ngay.
   - Câu hỏi → `tests` (id `ai-<8 ký tự>`, source "AI Studio") + `questions` (Part 5, số câu từ 101). Có tùy chọn **ẩn**: đề hiện sẽ xuất hiện trong danh sách đề thi và vào ngân hàng "Luyện theo Level" theo level đã chọn (cache tổng kết level giữ tối đa 10 phút).
   - Dự án đã xuất bản chỉ đọc; sửa tiếp sẽ không đổi bộ đã xuất bản. Không cho xóa dự án luyện nghe đã xuất bản (vì dùng chung tệp âm thanh).

## Quy tắc và lưu ý

- Mọi endpoint dùng `require_admin`. Tệp chỉ có tên do server đặt (`source.<ext>`, phần mở rộng trong danh sách cho phép), id dự án phải là UUID, nên không có path traversal.
- Migration `20261110_01_add_studio_projects.sql` chỉ thêm bảng (đã sao lưu DB trước khi áp dụng). `server/static/media/` nằm trong `.gitignore`.
- Chất lượng AI: bản dịch tốt nhưng đôi khi dùng từ chưa tự nhiên; câu hỏi sinh ra vẫn có thể mơ hồ dù đã qua kiểm tra chéo, **admin phải đọc lại trước khi xuất bản**.
- Chưa làm: Part 6/7 và câu hỏi nghe, tạo đề trọn bộ, tách giọng người nói, tự canh lại mốc thời gian sau khi sửa lời, nhập Word cập nhật vào bản đã xuất bản.

## Test

- `ai-service/tests/test_studio.py` (gom câu, từ cần điền, lọc câu hỏi, kiểm tra chéo, ffmpeg thật), `server/tests/test_studio.py` (Word hai chiều, tải lên, công việc nền, xuất bản), `client/tests/studio-timeline.test.mjs` (`docker compose exec -T frontend node --test tests/studio-timeline.test.mjs`).
- Trình duyệt thật: `client/tests/studio-editor.browser.mjs`, dữ liệu giả lập hoàn toàn. Container frontend là Alpine nên Chromium của Playwright không chạy; cài `apk add chromium` rồi `docker compose exec -T -e CHROMIUM_PATH=/usr/bin/chromium frontend node tests/studio-editor.browser.mjs`.

## Link YouTube giữ video, mốc thời gian từng từ, backfill
- **YouTube giữ video**: `_import_url` nhận diện link YouTube (watch / youtu.be / shorts / embed / m.youtube.com; helper `youtube_id`, `canonical_youtube_url`) và ghi `data.source_video_url` = `https://www.youtube.com/watch?v=<id>` vào bản nháp. Vẫn chỉ tải **âm thanh** để phiên âm. Khi xuất bản: `listening_sets.has_video=1`, `video_source_type='youtube'` (cột VARCHAR(50), không cần migration), mỗi câu có `video_url` = link chuẩn, `audio_url` vẫn là file âm thanh đã tải (dự phòng). Tệp video tải lên (và link tệp video trực tiếp) xuất bản với `video_source_type='file'` (cột VARCHAR, không cần migration); tệp âm thanh vẫn là audio-only.
- **Mốc thời gian từng từ**: `/media/transcribe` (ai-service) trả thêm `words:[{word,start,end}]` cho mỗi câu. Bản nháp lưu ở khóa **`timings`** của từng câu (khóa `words` vẫn là *từ cần điền*). `clean_segments` đưa mốc về đơn điệu, nằm trong [start,end], bỏ hết nếu quá 120 từ; bản nháp không có `timings` vẫn hợp lệ. Khi xuất bản, `timings` được ghi vào `listening_sentences.words` dạng `[{"word","start","end"}]` (giây tuyệt đối trong file âm thanh, giống `WordTimestamp` ở client); không có thì để NULL.
- **Sửa câu xóa mốc**: `save_project` chỉ giữ `timings` từ bản nháp đã lưu cho câu nào còn nguyên `text`, `start`, `end`; câu bị sửa mất `timings` (mốc client gửi lên không bao giờ được tin). Muốn có lại thì chạy backfill sau khi xuất bản.
- **Backfill bài cũ** (admin): `POST /api/v1/listening/admin/backfill-words` `{setId?, limit?}` chạy nền một lượt (đang chạy thì 409); `GET` cùng đường dẫn trả `{running, setsDone, setsTotal, sentencesUpdated, sentencesSkipped, error}`. Chỉ xử lý câu có `words` rỗng, và chỉ file nằm dưới thư mục media (URL từ xa bị bỏ qua). Gửi file qua `/media/transcribe`, rồi căn mốc vào câu theo thời gian (`app/services/word_align.py`, câu không khớp thì bỏ qua và đếm vào `sentencesSkipped`). Mã chạy ở `app/services/listening_backfill.py`; cũng có script `python scripts/backfill_words.py [--set-id ID] [--limit N]`. Cần ai-service bản mới (có `words`), bản cũ sẽ báo lỗi và không ghi gì.

## Ảnh bìa (thumbnail)
- Lưu ở `MEDIA_DIR/studio/<id>/cover.<jpg|png|webp>`, đường dẫn trong `data.cover_path` (API trả `coverUrl`, `sourceVideoUrl`). Nguồn: (1) **tệp video**: ai-service `/media/transcribe` trả thêm `thumbnail` (JPEG base64, một khung hình ở ~10% thời lượng, tối đa 8s, ffmpeg); (2) **link YouTube**: tải `i.ytimg.com/vi/<id>/hqdefault.jpg` về (chỉ host `*.ytimg.com`, https, ≤4 MB, kiểm tra byte đầu); (3) **admin tự tải**: `PUT /projects/{id}/cover` (thân là tệp ảnh thô, ≤4 MB, loại ảnh đọc từ byte đầu chứ không tin tên tệp, SVG bị từ chối), `DELETE` để bỏ. Dự án đã xuất bản thì không đổi ảnh (409). Ảnh bìa lỗi/thiếu không làm hỏng dự án.
- Trình soạn có khối "Ảnh bìa" (`CoverPanel` trong `ListeningEditor.tsx`); danh sách dự án hiện thumbnail nhỏ.
- Server (container VPS) không có ffmpeg; khung hình luôn do ai-service tạo. ai-service cũ chưa có `thumbnail` thì dự án vẫn chạy, chỉ thiếu ảnh bìa.
- Test: `server/tests/test_studio.py`, `ai-service/tests/test_studio.py` (ffmpeg thật), `client/tests/listening-video-cover.browser.mjs` (Chrome: `CHROMIUM_PATH=... node tests/listening-video-cover.browser.mjs`).
- **YouTube trong trình soạn**: dự án có `data.source_video_url` nhúng video YouTube (`components/studio/YouTubeStage.tsx`, IFrame API) thay cho thẻ `<audio>`; nó gán một bộ chuyển (`currentTime`, `paused`, `play`, `pause`) vào `media` nên timeline, "Nghe câu này", lặp câu và dừng cuối câu chạy trên video thật. Sóng âm vẫn lấy từ tệp âm thanh đã tải.
- **Thumbnail YouTube ở thư viện**: bài YouTube đã xuất bản nhưng chưa có `cover_image` được server tự lấy `https://i.ytimg.com/vi/<id>/hqdefault.jpg` từ `video_url` của câu đầu (`COVER_SQL` + `cover_url()` trong `routers/listening.py`), không cần sửa dữ liệu cũ.
