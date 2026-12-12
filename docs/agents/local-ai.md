# Local AI (Voice Mode và các tính năng AI chạy trên máy)

Repo này chỉ dùng để phát triển local. Phần AI chạy trong `ai-service/` (FastAPI), tách khỏi backend chính.

## Kiến trúc

```
Trình duyệt ──WS──► Backend (server/app/routers/ai_voice.py) ──WS + X-AI-Token──► ai-service
                     kiểm tra đăng nhập, cờ ai_voice,                            Mac mini (chính, profile "mac")
                     chọn máy, failover, lưu lịch sử                             hoặc laptop (dự phòng, profile "win-lite")
```

- Trình duyệt chỉ nói chuyện với backend. Token phiên gửi trong **frame `start` đầu tiên** (không đặt trên URL). `AI_SERVICE_TOKEN` chỉ nằm ở server.
- `server/app/services/ai_client.py` (`AiRouter`) chọn máy theo thứ tự: `AI_PRIMARY_URL` rồi `AI_FALLBACK_URL`, kiểm tra `/health` (cache 10 giây). `AI_FORCE_ENDPOINT=primary|fallback` để ép một máy khi diễn tập.
- Mất kết nối giữa phiên: relay đánh dấu máy đó hỏng, gửi `{"type":"failover"}`, nối sang máy còn lại và **gửi lại lịch sử hội thoại** qua `settings.history` nên không mất mạch.
- Cờ tính năng `ai_voice` (mặc định **tắt**, admin luôn dùng được). Bật trong trang Quản lý tính năng.

## Giao thức WebSocket

Client → server: `start` (kèm `token`, `settings`), `text`, `mute`, `interrupt`, `end`; frame nhị phân = PCM16 mono 16 kHz.
Server → client: `server`, `state`, `transcript`, `assistant_delta`, `audio_start/end`, `interrupted`, `failover`, `error`, `summary`; frame nhị phân = 4 byte `seq` (big-endian) + PCM16 mono 24 kHz.
Chi tiết ở docstring đầu `ai-service/app/voice/session.py`.

## Quy tắc khi sửa

- Mỗi năng lực AI nằm sau interface trong `ai-service/app/backends/base.py`; chọn bản cài đặt qua `ai-service/config.<profile>.toml`. Đừng gọi thư viện model trực tiếp từ `voice/`.
- Barge-in: client **xả hàng đợi phát ngay** khi nhận `interrupted` hoặc `state=user-speaking` (server không biết client còn đang phát phần đệm).
- Gán `socket.onopen` ngay khi tạo socket (đừng sau `await` xin micro, đã từng gây lỗi không gửi được `start`).
- Giao diện: không gradient, không icon sparkle, không từ IT (server, token, websocket...) trên màn hình; thông báo lỗi bằng tiếng Việt dễ hiểu (xem `FRIENDLY_ERRORS` trong `client/src/hooks/voiceReducer.ts`).
- Migration `server/migrations/20261108_01_add_ai_conversations.sql` chỉ thêm bảng và một dòng cờ; sao lưu DB trước khi chạy.

## Cấu hình backend (`server/.env`)

`AI_PRIMARY_URL`, `AI_FALLBACK_URL`, `AI_SERVICE_TOKEN`, `AI_FORCE_ENDPOINT` (xem `server/.env.example`).

## Kiểm thử

| Phần | Lệnh |
|---|---|
| ai-service (VAD, tách câu, session, barge-in, WS) | `cd ai-service && python -m unittest discover -s tests` |
| Relay backend (auth, cờ, failover, lưu lịch sử) | `cd server && python tests/test_ai_voice_relay.py` |
| Reducer trạng thái client | `cd client && node --test tests/voice-reducer.test.mjs` |
| Trình duyệt thật, micro giả, mock WS | build, `npx vite preview --port 5175`, rồi `node tests/assistant-voice.browser.mjs` |

## Chạy ai-service trên Mac mini

```bash
cd ai-service
scripts/setup_mac.sh                 # brew (python@3.12, ffmpeg, espeak-ng), Ollama chính thức (install_ollama.sh), venv, thư viện, tải giọng nói, ollama pull
.venv/bin/python scripts/doctor.py   # kiểm tra thật: Ollama, TTS, STT (TTS rồi STT), LLM, một lượt nói trọn vẹn
scripts/install_launchd.sh           # tự chạy khi đăng nhập và tự dựng lại khi sập (gỡ: --uninstall)
.venv/bin/python scripts/e2e_voice_client.py   # nói thật qua WebSocket: Anh, Việt, nói chen, gõ chữ, tổng kết
```

- Model (profile `mac`): LLM `gemma4:26b-mlx` (Ollama, runner MLX, `keep_alive=-1`; xem mục "Đổi LLM sang Gemma 4 (MLX)"), STT `mlx-whisper large-v3-turbo`, TTS Anh Kokoro-82M (`kokoro-onnx`), TTS Việt **VieNeu-TTS v3 Turbo** (ONNX, 48 kHz, Apache-2.0; Piper `vi_VN-vais1000-medium` vẫn còn làm phương án nhẹ). File giọng nằm ở `ai-service/models/` (không commit), tải bằng `scripts/download_models.py` (tải tiếp được khi đứt mạng).
- Token: `ai-service/.env` (`AI_SERVICE_TOKEN`), phải trùng `AI_SERVICE_TOKEN` trong `.env` gốc cho Docker. Không commit.
- Mặc định `ai-service` nghe `127.0.0.1:8100`. Backend trong Docker gọi qua `http://host.docker.internal:8100` (Docker Desktop chuyển tiếp về loopback của Mac). Muốn laptop gọi tới Mac qua Tailscale: đặt `AI_BIND_HOST` thành địa chỉ Tailscale khi chạy.
- LaunchAgent chỉ chạy **sau khi đăng nhập**. Mac mini không màn hình cần bật tự đăng nhập, hoặc chuyển sang LaunchDaemon. Ollama chạy bằng LaunchAgent `com.ilovetoeic.ollama` (log: `~/Library/Logs/ilovetoeic-ollama.log`; ai-service log: `~/Library/Logs/ilovetoeic-ai-service.log` cho ai-service).
- Khởi động ép chạy một lượt sinh thật 1 token (`OllamaLLM.warmup`); chỉ nạp model thôi thì lượt đầu vẫn chậm ~3 giây.

