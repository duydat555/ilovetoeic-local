"""Health and latency check for the active profile. Uses the real models, no mocks.

  .venv/bin/python scripts/doctor.py            # profile from AI_PROFILE (default: mac)
  AI_PROFILE=win-lite python scripts/doctor.py

What it proves (each line prints PASS/FAIL):
  1. Ollama answers and the configured model is installed.
  2. TTS speaks English and Vietnamese.
  3. STT understands what TTS just said (round trip) in both languages.
  4. The LLM streams: time to first token and speed.
  5. A full spoken turn (speech in -> assistant voice out): seconds from end of speech to first audio.
"""
from __future__ import annotations

import asyncio
import re
import struct
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import httpx  # noqa: E402
import numpy as np  # noqa: E402

from app.backends.audio_utils import pcm16_to_float32, float32_to_pcm16, resample  # noqa: E402
from app.backends.base import INPUT_SAMPLE_RATE, OUTPUT_SAMPLE_RATE  # noqa: E402
from app.backends.factory import build_backends  # noqa: E402
from app.settings import load_settings  # noqa: E402
from app.voice.session import VoiceSession  # noqa: E402

TARGET_FIRST_AUDIO_SECONDS = 1.5
results: list[tuple[bool, str]] = []


def report(ok: bool, message: str) -> None:
    results.append((ok, message))
    print(f"{'PASS' if ok else 'FAIL'}  {message}")


def words(text: str) -> set[str]:
    return set(re.findall(r"\w+", text.lower()))


def overlap(expected: str, heard: str) -> float:
    want = words(expected)
    return len(want & words(heard)) / max(1, len(want))


async def speak(tts, text: str, lang: str) -> bytes:
    return b"".join([chunk async for chunk in tts.synthesize(text, lang, "", 1.0)])


