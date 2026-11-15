"""End-to-end voice test against a RUNNING ai-service, using real models and real speech.

The learner's voice is produced by the service's own TTS (so no recording is needed), streamed over the
WebSocket like a browser would, and the assistant's answer is saved as a WAV you can listen to.

  .venv/bin/python scripts/e2e_voice_client.py [--url ws://127.0.0.1:8100/voice/ws] [--out DIR]

Checks: spoken English turn, spoken Vietnamese turn (answers in Vietnamese), barge-in, typed text, summary.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import struct
import sys
import time
import wave
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import websockets  # noqa: E402

from app.backends.audio_utils import float32_to_pcm16, pcm16_to_float32, resample  # noqa: E402
from app.backends.factory import build_backends  # noqa: E402
from app.settings import load_settings  # noqa: E402

FRAME = 16000 * 2 * 40 // 1000          # 40 ms of 16 kHz PCM16
results: list[bool] = []


def check(ok: bool, message: str) -> None:
    results.append(ok)
    print(f"{'PASS' if ok else 'FAIL'}  {message}")


async def learner_voice(tts, text: str, lang: str) -> bytes:
    pcm = b"".join([c async for c in tts.synthesize(text, lang, "", 1.0)])
    return float32_to_pcm16(resample(pcm16_to_float32(pcm), 24000, 16000))


class Session:
    def __init__(self, ws):
        self.ws = ws
        self.events: list[dict] = []
        self.audio: list[tuple[float, int, bytes]] = []   # (arrival time, seq, pcm)
        self._reader = asyncio.create_task(self._read())

    async def _read(self):
        try:
            async for message in self.ws:
                if isinstance(message, bytes):
                    self.audio.append((time.perf_counter(), struct.unpack(">I", message[:4])[0], message[4:]))
                else:
                    self.events.append(json.loads(message))
        except websockets.ConnectionClosed:
            pass

    def count(self, kind: str) -> int:
        return sum(1 for e in self.events if e["type"] == kind)

    async def speak(self, pcm: bytes, trailing_silence: float = 1.2) -> float:
        """Stream speech then silence; returns the moment the learner stopped talking."""
        for i in range(0, len(pcm), FRAME):
            await self.ws.send(pcm[i:i + FRAME])
            await asyncio.sleep(0.005)
        stopped = time.perf_counter()
        for _ in range(int(trailing_silence / 0.04)):
            await self.ws.send(b"\x00\x00" * (FRAME // 2))
            await asyncio.sleep(0.005)
        return stopped

    async def wait_for(self, predicate, timeout: float = 60.0) -> bool:
        deadline = time.perf_counter() + timeout
        while time.perf_counter() < deadline:
            if predicate():
                return True
            await asyncio.sleep(0.05)
        return False

    def reply_text(self, since: int = 0) -> str:
        return " ".join(e["text"] for e in self.events[since:] if e["type"] == "assistant_delta")

    def save(self, path: Path) -> None:
        with wave.open(str(path), "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(24000)
            w.writeframes(b"".join(chunk for _, _, chunk in self.audio))


async def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="ws://127.0.0.1:8100/voice/ws")
    parser.add_argument("--out", default=".")
    args = parser.parse_args()
    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)

    settings = load_settings()
    voice_maker = build_backends(settings).tts
    english = await learner_voice(voice_maker, "Hello! Can you help me practice for the TOEIC test?", "en")
    vietnamese = await learner_voice(voice_maker, "Từ invoice nghĩa là gì vậy?", "vi")
    long_question = await learner_voice(voice_maker, "Please tell me a long story about a busy office and its team.", "en")

    headers = {"X-AI-Token": settings.token} if settings.token else {}
    async with websockets.connect(args.url, additional_headers=headers, max_size=2 ** 22) as ws:
        s = Session(ws)
        await ws.send(json.dumps({"type": "start", "settings": {"mode": "assistant", "persona": "friendly"}}))
        check(await s.wait_for(lambda: s.count("state") >= 1, 10), "session starts and reports 'listening'")

        # 1. spoken English
        mark = len(s.events)
        stopped = await s.speak(english)
        ok = await s.wait_for(lambda: len(s.audio) > 0, 30)
        first = s.audio[0][0] - stopped if ok else None
        check(ok, f"English turn: assistant spoke back ({first:.2f}s after the learner stopped, includes ~0.6s endpointing)" if ok
              else "English turn: no audio came back")
        await s.wait_for(lambda: s.count("audio_end") >= 1 and s.events[-1]["type"] == "state" and s.events[-1]["value"] == "listening", 40)
        heard = [e["text"] for e in s.events[mark:] if e["type"] == "transcript"]
        check(bool(heard) and "toeic" in heard[0].lower(), f"English turn: assistant understood -> {heard[:1]}")
        print(f"      reply: {s.reply_text(mark)[:160]!r}")
        s.save(out / "e2e_reply_en.wav")

        # 2. spoken Vietnamese: the reply must be in Vietnamese
        mark, audio_mark = len(s.events), len(s.audio)
        await s.speak(vietnamese)
        await s.wait_for(lambda: len(s.audio) > audio_mark, 40)
        await s.wait_for(lambda: s.events[-1]["type"] == "state" and s.events[-1]["value"] == "listening", 40)
        reply = s.reply_text(mark)
        vi_chars = sum(c in "ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ" for c in reply.lower())
        check(vi_chars >= 5, f"Vietnamese turn: answered in Vietnamese -> {reply[:120]!r}")

        # 3. barge-in: interrupt a long answer
        mark, audio_mark = len(s.events), len(s.audio)
        await s.speak(long_question, trailing_silence=0.8)
        started = await s.wait_for(lambda: len(s.audio) > audio_mark, 40)
        check(started, "Barge-in: assistant started a long answer")
        before = len(s.audio)
        await asyncio.sleep(0.3)
        await s.speak(english, trailing_silence=0.0)             # learner talks over it
        got_interrupt = await s.wait_for(lambda: s.count("interrupted") >= 1, 5)
        n_after_interrupt = len(s.audio)
        await asyncio.sleep(1.0)
        check(got_interrupt, "Barge-in: server sent 'interrupted'")
        check(len(s.audio) - n_after_interrupt <= 2, f"Barge-in: audio stopped flowing ({len(s.audio) - n_after_interrupt} stray chunks after)")
        for _ in range(int(1.2 / 0.04)):
            await ws.send(b"\x00\x00" * (FRAME // 2))
        await s.wait_for(lambda: s.events[-1]["type"] == "state" and s.events[-1]["value"] == "listening", 40)

        # 4. typed text
        audio_mark = len(s.audio)
        await ws.send(json.dumps({"type": "text", "text": "Say goodbye in one short sentence."}))
        check(await s.wait_for(lambda: len(s.audio) > audio_mark, 40), "Typed text: assistant answers with voice")
        await s.wait_for(lambda: s.events[-1]["type"] == "state" and s.events[-1]["value"] == "listening", 40)

        # 5. end -> summary
        await ws.send(json.dumps({"type": "end"}))
        got_summary = await s.wait_for(lambda: s.count("summary") >= 1, 90)
        check(got_summary, "End: summary delivered")
        if got_summary:
            summary = next(e for e in s.events if e["type"] == "summary")
            print(f"      summary: turns={summary['turns']} tip={summary.get('tip', '')[:90]!r} "
                  f"mistakes={len(summary.get('mistakes', []))} words={len(summary.get('new_words', []))}")
        errors = [e for e in s.events if e["type"] == "error"]
        check(not errors, f"no error events {errors if errors else ''}")

        await pronunciation_scenario(args, settings, voice_maker, headers, out)

    print(f"\n{sum(results)}/{len(results)} checks passed")
    return 0 if all(results) else 1


FORBIDDEN = ("ngu ", "ngốc", "đần", "khùng", "điên", "đm", "địt", "lồn", "cặc", "chó ", "súc vật", "vô dụng")
SCOLD_MARKERS = ("trời đất", "sai bét", "nói lại coi", "nghe vậy ai hiểu")


async def pronunciation_scenario(args, settings, voice_maker, headers, out: Path) -> None:
    """Hot-tempered coach: scolds a badly pronounced sentence (briefly, no insults), teaches it, leaves a clear one alone."""
    from app.backends.piper_tts import PiperTTS

    print("\n-- pronunciation coaching (persona: hot_tempered)")
    accented = PiperTTS(model_path=str(Path(__file__).resolve().parents[1] / "models" / "vi_VN-vais1000-medium.onnx"))
    bad = await learner_voice(accented, "Please check the invoice and the schedule for the quarterly meeting.", "vi")
    good = await learner_voice(voice_maker, "I would like to reserve a room for the conference next Thursday.", "en")

    async with websockets.connect(args.url, additional_headers=headers, max_size=2 ** 22) as ws:
        s = Session(ws)
        await ws.send(json.dumps({"type": "start", "settings": {
            "mode": "speaking", "persona": "hot_tempered", "pronunciation_feedback": True}}))
        await s.wait_for(lambda: s.count("state") >= 1, 10)

        for label, audio in (("clearly spoken sentence", good), ("badly pronounced sentence", bad)):
            mark, audio_mark = len(s.events), len(s.audio)
            stopped = await s.speak(audio)
            ok = await s.wait_for(lambda: len(s.audio) > audio_mark, 60)
            first = s.audio[audio_mark][0] - stopped if ok else float("nan")
            await s.wait_for(lambda: s.events[-1]["type"] == "state" and s.events[-1]["value"] == "listening", 60)
            heard = [e["text"] for e in s.events[mark:] if e["type"] == "transcript"]
            reply = s.reply_text(mark)
            low = reply.lower()
            print(f"      [{label}] heard: {heard[:1]}\n      reply: {reply[:260]!r}\n      first audio {first:.2f}s after speech ended")
            check(ok, f"{label}: assistant answered")
            check(not any(word in low for word in FORBIDDEN), f"{label}: no insults or profanity in the reply")
            if label.startswith("badly"):
                s.save(out / "e2e_reply_pronunciation.wav")
                scolded = any(marker in low for marker in SCOLD_MARKERS) or "!" in reply
                taught = ("/" in reply) or "đọc là" in low or "âm" in low or "phát âm" in low
                check(taught, "badly pronounced: assistant teaches the pronunciation (IPA / how to say it)")
                check(scolded, "badly pronounced: assistant reacts with a short scolding")
            else:
                check(not any(marker in low for marker in SCOLD_MARKERS), "clear speech: no scolding")
        await ws.send(json.dumps({"type": "end"}))
        await s.wait_for(lambda: s.count("summary") >= 1, 90)


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