## Giải phóng RAM khi không dùng

Model chiếm rất nhiều RAM (Ollama ~20 GB, ai-service ~6 GB; Mac 32 GB sẽ căng nếu để mãi). Quy tắc: **không dùng 60 phút thì tự giải phóng**.

- **LLM (Ollama):** `keep_alive = "60m"` trong `config.mac.toml`. Hết 60 phút không có yêu cầu thì Ollama tự nhả model; lần sau nạp lại mất vài giây. Đừng đặt lại `-1`.
- **ai-service:** `app/idle.py` + `run_service.sh` (`AI_IDLE_EXIT_MINUTES`, mặc định 60, `0` = không bao giờ thoát). Sau 60 phút không có yêu cầu nào, tiến trình tự thoát sạch (SIGTERM) và trả toàn bộ RAM. `/health` không tính là hoạt động (kiểm tra sức khỏe không được giữ model sống); phiên nói chuyện (WebSocket) đang mở luôn tính là đang dùng.
- **Bật/tắt thủ công:** `ai-service/scripts/ai.sh start | stop [--all] | status`. `start` bật Ollama + ai-service và chờ tới khi sẵn sàng (~25 s); `stop` nhả LLM khỏi RAM và tắt ai-service (`--all` tắt cả Ollama, vốn chỉ ~15 MB); `status` cho biết đang nạp gì và liệt kê các máy chủ model lạ (`mlx_lm`, `llama-server`…) còn chạy.
- **LaunchAgent** (`install_launchd.sh`): không tự chạy lúc đăng nhập (`RunAtLoad` false) và chỉ dựng lại khi sập (`KeepAlive` chỉ khi thoát lỗi), nên không hồi sinh sau khi đã tự thoát vì rảnh. Nếu agent bị tắt (`launchctl print-disabled`), `ai.sh start` tự chạy nền bằng tiến trình thường; cơ chế tự thoát giống nhau.
- Sau khi tự thoát hoặc `ai.sh stop`, các tính năng AI trên web báo "máy AI chưa sẵn sàng" cho tới khi chạy `ai.sh start`. Web chưa tự bật được ai-service.
- Bẫy đã gặp: `ps`/`RSS` chỉ thấy vài chục MB vì model MLX nằm ở bộ nhớ GPU dùng chung; hãy xem **Activity Monitor** hoặc `memory_pressure` để biết RAM thật. Một `mlx_lm server` chạy tay quên tắt từng chiếm 5,8 GB (không thuộc repo): dùng `ai.sh status` để phát hiện.
- Test: `ai-service/tests/test_idle.py`.

## Giọng tiếng Việt (VieNeu-TTS)

- 25 giọng dựng sẵn, gọi bằng tên (`tts.list_preset_voices()`). **Mặc định là giọng nam**: tiếng Việt **Hải Đăng** (nam, Bắc), tiếng Anh **`am_michael`** (nam, Mỹ), đặt trong `config.mac.toml`. Người học đổi được trong cài đặt: Quang Sơn (nam, Trung), Trúc Ly (nữ, Bắc); tiếng Anh có thêm `bm_george`, `af_heart`, `bf_emma`. Thêm giọng ở `VI_VOICES` / `EN_VOICES` trong `client/src/components/voice/voiceOptions.ts`. Tên giọng không có trong engine thì tự dùng giọng mặc định.
- Giọng "Nhật Phong" và "Bảo Long" **không có** trong VieNeu (đã kiểm tra danh sách). Nếu cần đúng hai giọng đó thì phải biết chúng đến từ dịch vụ nào; nhân bản giọng một người thật cần có sự đồng ý của người đó.
- Câu tiếng Việt có chen từ tiếng Anh (ví dụ "invoice", "schedule") được đọc tự nhiên; STT nghe lại đúng 100% trong `doctor.py`.
- Engine không có tham số tốc độ nói: `speed` chỉ áp dụng cho giọng tiếng Anh (Kokoro).
- Bẫy đã gặp: onnxruntime ≥ 1.2x từ chối nạp model qua bộ nhớ đệm Hugging Face vì liên kết tượng trưng ("External data path escapes model directory"). Vì vậy file nằm ở `models/vieneu` và `models/moss-codec` dưới dạng file thật, và `vieneu_tts.py` trỏ codec về đó.

## Giọng trợ lý "Quang Anh" (giọng tự có, nhân bản từ mẫu)

- Mặc định trò chuyện dùng giọng **Quang Anh** cho cả tiếng Việt lẫn tiếng Anh (`[tts] default_voice` trong `config.mac.toml`). Người học vẫn chọn được giọng khác trong cài đặt; chọn "Mặc định" là giọng này.
- Cách làm: VieNeu-TTS v3 Turbo nhân bản giọng từ một đoạn mẫu ngắn, **không huấn luyện**. Mẫu nằm ở `ai-service/models/voices/quang-anh/ref.wav` (+ `voice.json` `{"name": "Quang Anh"}`), nằm trong `models/` nên **không commit** (giọng không công khai). Thêm giọng khác = thêm một thư mục cùng cấu trúc, không cần sửa code. Chỉ thêm giọng bạn có quyền dùng.
- Engine chỉ lấy tối đa **8 giây** mẫu, nên chọn đoạn là bước quyết định chất lượng. Đã chọn đoạn 23,26-28,20 s của file gốc (46 s, "Trong bài thử nghiệm, Kiri…") bằng cách thử 12 đoạn ứng viên, tổng hợp 3 câu thử mỗi đoạn rồi chấm độ giống giọng (embedding người nói so với trung bình cả bản ghi) và độ lên xuống cao độ. Kết quả: độ giống ~0,77-0,83, cao độ biến thiên ~4,4 bán cung (bản gốc 5,5: engine nén nhẹ biểu cảm). Thử trộn embedding trung bình vào đoạn mẫu cho độ giống nhỉnh hơn nhưng giọng phẳng hơn, nên không dùng.
- Đo trên Mac: khởi động nạp mẫu ~3 s; câu 2,5 s âm thanh có chunk đầu sau 0,07 s, xong sau 0,32 s. STT nghe lại đúng cả câu Việt, Anh và câu Việt xen Anh. Tiếng Anh bằng giọng này có nhẹ giọng Việt; muốn giọng Mỹ chuẩn thì chọn `am_michael`.
- Máy không có thư mục giọng (laptop dự phòng) tự dùng giọng mặc định cũ, không lỗi. Test: `ai-service/tests/test_custom_voice.py`.