async def main() -> int:
    settings = load_settings()
    print(f"profile={settings.profile}  llm={settings.llm.get('model')}  stt={settings.stt.get('model')}\n")

    # 0. ffmpeg: the Content Studio reads uploaded audio/video with it
    import shutil
    report(shutil.which("ffmpeg") is not None, "ffmpeg installed (needed to read uploaded audio/video; brew install ffmpeg)")

    # 1. Ollama
    base = settings.llm.get("base_url", "http://127.0.0.1:11434")
    try:
        tags = httpx.get(f"{base}/api/tags", timeout=5).json()
        names = {m["name"] for m in tags.get("models", [])}
        wanted = settings.llm["model"]
        report(wanted in names or f"{wanted}:latest" in names, f"Ollama model installed: {wanted} (have: {', '.join(sorted(names)) or 'none'})")
    except Exception as exc:
        report(False, f"Ollama reachable at {base}: {exc}")

    backends = build_backends(settings)
    t = time.perf_counter()
    await asyncio.gather(backends.llm.warmup(), backends.stt.warmup(), backends.tts.warmup(), return_exceptions=True)
    print(f"      models warmed up in {time.perf_counter() - t:.1f}s\n")

    # 1b. Structured output: every JSON task of the website relies on it. A runtime that silently ignores the schema
    # (Homebrew Ollama without libollama_xgrammar on MLX models) would look healthy but break grading, flashcards, plans...
    try:
        schema = {"type": "object", "required": ["city", "population_millions"], "properties": {
            "city": {"type": "string"}, "population_millions": {"type": "number"}}}
        import json as _json
        t = time.perf_counter()
        raw = await backends.llm.complete(
            [{"role": "user", "content": "Give the capital of Vietnam and its population in millions."}],
            json_schema=schema, temperature=0, num_predict=120)
        data = _json.loads(raw)
        report(isinstance(data.get("city"), str) and isinstance(data.get("population_millions"), (int, float)),
               f"Structured output honours the JSON schema: {data} ({time.perf_counter() - t:.1f}s)")
    except Exception as exc:
        report(False, f"Structured output honours the JSON schema: {type(exc).__name__}: {str(exc)[:120]}")
    try:
        running = httpx.get(f"{base}/api/ps", timeout=5).json().get("models", [])
        for m in running:
            report(True, f"Resident model {m.get('name')}: {m.get('size', 0) / 1e9:.1f} GB, context {m.get('context_length', '?')}")
    except Exception:
        pass

    # 2 + 3. TTS then STT round trip (label -> (language, sentence))
    samples = {
        "en": ("en", "Hello, how are you today? I would like to practice English."),
        "vi": ("vi", "Xin chào, hôm nay bạn khỏe không? Mình muốn luyện nói tiếng Anh."),
        "vi+en words": ("vi", "Từ invoice nghĩa là hóa đơn, còn schedule là lịch trình."),
    }
    audio16: dict[str, bytes] = {}
    for label, (lang, text) in samples.items():
        try:
            t = time.perf_counter()
            pcm = await speak(backends.tts, text, lang)
            took = time.perf_counter() - t
            seconds = len(pcm) / 2 / OUTPUT_SAMPLE_RATE
            report(seconds > 0.5, f"TTS {label}: {seconds:.1f}s of speech in {took:.2f}s")
            audio16[label] = float32_to_pcm16(resample(pcm16_to_float32(pcm), OUTPUT_SAMPLE_RATE, INPUT_SAMPLE_RATE))
        except Exception as exc:
            report(False, f"TTS {label}: {exc}")
    for label, (lang, text) in samples.items():
        if label not in audio16:
            continue
        try:
            t = time.perf_counter()
            result = await backends.stt.transcribe(audio16[label], INPUT_SAMPLE_RATE, None)
            took = time.perf_counter() - t
            score = overlap(text, result.text)
            report(score >= 0.7 and result.language == lang,
                   f"STT {label}: heard '{result.text}' (language={result.language}, match {score:.0%}, {took:.2f}s)")
        except Exception as exc:
            report(False, f"STT {label}: {exc}")

    # 3b. Pronunciation scoring: a native-sounding voice must score high against its own text, silence must score 0
    if settings.pronunciation.get("model_dir") and "en" in audio16:
        try:
            from app.pronunciation.scorer import PhonemeScorer
            path = Path(settings.pronunciation["model_dir"])
            scorer = PhonemeScorer(str(path if path.is_absolute() else Path(__file__).resolve().parents[1] / path))
            await asyncio.to_thread(scorer.load)
            t = time.perf_counter()
            good = await scorer.score(audio16["en"], samples["en"][1])
            silent = await scorer.score(b"\x00\x00" * INPUT_SAMPLE_RATE, samples["en"][1])
            report(good["score"] >= 70 and silent["score"] <= 10,
                   f"Pronunciation scoring: clear speech {good['score']}, silence {silent['score']} ({time.perf_counter() - t:.2f}s)")
        except Exception as exc:
            report(False, f"Pronunciation scoring: {exc}")

    # 4. LLM streaming speed
    try:
        t = time.perf_counter()
        first, count = None, 0
        async for delta in backends.llm.stream([
                {"role": "system", "content": "Answer in one short sentence."},
                {"role": "user", "content": "Từ 'invoice' nghĩa là gì?"}]):
            first = first or time.perf_counter() - t
            count += 1
        total = time.perf_counter() - t
        report(first is not None and first < 2.0, f"LLM first token {first:.2f}s, {count} chunks in {total:.2f}s")
    except Exception as exc:
        report(False, f"LLM stream: {exc}")

    # 5. Full turn: speech in -> first assistant audio out
    if "en" in audio16:
        marks = {"end": None, "first_audio": None}

        class Probe:
            events: list = []

            async def send_json(self, payload):
                self.events.append(payload)

            async def send_bytes(self, payload):
                if marks["first_audio"] is None:
                    marks["first_audio"] = time.perf_counter()

        probe = Probe()
        session = VoiceSession(backends.llm, backends.stt, backends.tts, backends.vad_factory(),
                               probe.send_json, probe.send_bytes)
        await session.handle_json({"type": "start", "settings": {"mode": "speaking", "persona": "friendly"}})
        frame = INPUT_SAMPLE_RATE * 2 * 40 // 1000
        speech = audio16["en"]
        silence = b"\x00\x00" * (INPUT_SAMPLE_RATE * 2)
        for i in range(0, len(speech), frame):
            await session.handle_audio(speech[i:i + frame])
        marks["end"] = time.perf_counter()   # the learner stops talking here
        for i in range(0, len(silence), frame):
            await session.handle_audio(silence[i:i + frame])
        for _ in range(600):
            if marks["first_audio"] or session.state == "listening" and session.turns and not session._turn_task:
                break
            await asyncio.sleep(0.05)
        if marks["first_audio"]:
            # the VAD waits min_silence_ms of silence before it decides the turn is over
            wait = int(settings.vad.get("min_silence_ms", 600)) / 1000
            latency = marks["first_audio"] - marks["end"]
            report(latency <= TARGET_FIRST_AUDIO_SECONDS + wait,
                   f"Full turn: first audio {latency:.2f}s after speech ends (includes {wait:.1f}s endpointing; target {TARGET_FIRST_AUDIO_SECONDS}s after that)")
        else:
            errs = [e for e in probe.events if e.get("type") == "error"]
            report(False, f"Full turn produced no audio. Errors: {errs}")
        await session.finish()

    failed = [m for ok, m in results if not ok]
    print(f"\n{len(results) - len(failed)}/{len(results)} checks passed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
