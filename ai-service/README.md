# ai-service

Dịch vụ AI chạy local cho ilovetoeic (Voice Mode). Cùng một mã nguồn cho Mac mini (profile `mac`) và laptop Windows (profile `win-lite`).

## Mac

```bash
cd ai-service
scripts/setup_mac.sh                      # cài mọi thứ, tải model (vài GB, mất một lúc)
.venv/bin/python scripts/doctor.py        # kiểm tra bằng model thật
scripts/install_launchd.sh                # chạy nền, tự khởi động lại
```

Chạy tay: `scripts/run_service.sh` (nghe `127.0.0.1:8100`; đổi bằng `AI_BIND_HOST`, `AI_PORT`). Kiểm tra: `curl http://127.0.0.1:8100/health`.

`voice-samples/` (không commit) chứa file mẫu các giọng tiếng Việt để nghe thử.

## Test

- Đơn vị (không cần model): `.venv/bin/python -m unittest discover -s tests`
- Đầu-cuối với model thật, dịch vụ đang chạy: `.venv/bin/python scripts/e2e_voice_client.py`

Chi tiết kiến trúc, giao thức và số đo: `docs/agents/local-ai.md`.