## Chữ Hán / Hàn / Nhật không được lọt ra màn hình

Người học chỉ nói tiếng Anh hoặc tiếng Việt, nên mọi chữ Hán, Hàn, Nhật trong bản nhận dạng hay lời trợ lý đều là lỗi, không phải nội dung.

- **Nguyên nhân thật (đã tái hiện):** Whisper tự đoán ngôn ngữ rất kém ở câu ngắn. Đo được: "Ừm." bị đoán là tiếng **Hàn** (0,64), "Vâng ạ." chỉ chắc 0,64. Đoán sai thì nó viết ra chữ Hán/Hàn (đã có một tin nhắn "好吧" lưu trong lịch sử). qwen3 (model của Trung Quốc) trong 28 câu thử không lẫn chữ Hán, nhưng vẫn có lưới an toàn.
- **Cách chặn, từ ngoài vào trong:**
  1. STT (`mlx_whisper_stt.py`): nếu để tự đoán mà ra ngôn ngữ lạ hoặc ra chữ Hán thì nhận diện lại **chỉ giữa Anh và Việt** rồi nghe lại (tốn ~0,5 giây, chỉ khi cần); nếu vẫn còn chữ Hán thì coi như im lặng.
  2. Phiên (`session.py`): bản nhận dạng có chữ Hán bị bỏ như tiếng ồn; lời trợ lý và bản tổng kết bị xoá hết ký tự CJK trước khi đọc, hiển thị, lưu.
  3. Prompt: "Write only in Vietnamese or English, in Latin letters" (viết ở dạng khẳng định, không nhắc tên tiếng Trung).
  4. Giao diện (`voiceReducer.ts`, `stripCjk`): lớp cuối trước khi hiện bong bóng chat.
- Các chế độ luyện nói, nhập vai, phỏng vấn ép STT nghe tiếng Anh nên không đi qua bước đoán ngôn ngữ.

## Luyện phát âm và persona "Nóng tính"

- **Phát hiện:** Whisper trả xác suất từng từ (`word_timestamps`). Từ dưới 0,5 (ít nhất 3 chữ cái) là "nghe chưa rõ". Đây chỉ là gợi ý, không phải chấm điểm phát âm thật (chấm âm vị bằng wav2vec2 vẫn thuộc Phase 3). Giọng chuẩn cho xác suất ~1,0; giọng Anh kiểu Việt cho nhiều từ dưới 0,5 và câu nghe ra sai nội dung. Tốn thêm ~0,25 giây mỗi lượt nên chỉ bật ở chế độ luyện nói, nhập vai, phỏng vấn (hoặc công tắc "Nhắc sửa khi mình đọc chưa rõ").
- **Ép nghe tiếng Anh** ở các chế độ luyện nói: nếu để Whisper tự đoán ngôn ngữ thì giọng Anh kiểu Việt bị nghe thành tiếng Việt và không còn gì để sửa.
- **Cách truyền cho AI:** ghi chú riêng được nối vào tin nhắn của người học **chỉ trong lượt đó** (`pronunciation_hint` trong `prompts.py`); lịch sử và phụ đề giữ nguyên bản sạch. Hướng dẫn dạy nằm **trong ghi chú**, không nằm trong prompt hệ thống: để trong prompt hệ thống thì model bị mớm và nhắc về phát âm cả khi người học nói rõ.
- **Persona `hot_tempered`:** chỉ được chọn khi người học tự chọn. Khi có từ nghe chưa rõ: mắng đúng một câu ngắn bằng tiếng Việt về cách đọc, rồi dạy (IPA, trọng âm, cách đặt môi lưỡi) và bắt đọc lại. **Giới hạn cứng:** không chửi tục, không gọi người học là ngu hay xúc phạm trí tuệ, ngoại hình, gia đình, hoàn cảnh; chê cách đọc chứ không chê con người; không có từ nghe chưa rõ thì không mắng. Persona không chứa câu mẫu vì model nhại nguyên văn câu mẫu.
- `e2e_voice_client.py` kiểm tra cả hai chiều (đọc rõ thì không mắng, đọc sai thì mắng và dạy) và quét từ cấm.

## Số đo thực tế (Mac mini M-series, 32GB)

| Mục | Kết quả |
|---|---|
| Từ lúc ngừng nói tới tiếng đầu tiên | 1,2 đến 1,6 giây (đã gồm 0,6 giây chờ xác nhận ngừng nói) |
| Token LLM đầu tiên (model nóng) | 0,2 đến 0,5 giây |
| TTS (Kokoro / VieNeu) | Kokoro 0,5 giây cho 3 giây tiếng nói; VieNeu ra đoạn đầu sau 0,07 đến 0,10 giây, nhanh gấp ~8 lần thời gian thực |
| STT | ~0,6 giây cho một câu; Anh, Việt và câu Việt chen từ Anh đều khớp 100% với giọng VieNeu/Kokoro |
| Lượt có dạy phát âm | ~2,9 giây tổng (đã gồm 0,6 giây chờ xác nhận ngừng nói): thêm word-confidence và câu mở đầu dài hơn. Lượt thường 1,2 đến 1,8 giây |
| Tổng kết cuối phiên | ~20 giây (model sinh JSON). Giao diện chờ tối đa 100 giây và báo "chưa tổng kết được" nếu không tạo được |

## Trạng thái hiện tại

