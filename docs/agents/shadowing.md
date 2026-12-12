# Shadowing / Nghe chép / Chỉ xem + micro cho Trợ lý (hợp đồng giữa ai-service, server, client)

Thay cho Speaking Hub (`docs/agents/speaking-hub.md`, đã gỡ). Mô hình mới:
- Bài học `/listening/:setId` có thanh chế độ **Nghe chép / Shadowing / Chỉ xem** (như byetoeic). Shadowing chấm phát âm **tức thì** bằng AI trên Mac mini (wav2vec2 âm vị), phụ đề karaoke chạy theo mốc thời gian từng từ.
- Trợ lý `/assistant` có nút micro (đọc thành chữ) và "Chế độ giọng nói" (hội thoại giọng nói ghi vào chính cuộc chat đang mở).
- `/speaking` bị bỏ.

## 1. ai-service: `WS /shadow/ws?token=<AI_SERVICE_TOKEN>` (hoặc header `X-AI-Token`)
Một kết nối = nhiều lượt nói, mỗi lượt bắt đầu bằng `start`.

Client → ai-service:
- `{"type":"start","text":"And you deserve to be nurtured."}` (câu mẫu ≤ 400 ký tự, tiếng Anh). Sau đó là các khung nhị phân **PCM16 mono 16 kHz** (40 ms mỗi khung hoặc lớn hơn).
- `{"type":"stop"}`: kết thúc lượt ngay (chấm cuối).
- `{"type":"cancel"}`: bỏ lượt hiện tại, không chấm.

ai-service → client:
```json
{"type":"ready"}
{"type":"partial","cursor":3,"heard":"and you deserve",
 "words":[{"i":0,"word":"And","state":"ok","score":92},
          {"i":1,"word":"you","state":"ok","score":88},
          {"i":2,"word":"deserve","state":"bad","score":41},
          {"i":3,"word":"to","state":"current","score":null},
          {"i":4,"word":"be","state":"pending","score":null}]}
{"type":"final","score":73,"duration":3.4,"heard":"...",
 "words":[{"i":0,"word":"And","state":"ok","score":92,"tip":"","phonemes":[{"expected":"æ","heard":"æ","ok":true}]}]}
{"type":"timeout"}
{"type":"error","message":"..."}
```
- `cursor` = chỉ số từ đầu tiên chưa tới. Từ `< cursor`: `ok` nếu điểm ≥ 70, ngược lại `bad`; từ tại `cursor`: `current`; sau đó `pending` (KHÔNG tính là sai). Trong `final` mọi từ là `ok|bad` (từ không được nói = `bad`, điểm 0).
- `partial`: tối đa 1 lần mỗi ~350 ms, chỉ khi có thêm âm thanh; nếu lần chấm trước chưa xong thì bỏ qua (không xếp hàng).
- Tự kết thúc lượt (gửi `final`) khi im lặng ≥ 800 ms sau khi đã nói (VAD năng lượng có sẵn), khi nhận `stop`, hoặc khi đủ 30 s. Nếu 12 s không có tiếng nói nào thì gửi `timeout`.
- `final` dùng `PhonemeScorer.score` (đầy đủ) trên toàn bộ âm thanh của lượt; `tip` tiếng Việt từ `TIPS_VI`.
- Không dùng Whisper hay LLM trong đường này (Ollama xử lý từng yêu cầu một).

## 2. Server
Relay `WS /api/v1/listening/shadow/ws`: frame đầu của client `{"type":"start","token":"<session token>","text":"..."}` (cùng kiểu xác thực với `/api/v1/ai/voice/ws`; cần cờ `ai_voice`), sau đó chuyển tiếp nguyên văn hai chiều tới ai-service `/shadow/ws` (qua `AiRouter`, failover như Voice). Không lưu gì trong relay.

REST (camelCase, tiền tố `/api/v1`):
- `POST /listening/progress` (có sẵn) nhận thêm `mode: "shadowing"`; `score` 0-100 (các chế độ cũ giữ thang cũ); `completed` = score ≥ 70. Phản hồi thêm `xp` (XP vừa cộng, 0 nếu trùng): 3 XP khi một câu đạt lần đầu trong ngày, dedupe `shadow:<userId>:<sentenceId>:<YYYY-MM-DD VN>`. Tiến độ `shadowing` lưu trong `user_listening_progress` như các chế độ khác (điểm cao nhất mỗi câu).
- `POST /listening/sentence-vocab` `{sentenceId}` → `{items:[{term, ipa, pos, meaningVi, kind:"word"|"phrase"}]}` (1-3 mục). Sinh bằng task ai-service `sentence_vocab`, cache vĩnh viễn trong bảng mới `listening_sentence_vocab(sentence_id PK, items JSON, created_at)`.
- `POST /ai/assistant/transcribe` (raw PCM16 16 kHz, ≤ 60 s, `?language=en|vi|auto`) → `{text, language}`; dùng cho nút micro của Trợ lý. Server chuyển nguyên `language` sang ai-service `/stt/transcribe`, nơi `auto` = Whisper tự nhận ngôn ngữ.
- Voice relay (`/api/v1/ai/voice/ws`): `settings.conversation_id` (tùy chọn, phải thuộc người dùng) → các tin nhắn của buổi nói được **nối vào** cuộc trò chuyện đó (`ai_messages`, `seq` nối tiếp, `mode` của cuộc trò chuyện giữ nguyên `chat`) thay vì tạo cuộc mới; sự kiện `summary` trả `conversationId` đó.
- Xưởng nội dung: nhập từ link YouTube → bài xuất bản có `video_url` = link YouTube, `has_video=1`, `video_source_type='youtube'`; mọi bài Xưởng xuất bản đều lưu `words` (mốc thời gian từng từ) vào `listening_sentences.words`.
- Admin: `POST /listening/admin/backfill-words` `{setId?}` chạy nền căn mốc từng từ cho bài thiếu `words`; trạng thái ở `GET /listening/admin/backfill-words`.

## 3. ai-service task mới (`POST /text/sentence_vocab`)
Đầu vào `{text, level?}` → `{items:[{term, ipa, pos, meaning_vi, kind}]}`; 1-3 mục, `term` phải xuất hiện trong câu (không khớp thì bỏ), `meaning_vi` tiếng Việt, IPA chỉ khi chắc chắn.

## 4. Client
- Bài học `/listening/:setId?mode=dictation|shadowing|watch` (mặc định `dictation`): xem mẫu thiết kế trong `designs/shadowing-ui/` (agent thiết kế tạo). Dùng `ListeningMediaPlayer`, `DictationFillBlankMode`, shadcn `components/ui`, quy tắc `docs/agents/ui-motion.md`.
- Mic cho Trợ lý: nút micro trong `Composer` (ghi → `/ai/assistant/transcribe` → điền ô nhập) và nút "Chế độ giọng nói" (toàn trang, dùng `useVoiceSession` + `conversation_id`).

## Trạng thái
Tất cả các phase đã xong: ai-service `/shadow/ws` và `sentence_vocab`, server (relay, tiến độ + XP, từ vựng theo câu, micro, gộp hội thoại), Xưởng (YouTube, mốc từng từ, backfill), thiết kế, trang bài học, micro/chế độ giọng nói trong Trợ lý, và gỡ Speaking Hub (xem `speaking-hub.md`).