Đã có và đã kiểm chứng với model thật trên Mac: giao thức, session realtime, STT/TTS thật, relay, giao diện, lịch sử, migration. **Chưa làm:** profile `win-lite` (faster-whisper, VieNeu/Piper CPU) và test lại trên laptop Windows, tool-calling, Phase 2 trở đi.

## Phase 2: tác vụ văn bản bằng LLM local (dịch, giải thích đáp án, nhận xét tiến độ)

Ngoài voice, ai-service có `POST /text/{translate|explain|review}` (header `X-AI-Token`). Prompt và schema JSON nằm ở `ai-service/app/text/tasks.py`; đầu ra được ép theo schema Ollama (`format`), loại ký tự CJK, và `explain` tự bỏ dòng "vì sao sai" nhắc tới chính đáp án đúng.

Backend (`server/app/routers/ai_text.py`, prefix `/api/v1/ai`), dùng chung flag `ai_voice` và `AiRouter` (Mac trước, laptop dự phòng, tự chuyển khi lỗi kết nối):

| Endpoint | Việc | Ghi chú |
|---|---|---|
| `POST /translate` | `{text, context?, target: vi\|en}` | ~2s |
| `POST /explain` | `{question_id, selected?}` | backend tự đọc câu hỏi/đoạn văn từ DB (đã cắt HTML), ~10s |
| `POST /review` | không body | gom 30 ngày từ `user_question_activity`, `user_wrong_questions`, `user_level_stats`; ~10s; 422 nếu chưa làm câu nào |

- Kết quả cache trong RAM của backend 24h (review: theo giờ + dữ liệu), mất khi restart.
- Giao diện: `components/ai/AiExplainButton.tsx` (trang luyện tập, sau khi kiểm tra đáp án) và `components/dashboard/AiReviewCard.tsx`; cả hai ẩn khi flag `ai_voice` tắt.
- Model 14B đôi khi viết sai chính tả tiếng Việt hoặc bỏ trống `why_wrong`; UI ghi rõ "AI có thể sai, đối chiếu với đáp án của đề". Không dùng kết quả này để chấm điểm.
- Test: `ai-service/tests/test_text_tasks.py`, `server/tests/test_ai_text.py` (chạy trong container backend).
- Tra từ bôi đen: `POST /text/word` trên ai-service trả cùng dạng `GeminiWordResult`. Bật bằng `AI_LOCAL_TRANSLATE=true` (mặc định `false`; trong `.env` gốc của Mac đã bật). `GeminiTranslationService._lookup_local_ai` chỉ chạy ở Tầng 4, sau khi cache/DB từ điển/community/invalid đều trượt, và trước Gemini; lỗi hoặc rỗng thì rơi về Gemini. Kết quả LOCAL chỉ cache RAM + Redis 7 ngày, **không** ghi `community_translations`/`invalid_selections` vì IPA và sắc thái của model 14B chưa đủ tin cậy để thành dữ liệu vĩnh viễn. Tên riêng/rác bị xóa ví dụ và từ đồng nghĩa; model được dặn không đoán nghĩa chuỗi lạ.
- Xếp lớp đầu vào (cold-start độ khó, không dùng LLM): `POST /api/v1/placement/next` (`server/app/routers/placement.py`). Bậc thang không lưu trạng thái: bắt đầu Level 3, đúng thì +1, sai thì -1, 8 câu Part 5 (chỉ Part 5 vì không cần audio/đoạn văn). Client gửi lại lịch sử, server tự chấm lại theo DB nên không giả mạo được; kết quả **không lưu** (`user_level_stats` chỉ đến từ luyện tập thật). Giao diện: `components/practice/PlacementCard.tsx` ở trang Luyện theo Levels, nút "Chọn Level N" chọn sẵn Part 5. Test: `server/tests/test_placement.py`.
- Test thêm: `server/tests/test_ai_local_lookup.py`.
- Chưa làm: mở rộng xếp lớp sang Part khác (cần xử lý audio/đoạn văn).

## Phase 3: chấm phát âm, thi thử Speaking và Writing

**Trang `/ai-practice` ("Luyện viết AI") đã bị gỡ khỏi web và mobile** (route web chuyển hướng về `/assistant`; liên kết "writing" của thời khóa biểu cũng trỏ `/assistant`). Các endpoint `/api/v1/ai/practice` và chấm phát âm ở ai-service được giữ nguyên, chưa có giao diện nào dùng; mô tả dưới đây là phần backend.

**Chấm phát âm** (`ai-service/app/pronunciation/`):
- Model `facebook/wav2vec2-lv-60-espeak-cv-ft` (Apache-2.0, ~1,3GB, tải bằng `scripts/download_models.py` vào `models/wav2vec2-phoneme`, cần `transformers` và torch; chạy trên MPS, nạp ~4s, chấm ~1s/câu). Bật bằng mục `[pronunciation]` trong `config.mac.toml`; bỏ mục này để tắt. Thiếu model thì ai-service vẫn chạy, endpoint trả 503.
- Cách chấm: câu mẫu → âm vị chuẩn (espeak en-us) ; model nghe âm vị học viên thực sự phát ra (CTC greedy) ; `align.py` căn chỉnh bằng edit-distance rồi tách điểm theo từng từ, kèm mẹo tiếng Việt cho các âm hay sai (θ ð ʃ tʃ ɪ/iː, âm cuối...).
- Các biến thể giọng Mỹ/Anh thông thường (flap t→ɾ, cot-caught, schwa, âm yếu của "the/for", `əl` cuối từ) tính là ĐÚNG để không trừ oan.
- Đo thực tế: giọng chuẩn 90-98 điểm, giọng Việt đọc tiếng Anh 23-33 điểm, im lặng 0. Đây là độ giống âm chuẩn, không đánh giá chất giọng; giọng thật của học viên chưa được thử nhiều.
- Endpoint ai-service: `POST /pronunciation/score?text=` và `POST /stt/transcribe?language=` (body: PCM16 16kHz mono thô; chấm tối đa 30s, nhận dạng tối đa 90s).

**Speaking/Writing** (`server/app/routers/ai_practice.py`, prefix `/api/v1/ai/practice`; đề ở `server/app/services/sw_prompts.py`):
| Endpoint | Việc |
|---|---|
| `GET /prompts` | 15 đề: đọc to (3), trả lời (4), nêu ý kiến (2), viết email (3), viết luận (2) |
| `POST /pronunciation?text=` | body PCM; chấm câu tự chọn |
| `POST /speaking?prompt_id=` | body PCM; STT rồi: đọc to = 0.7×phát âm + 0.3×mức đọc đủ; trả lời/ý kiến = rubric LLM (nội dung, ngữ pháp, từ vựng, trôi chảy 0-5, tốc độ nói tính từ transcript) |
| `POST /writing` | `{prompt_id, text}`; rubric LLM (nội dung, ngữ pháp, từ vựng, bố cục 0-5), tối thiểu 25 từ email / 50 từ luận |
| `GET /attempts`, `GET /attempts/{id}` | lịch sử của chính người dùng |

- Lưu trong bảng `ai_practice_attempts` (migration `20261109_01_add_ai_practice_attempts.sql`, chỉ thêm bảng; đã sao lưu DB trước khi áp dụng). Điểm không dùng cho XP, bảng xếp hạng hay điểm chính thức.
- Rubric LLM (`app/text/tasks.py`: `grade_writing`, `grade_speaking`): điểm bị ép về 0-5; `corrections` chỉ giữ lỗi có thật trong bài (đoạn trích phải xuất hiện trong bài làm, tránh model bịa); nếu ngữ pháp ≤3 mà model không liệt kê lỗi nào thì hỏi lại một lần.
- Giới hạn cần nói thật: model 14B chấm khá "dễ tính" (email tốt dễ được 5/5) và kết quả có dao động giữa các lần chạy; speaking chỉ chấm trên transcript nên không đánh giá được giọng/ngữ điệu (phần đó nằm ở chấm phát âm của bài đọc to). Giao diện ghi rõ đây là điểm ước lượng.
- Đo thực tế: speaking trả lời ~9s, writing ~12-22s, đọc to ~1s.
- Chưa làm: đề có hình (describe a picture), sinh đề mới bằng AI, chấm theo thang 0-200 chính thức, chấm phát âm trong chế độ Voice.
- Test: `ai-service/tests/test_pronunciation_align.py`, `test_audio_endpoints.py`, `test_text_tasks.py`; `server/tests/test_ai_practice.py`.

## Phase 4: Xưởng nội dung AI cho admin

Chi tiết ở `docs/agents/content-studio.md`. Phần ai-service: `POST /media/transcribe` (tệp thô, ffmpeg + Whisper có mốc từ, trả câu có start/end), `/text/studio_enrich`, `/text/studio_questions` (tự kiểm chứng bằng `studio_verify`), `/text/studio_verify`. Cần `ffmpeg` trên máy chạy ai-service (có trong `setup_mac.sh`, `doctor.py` có kiểm tra).

## Phase 5: Mở rộng (thẻ ôn, gia sư ngữ pháp, gợi ý thích ứng, kiểm duyệt chat)

Mọi thứ dùng cờ `ai_voice`, router `server/app/routers/ai_learning.py` (prefix `/api/v1/ai`), migration `20261111_01_add_ai_learning.sql` (chỉ thêm 3 bảng, đã sao lưu DB). Logic thuần ở `server/app/services/learning.py` (có test), tìm kiếm vector ở `services/grammar_index.py`.

| Tính năng | Cách chạy |
|---|---|
| **Thẻ ôn câu sai** (`/ai-flashcards`) | `POST /flashcards/generate` lấy câu **Part 5** sai chưa có thẻ (tối đa 6/lần) → ai-service `/text/flashcards` (point/rule/ví dụ mới, dựa trên `explanation_vi` có sẵn; thẻ không có tiếng Việt bị loại và hỏi lại tối đa 2 lần). Lịch ôn kiểu SM-2: Quên 10 phút, Khó/Nhớ/Dễ nhân khoảng cách theo `ease`. Chỉ Part 5 vì Part 6/7 chỉ lưu dòng tiêu đề, câu thật nằm trong đoạn văn; Part 1-4 cần audio/ảnh. |
| **Gia sư ngữ pháp** (`/grammar-tutor`, tool trong Voice Mode) | `bge-m3` (Ollama, `ollama pull bge-m3`) nhúng câu hỏi + đáp án + lời giải của 3.730 câu trong `grammar_questions` vào `grammar_embeddings` (float32 trong MySQL, cả ma trận nằm trong RAM backend, numpy). Hỏi → top 5 theo cosine (ngưỡng 0.35) → `/text/grammar_answer` chỉ được dùng các đoạn đó và phải ghi số đoạn đã dùng (`sources` bị lọc theo đoạn có thật; không có nguồn = `found:false`). Lập chỉ mục: admin `POST /grammar-tutor/index` rồi `GET /grammar-tutor/status` (~2 phút, chỉ nhúng câu mới/đổi). Voice Mode: `ai-service/app/voice/tutor.py` chỉ tra khi câu nói giống câu hỏi ngữ pháp (regex) ở chế độ `assistant`, gọi `POST /grammar-tutor/search` bằng `X-AI-Token`, đưa đoạn tham khảo vào lượt đó cho model nói lại bằng lời; lỗi thì bỏ qua im lặng. |
| **Gợi ý luyện tập** (thẻ trên `/practice-by-level`) | `GET /recommendations`: BKT (P_init .25, learn .12, slip .10, guess .25) theo từng (Part, Level) trên `user_question_activity`; lên Level khi Level dưới vững ≥0.8 với ≥5 câu; Part gợi ý = mức vững thấp nhất hoặc chưa làm. Không dùng LLM, không bảng mới. |
| **Kiểm duyệt chat cộng đồng** | `send_chat_message` gọi `services/moderation.py` → `/text/moderate` (~2s). `block` → 422 kèm lý do tiếng Việt, tin không được lưu; `warn` → vẫn gửi, ghi `chat_moderation_log`. **Fail-open**: AI lỗi/quá 6s thì cho qua. Bỏ qua admin, tin ≤3 ký tự/chỉ emoji, và khi cờ `ai_voice` tắt. Admin xem log: `GET /moderation/log` (chưa có giao diện). |

- Đo thực tế: hỏi gia sư 4-8s, kiểm duyệt 1.5-2.8s, nhúng 3.730 câu ~2 phút.
- Giới hạn: model 14B đôi khi giải thích chưa chuẩn từ loại; thẻ lấy lời giải có sẵn làm gốc để giảm rủi ro. Kiểm duyệt có thể chặn nhầm/bỏ sót, nên `warn` chỉ ghi log. BKT dùng `difficulty_level` của câu hỏi và giả định ngẫu nhiên đoán đúng 25%.
- Test: `ai-service/tests/test_phase5.py` (tác vụ, `/embed`, tra cứu Voice), `server/tests/test_ai_learning.py` (SM-2, BKT, vector, router, kiểm duyệt, chat).

## Phase B: Trợ lý tiếng Anh (chat)

Backend: `server/app/routers/ai_assistant.py` (prefix `/api/v1/ai/assistant`, tag "AI assistant", cờ `ai_voice` qua `_allowed`). Đi qua ai-service `POST /chat/stream` (NDJSON `{"delta"}` ... `{"done":true}` hoặc `{"error"}`, đã `strip_cjk`, tối đa 40 tin / 24.000 ký tự, cần `X-AI-Token`) bằng `AiRouter.stream()` (failover sang máy dự phòng chỉ **trước** dòng đầu tiên; sau đó lỗi trả về `{"error":"Máy chủ AI bị ngắt giữa chừng."}`; đóng stream upstream khi người dùng ngừng đọc). `config.mac.toml`: `num_ctx = 8192` (không đổi theo từng request vì Ollama sẽ nạp lại model).

- **Endpoint**: `POST /chat` body `{conversation_id?, message (1-2000)}` → NDJSON; `GET /conversations` (50 gần nhất, `{success, data:[{id,title,turns,createdAt,updatedAt}]}`); `GET /conversations/{id}` (`messages:[{id,role,content}]`); `PATCH /conversations/{id}` `{title}`; `DELETE /conversations/{id}`. Sai chủ sở hữu hoặc không phải mode `chat` → 404. Lịch sử Voice (`/api/v1/ai/conversations`) đã lọc `mode <> 'chat'`.
- **Sự kiện của `/chat`** (mỗi dòng một JSON): `{"type":"meta","conversationId","title","sources":[{id,text<=300}]}` → `{"type":"delta","text"}`... → (tùy chọn) `{"type":"plan","plan":{...}}` → `{"type":"done","messageId"?}`; lỗi: `{"type":"error","message"}`.
- **Lưu trữ**: dùng lại `ai_conversations` (mode `chat`, persona `assistant`) và `ai_messages` (`seq = MAX+1`); không thêm cột. Tiêu đề = tin nhắn đầu cắt 60 ký tự, đổi tên lưu ở `summary` JSON `{"title": ...}`. Danh sách xếp theo tin nhắn mới nhất; `updatedAt` hiện bằng `createdAt` vì `ai_messages` không có mốc thời gian. Tin người dùng được lưu ngay khi nhận; tin trợ lý lưu khi xong, hoặc phần đã sinh nếu client ngắt giữa chừng.
- **Ngữ cảnh mỗi lượt** (`build_context`, ≤4.500 ký tự, mỗi nguồn bọc try/except): ngày giờ VN, `collect_stats` 30 ngày, mục tiêu `user_study_goals`, dự đoán điểm, streak, gợi ý Part/Level (`recommendations`), thẻ flashcard đến hạn, lịch học tuần này từ `study_sessions` (bảng chưa có thì bỏ qua im lặng). Lịch sử gửi cho model: các tin gần nhất ≤6.000 ký tự (bỏ tin cũ nhất).
- **RAG**: `grammar_index.search(message, k=4)`, giữ đoạn có score ≥0.45 (mỗi đoạn cắt 600 ký tự trong prompt), trả về ở `meta.sources`; lỗi/chỉ mục rỗng thì trả lời không tham khảo.
- **Lộ trình học (marker `[[PLAN]]`)**: khi người học xin lịch/lộ trình, model viết 2-4 câu tổng quan rồi kết thúc bằng `[[PLAN]]`. Server giữ lại phần đuôi có thể là đầu marker nên marker không bao giờ tới client (kể cả khi bị cắt giữa hai delta), và tin lưu DB không có marker. Sau đó gọi `/text/study_plan` (tuần suy ra từ hội thoại, mặc định 4, kẹp 1-8; `daily_minutes` từ `user_study_goals`, mặc định 30; `start_date` = thứ Hai tới, hoặc hôm nay nếu là thứ Hai), chuẩn hóa bằng `services/schedule.normalize_plan(raw, start_date, daily_minutes)` (import lười qua `ai_assistant.normalize_plan_fn`) rồi gửi sự kiện `plan`. Task lỗi hoặc `normalize_plan` ném `ValueError` → sự kiện `error` "Chưa tạo được kế hoạch, hãy thử lại." nhưng câu trả lời vẫn giữ. Plan không lưu theo tin nhắn (chưa có cột), nên mở lại hội thoại cũ sẽ không còn thẻ plan. Có thêm task `plan_adjust` ở ai-service (điều chỉnh tuần sau từ kết quả tuần trước), chưa có endpoint backend gọi.
- **Giới hạn**: mỗi người dùng một luồng trả lời cùng lúc (lượt thứ hai → 429 "Bạn đang có một câu trả lời đang chạy."; khóa tự hết hạn sau 10 phút); khâu tạo plan mất thêm ~30-90s sau khi chat xong (không có sự kiện tiến độ, nginx cần `proxy_read_timeout` đủ dài và tắt buffering; header `X-Accel-Buffering: no` đã đặt).
- Test: `ai-service/tests/test_chat_plan.py` (`/chat/stream`, `study_plan`, `plan_adjust`), `server/tests/test_ai_assistant.py` (sự kiện, marker, 404/429, lịch sử, ngữ cảnh, `AiRouter.stream`).


## Đổi LLM sang Gemma 4 (MLX) và Ollama chính thức

Máy: Mac mini **M6 32GB** (băng thông bộ nhớ ~170GB/s). Model chạy: **`gemma4:26b-mlx`** (MoE ~4B tham số hoạt động, 18GB, runner MLX). Quay lại model cũ: sửa `model = "qwen3:14b"` trong `ai-service/config.mac.toml` rồi khởi động lại ai-service (qwen3:14b vẫn còn trên đĩa).

**Vì sao phải dùng Ollama chính thức, không dùng Homebrew:** bản Homebrew thiếu `libollama_xgrammar.dylib` (Homebrew/homebrew-core#302645), nên model MLX không ép được `format` JSON schema (lỗi `structured output is unavailable` hoặc bỏ qua schema). Mọi tác vụ JSON của web (chấm bài, thẻ ôn, kế hoạch học, kiểm duyệt, Studio...) cần schema. `scripts/install_ollama.sh [phiên bản]` cài bản tarball chính thức (kiểm checksum, ghim phiên bản, `~/.local/opt/ollama/`) thành LaunchAgent. Biến môi trường trong plist: `OLLAMA_CONTEXT_LENGTH=8192`, `OLLAMA_FLASH_ATTENTION=1`, `OLLAMA_KV_CACHE_TYPE=q8_0`. CLI: `~/.local/bin/ollama` (hoặc `ollama-official`).

**Điểm khác của runner MLX đã gặp và cách xử lý:**
| Hiện tượng | Xử lý |
|---|---|
| Bỏ qua `num_ctx` trong request, tự cấp context 32K (model chiếm 28GB, swap dồn lên 16GB) | Đặt `OLLAMA_CONTEXT_LENGTH=8192` ở mức server: còn 18GB, swap về ~4GB |
| Ép schema nhưng đầu ra đôi khi nhả khoảng trắng vô tận hoặc lặp chữ trong chuỗi tới hết `num_predict` (30-60 giây rồi JSON hỏng) | `OllamaLLM._complete_structured` đọc dạng stream, ngắt khi có ≥120 ký tự trắng liên tiếp hoặc 30 ký tự cuối lặp ≥4 lần trong 300; `repair_truncated_json` giữ các phần tử đã hoàn chỉnh; hỏi lại 1 lần (`run_task`) |
| Nhiệt độ thấp (0.2) làm vòng lặp xảy ra ~25% lần sinh câu hỏi | `structured_min_temperature = 0.7`, `top_p = 0.95`, `top_k = 64` (khuyến nghị của Gemma 4) và `repeat_penalty = 1.1`. Đo 12 lần sinh câu hỏi: không phạt lặp 7/12 đủ 3 câu và 3 lần chậm >25s; `repeat_penalty 1.1` 11/12 và không lần chậm nào (1.05: 10/12, presence 0.6: 8/12, nhiệt độ 1.0: 6/12) |
| **Prefix cache của runner MLX tối đa 8GiB cố định, không bao giờ trả lại, không có biến môi trường chỉnh** ([ollama#18131](https://github.com/ollama/ollama/issues/18131), [#17924](https://github.com/ollama/ollama/issues/17924)). Mỗi yêu cầu cộng thêm ~0,12GB nên model từ 18GB lên 26-28GB, trên máy 32GB bận sẽ dồn sang swap | **Cố ý không xử lý.** Từng làm một "người gác bộ nhớ" tự dỡ rồi nạp lại model khi máy thiếu RAM, nhưng nạp lại mất 10-15s (yêu cầu đến lúc đó phải chờ) nên đã gỡ bỏ theo yêu cầu: chấp nhận swap. Chỉ giữ `OLLAMA_CONTEXT_LENGTH=8192` để KV cache không lớn thêm. Nếu cần xử lý sau này: chuyển sang `gemma4:26b` GGUF (llama.cpp, upstream báo không phình bộ nhớ nhưng chưa đo tốc độ) hoặc dỡ model thủ công bằng `ollama stop gemma4:26b-mlx` khi máy chậm |
| Đầu ra JSON xuống dòng, thụt lề rồi kẹt | `COMPACT_JSON` thêm vào mọi system prompt: "một dòng, không xuống dòng, đủ mọi trường" |
| Model bỏ trường không bắt buộc (`sources` của `grammar_answer`) | Đưa vào `required` |
| Mọi tác vụ JSON phải có giới hạn token | `DEFAULT_OPTIONS`/`TASK_OPTIONS`/`task_options()` trong `text/tasks.py`; số câu hỏi Studio cắt đúng số yêu cầu |

**Số đo thật (Mac mini M6, Gemma 4 MLX so với qwen3:14b GGUF):** dịch 0,5s; giải thích ~4s (trước 10-20s); chấm Writing/Speaking ~4s (trước 10-22s); thẻ ôn 4,4s (8/8 hợp lệ); soạn 3 câu hỏi ~11s, thành công 10/10 (trước ~2 phút); kế hoạch học 2 tuần 13-18s qua ai-service, 37s cả luồng chat (trước 115-154s); trợ lý chat chữ đầu 0,8-1,7s khi đã nóng. `doctor.py` có thêm kiểm tra structured output và báo kích thước/context của model đang chạy.

**Giới hạn còn lại:** (1) Khi một lần sinh vẫn lặp và bị cắt, `run_task` hỏi lại nên lần đó chậm hơn (đã không còn thấy lần chậm nào trong 12 lần đo với `repeat_penalty 1.1`, nhưng mẫu nhỏ). (2) Bộ nhớ model phình dần tới ~26-28GB khi dùng lâu và máy sẽ dùng swap (không có cơ chế tự giải phóng); muốn về 18GB thì `ollama stop gemma4:26b-mlx` (lần gọi sau tự nạp lại, mất 10-15s). (3) `/api/chat` của runner MLX không đọc `num_ctx` theo request, chỉ theo `OLLAMA_CONTEXT_LENGTH` của server. (4) `doctor.py` "Full turn" vẫn FAIL (~2,5s so với mục tiêu 2,1s gồm 0,6s chờ hết câu): các chặng đo riêng lẻ gồm STT ~0,4s, câu đầu của LLM 0,15-0,46s, TTS ~0,35s; chưa tìm ra nguyên nhân phần còn lại (nghi ngờ do chấm độ rõ từng từ ở chế độ nói), chưa sửa.

## Speaking Hub phía ai-service (Phase 0+1, ĐÃ GỠ khỏi client/server, code còn nhưng không dùng)

Hợp đồng cũ (settings `kind/ref/plan`, sự kiện `mission_update`/`help`/`rescue_ack`, `summary.report`, các task JSON mới) từng nằm ở `speaking-hub.md` (nay chỉ còn ghi chú gỡ, xem [`shadowing.md`](shadowing.md)); phần này chỉ ghi cách `ai-service` hiện thực, đừng lặp lại hợp đồng.

- `app/voice/prompts.py`: `plan_prompt()` ghép scene, thẻ nhân vật, cụm mục tiêu, ký ức, lập trường tranh luận, level vào system prompt. **Văn bản nhiệm vụ không bao giờ vào prompt** (AI không thể lộ hay lái về nhiệm vụ); chỉ code theo dõi. Không có `plan`/`kind` thì prompt y như cũ.
- `app/voice/session.py`: `opening` của plan được AI nói trước (không tốn lượt LLM); daily kết thúc sau 3 lượt hoặc ~75 giây, debate sau `max_rounds` (prompt thêm lượt chốt). `rescue` bật cờ một lượt: STT tự nhận ngôn ngữ, prompt lượt đó bảo AI nói lại ý bằng tiếng Anh ngắn.
- Việc phụ (`mission_check`, `help`) chỉ chạy trong khoảng lặng sau khi AI nói xong, vì runner MLX xử lý từng yêu cầu một. Người học bắt đầu nói thì `mission_check` bị hủy (thử lại sau lượt sau), `help` đang chạy được xếp lại sau câu trả lời. Khớp cụm (`app/voice/missions.py`) do code làm ngay khi nhận lời nói, chỉ nhiệm vụ không có `phrases` mới hỏi LLM.
- Đo lường bằng code, không để LLM bịa: `app/voice/fluency.py` (từ, wpm, ngập ngừng > 1 s, từ đệm), `app/voice/sounds.py` (âm yếu từ điểm phát âm). Mốc thời gian từng từ lấy từ cùng một lượt Whisper (`STTResult.words`, chỉ có khi `word_confidence`); hub kind khác `talk` luôn bật nó. Không có mốc từ thì `pauses` là `null`.
- Chấm phát âm: mỗi lượt tiếng Anh tối đa 1 mẫu, chạy nền khi AI bắt đầu nói (`scorer` truyền vào `VoiceSession`), tối đa 10 mẫu/buổi, lỗi thì bỏ qua. Điểm `pronunciation` trong báo cáo chỉ lấy từ đây, không có dữ liệu thì `null`.
- `finish()`: chỉ khi settings có `kind`/`plan` và người học nói ≥ 2 lượt mới gọi thêm `session_report` (thêm một lần gọi LLM sau tóm tắt cũ); lỗi thì vẫn gửi `report` với phần code đã tính, `scores: null`. Ghép báo cáo ở `app/voice/report.py`.
- Task mới `speak_help`, `session_report`, `mission_check`, `scenario_generate` nằm trong `app/text/tasks.py` (qua `run_task`, có giới hạn `num_predict`). Test: `tests/test_speaking_hub.py`, `tests/test_speaking_tasks.py`.

## Shadowing realtime phía ai-service (`WS /shadow/ws`)

Hợp đồng giao diện (khung `start/stop/cancel`, sự kiện `ready/partial/final/timeout/error`, trạng thái từ `ok/bad/current/pending`, task `sentence_vocab`) nằm ở [`shadowing.md`](shadowing.md); phần này chỉ ghi cách hiện thực, đừng lặp lại hợp đồng.

- Code: `ai-service/app/pronunciation/shadow.py` (`ShadowSession`, không phụ thuộc transport), endpoint trong `app/main.py`, căn chỉnh trong `app/pronunciation/align.py` (`align_prefix`). Không dùng Whisper hay LLM.
- **Căn chỉnh tiền tố**: so chuỗi âm vị nghe được với âm vị của cả câu mẫu nhưng cho phép phần đuôi của câu mẫu không khớp (không tốn chi phí). Từ chưa tới là `pending`, không bị tính sai. Từ cuối cùng có âm thanh mà mới khớp < 60% số âm vị của nó là `current` (chưa chấm); các từ trước `cursor` chấm bằng cùng hàm với `/pronunciation/score` (cùng nhóm âm tương đương cho giọng Mỹ/Anh, cùng `TIPS_VI`), `ok` nếu ≥ 70.
- **Partial**: mỗi ~350 ms *thời gian âm thanh* nhận được, chạy `PhonemeScorer.recognise_phonemes` (thread) trên âm thanh đến hiện tại; đang chạy thì bỏ qua, không xếp hàng. Lượt dài hơn 10 s chỉ nhận dạng 10 s cuối (căn chỉnh bỏ qua đầu câu, giữ trạng thái từ các từ đã biết từ partial trước).
- **Final**: `PhonemeScorer.score` trên cả lượt, nên bằng đúng kết quả `/pronunciation/score`. Tự kết thúc khi VAD năng lượng thấy im lặng ≥ 800 ms sau khi nói (VAD riêng cho shadow, không dùng `min_silence_ms` của `[vad]`), khi `stop`, hoặc đủ 30 s; 12 s không có tiếng thì `timeout`.
- Giới hạn: khung âm thanh ≤ 64 KB, khung điều khiển ≤ 2 KB, khung hỏng chỉ trả `error` (không đóng kết nối). `PhonemeScorer` có khóa suy luận riêng nên chấm giọng Voice và shadow không chạy mô hình đồng thời.
