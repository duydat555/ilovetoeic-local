"""ai-service entrypoint. Run: uvicorn app.main:app --host 0.0.0.0 --port 8100 (see scripts/)."""
from __future__ import annotations

import asyncio
import io
import json
import secrets
import base64
import tempfile
from pathlib import Path
from contextlib import asynccontextmanager
from typing import Optional

from fastapi import FastAPI, Header, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse, Response, StreamingResponse

import wave

from .backends.base import OUTPUT_SAMPLE_RATE, BackendUnavailable
from .backends.factory import Backends, build_backends
from .backends.energy_vad import EnergyVAD
from .pronunciation.scorer import PhonemeScorer, PronunciationError
from .pronunciation.shadow import ShadowSession
from .settings import Settings, load_settings, ROOT
from .idle import IdleMiddleware, IdleTracker, idle_limit_seconds, watch_idle
from .media.audio_io import VIDEO_SUFFIXES, MediaError, decode_to_pcm16, extract_thumbnail
from .media.sentences import sentences_from_words
from .text.tasks import SCHEMAS, TaskError, generate_verified_questions, run_task
from .voice.lang import strip_cjk
from .voice.session import VoiceSession
from .voice.tutor import GrammarTutor


MAX_AUDIO_BYTES = 30 * 16000 * 2 + 4096     # 30 s of 16 kHz PCM16 (pronunciation scoring)
MAX_MEDIA_BYTES = 300 * 1024 * 1024
MAX_CHAT_MESSAGES = 40
MAX_CHAT_CHARS = 24000
MAX_SHADOW_FRAME = 64 * 1024                # one audio frame on /shadow/ws
MAX_SHADOW_CONTROL = 2048                   # one JSON control frame on /shadow/ws
SHADOW_SILENCE_MS = 800                     # silence after speech that ends a shadowing turn
MAX_SPEECH_BYTES = 90 * 16000 * 2 + 4096    # 90 s (Speaking exam answers)


def _build_scorer(settings: Settings) -> Optional[PhonemeScorer]:
    model_dir = settings.pronunciation.get("model_dir")
    if not model_dir:
        return None
    path = Path(model_dir)
    return PhonemeScorer(str(path if path.is_absolute() else ROOT / path))


def create_app(settings: Optional[Settings] = None, backends: Optional[Backends] = None,
               scorer: Optional[PhonemeScorer] = None) -> FastAPI:
    settings = settings or load_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        app.state.settings = settings
        app.state.backends = backends or build_backends(settings)
        # Load models now so the first learner turn is not the slow one.
        b = app.state.backends
        await asyncio.gather(b.llm.warmup(), b.stt.warmup(), b.tts.warmup(), return_exceptions=True)
        app.state.scorer = scorer if scorer is not None else _build_scorer(settings)
        if app.state.scorer is not None:
            try:
                await asyncio.to_thread(app.state.scorer.load)
            except Exception as exc:               # voice and text keep working without pronunciation scoring
                print(f"[ai-service] pronunciation scoring unavailable: {exc}")
                app.state.scorer = None
        if app.state.scorer is not None and hasattr(app.state.scorer, "recognise_phonemes"):
            try:   # one throwaway pass moves the ~1.8 s first-call cost here instead of onto the first learner
                await app.state.scorer.recognise_phonemes(b"\x00\x01" * 8000)
            except Exception:
                pass
        idle_task = asyncio.create_task(watch_idle(app.state.idle, idle_limit_seconds()))
        try:
            yield
        finally:
            idle_task.cancel()

    app = FastAPI(title="ilovetoeic ai-service", version="0.1.0", lifespan=lifespan)
    app.state.idle = IdleTracker()
    app.add_middleware(IdleMiddleware, tracker=app.state.idle)
    app.state.tutor = (GrammarTutor(settings.tutor["backend_url"], settings.token)
                       if settings.tutor.get("backend_url") else None)

    @app.get("/health")
    async def health():
        return {"ok": True, "profile": settings.profile, "llm": settings.llm.get("model"),
                "stt": settings.stt.get("model"), "version": app.version}

    def authorized(token: Optional[str]) -> bool:
        return not settings.token or (token is not None and secrets.compare_digest(token, settings.token))

    @app.post("/text/{task}")
    async def text_task(task: str, request: Request, x_ai_token: Optional[str] = Header(default=None)):
        """One-shot LLM tasks for the website: translate, explain, review."""
        if not authorized(x_ai_token):
            return JSONResponse(status_code=401, content={"error": "unauthorized"})
        if task not in SCHEMAS:
            return JSONResponse(status_code=404, content={"error": f"unknown task: {task}"})
        try:
            data = await request.json()
            if not isinstance(data, dict):
                raise ValueError
        except ValueError:
            return JSONResponse(status_code=400, content={"error": "body must be a JSON object"})
        try:
            if task == "studio_questions":
                return await generate_verified_questions(app.state.backends.llm, data)
            return await run_task(app.state.backends.llm, task, data)
        except TaskError as exc:
            return JSONResponse(status_code=422, content={"error": str(exc)})

    @app.post("/chat/stream")
    async def chat_stream(request: Request, x_ai_token: Optional[str] = Header(default=None)):
        """Body: {"messages": [{role, content}], "temperature"?}. Streams NDJSON: {"delta"}... then {"done": true}."""
        if not authorized(x_ai_token):
            return JSONResponse(status_code=401, content={"error": "unauthorized"})
        try:
            data = await request.json()
            messages = data["messages"]
            if not isinstance(messages, list) or not 1 <= len(messages) <= MAX_CHAT_MESSAGES:
                raise ValueError
            total = 0
            for m in messages:
                if not isinstance(m, dict) or m.get("role") not in ("system", "user", "assistant") \
                        or not isinstance(m.get("content"), str):
                    raise ValueError
                total += len(m["content"])
            if total > MAX_CHAT_CHARS:
                raise ValueError
            temperature = data.get("temperature")
            if temperature is not None and (isinstance(temperature, bool) or not isinstance(temperature, (int, float))
                                            or not 0 <= temperature <= 2):
                raise ValueError
        except (ValueError, KeyError, TypeError):
            return JSONResponse(status_code=400, content={
                "error": f"messages must be 1-{MAX_CHAT_MESSAGES} {{role, content}} items, at most {MAX_CHAT_CHARS} characters"})
        messages = [{"role": m["role"], "content": m["content"]} for m in messages]
        options = {} if temperature is None else {"temperature": float(temperature)}

        async def lines():
            def line(obj: dict) -> str:
                return json.dumps(obj, ensure_ascii=False) + "\n"
            stream = app.state.backends.llm.stream(messages, **options)
            try:
                async for chunk in stream:
                    text = strip_cjk(chunk)
                    if text:
                        yield line({"delta": text})
                yield line({"done": True})
            except BackendUnavailable as exc:
                yield line({"error": str(exc) or "AI backend unavailable"})
            except Exception as exc:  # noqa: BLE001  the stream is already open: report in-band
                yield line({"error": f"{type(exc).__name__}: {exc}"[:300]})
            finally:   # also runs when the client disconnects (GeneratorExit / cancellation)
                aclose = getattr(stream, "aclose", None)
                if aclose:
                    try:
                        await aclose()
                    except Exception:  # noqa: BLE001
                        pass

        return StreamingResponse(lines(), media_type="application/x-ndjson")

    @app.post("/embed")
    async def embed(request: Request, x_ai_token: Optional[str] = Header(default=None)):
        """Body: {"texts": [...]} (at most 64). Returns one vector per text, from the local embedding model."""
        if not authorized(x_ai_token):
            return JSONResponse(status_code=401, content={"error": "unauthorized"})
        try:
            texts = (await request.json()).get("texts")
        except (ValueError, AttributeError):
            texts = None
        if not isinstance(texts, list) or not texts or len(texts) > 64 or not all(isinstance(t, str) and t.strip() for t in texts):
            return JSONResponse(status_code=400, content={"error": "texts must be 1-64 non-empty strings"})
        vectors = await app.state.backends.llm.embed([t[:2000] for t in texts])
        return {"vectors": vectors}

    async def read_audio(request: Request, limit: int = MAX_AUDIO_BYTES) -> bytes:
        body = await request.body()
        if len(body) > limit:
            raise PronunciationError(f"audio is longer than {limit // 32000}s")
        if len(body) % 2:
            body = body[:-1]
        return body

    @app.post("/pronunciation/score")
    async def pronunciation_score(request: Request, text: str = "", x_ai_token: Optional[str] = Header(default=None)):
        """Body: raw 16 kHz mono PCM16. Query: the reference sentence the learner was reading."""
        if not authorized(x_ai_token):
            return JSONResponse(status_code=401, content={"error": "unauthorized"})
        if getattr(app.state, "scorer", None) is None:
            return JSONResponse(status_code=503, content={"error": "pronunciation scoring is not available"})
        try:
            return await app.state.scorer.score(await read_audio(request), text[:400])
        except PronunciationError as exc:
            return JSONResponse(status_code=422, content={"error": str(exc)})

    @app.post("/tts")
    async def tts_speak(request: Request, x_ai_token: Optional[str] = Header(default=None)):
        """Body: {"text": str (<= 300 chars), "lang": "en"|"vi", "voice"?: str, "speed"?: 0.5-1.5}. Returns a WAV (24 kHz mono).
        Used by the website to play the corrected sentence in a speaking report."""
        if not authorized(x_ai_token):
            return JSONResponse(status_code=401, content={"error": "unauthorized"})
        try:
            data = await request.json()
            text = strip_cjk(str(data.get("text", ""))).strip()
            lang = data.get("lang", "en")
            speed = float(data.get("speed", 1.0))
            voice = str(data.get("voice") or "")
        except (ValueError, AttributeError, TypeError):
            return JSONResponse(status_code=400, content={"error": "invalid body"})
        if not text or len(text) > 300 or lang not in ("en", "vi") or not 0.5 <= speed <= 1.5:
            return JSONResponse(status_code=400, content={"error": "text must be 1-300 characters, lang en or vi, speed 0.5-1.5"})
        pcm = b"".join([chunk async for chunk in app.state.backends.tts.synthesize(text, lang, voice, speed)])
        if not pcm:
            return JSONResponse(status_code=422, content={"error": "nothing to say"})
        buffer = io.BytesIO()
        with wave.open(buffer, "wb") as out:
            out.setnchannels(1)
            out.setsampwidth(2)
            out.setframerate(OUTPUT_SAMPLE_RATE)
            out.writeframes(pcm)
        return Response(content=buffer.getvalue(), media_type="audio/wav")

    @app.post("/stt/transcribe")
    async def stt_transcribe(request: Request, language: str = "en", x_ai_token: Optional[str] = Header(default=None)):
        """Body: raw 16 kHz mono PCM16. Used by the Speaking mock exam."""
        if not authorized(x_ai_token):
            return JSONResponse(status_code=401, content={"error": "unauthorized"})
        try:
            pcm = await read_audio(request, MAX_SPEECH_BYTES)
        except PronunciationError as exc:
            return JSONResponse(status_code=422, content={"error": str(exc)})
        if len(pcm) < 3200:
            return JSONResponse(status_code=422, content={"error": "audio is too short"})
        # "auto" lets Whisper detect the language (the assistant's microphone button); anything unknown keeps English.
        lang = None if language == "auto" else (language if language in ("en", "vi") else "en")
        result = await app.state.backends.stt.transcribe(pcm, 16000, lang)
        return {"text": result.text, "language": result.language, "seconds": round(len(pcm) / 32000, 2)}

    @app.post("/media/transcribe")
    async def media_transcribe(request: Request, language: str = "en", suffix: str = ".bin",
                               x_ai_token: Optional[str] = Header(default=None)):
        """Body: an audio or video file (any format ffmpeg reads). Returns sentence segments with start/end seconds."""
        if not authorized(x_ai_token):
            return JSONResponse(status_code=401, content={"error": "unauthorized"})
        suffix = suffix if suffix.startswith(".") and suffix[1:].isalnum() and len(suffix) <= 6 else ".bin"
        size = 0
        with tempfile.NamedTemporaryFile(suffix=suffix, delete=True) as handle:
            async for chunk in request.stream():
                size += len(chunk)
                if size > MAX_MEDIA_BYTES:
                    return JSONResponse(status_code=413, content={"error": "file is larger than 300 MB"})
                handle.write(chunk)
            handle.flush()
            try:
                pcm = await decode_to_pcm16(handle.name)
            except MediaError as exc:
                return JSONResponse(status_code=422, content={"error": str(exc)})
            thumbnail_jpeg = None
            if suffix.lower() in VIDEO_SUFFIXES:  # a picture of the video, taken early so a black first frame is skipped
                thumbnail_jpeg = await extract_thumbnail(handle.name, min(max(len(pcm) / 32000 * 0.1, 1.0), 8.0))
        if len(pcm) < 16000:
            return JSONResponse(status_code=422, content={"error": "audio is too short"})
        found = await app.state.backends.stt.transcribe_words(pcm, language if language in ("en", "vi") else "en")
        result = {"duration": round(len(pcm) / 32000, 2), "language": found["language"],
                  "segments": sentences_from_words(found["words"])}
        if thumbnail_jpeg:
            result["thumbnail"] = base64.b64encode(thumbnail_jpeg).decode("ascii")
        return result

    @app.websocket("/voice/ws")
    async def voice_ws(ws: WebSocket, token: Optional[str] = None):
        header_token = ws.headers.get("x-ai-token")
        if not authorized(header_token or token):
            await ws.close(code=4401)
            return
        await ws.accept()
        lock = asyncio.Lock()

        async def send_json(payload: dict) -> None:
            async with lock:
                await ws.send_text(json.dumps(payload, ensure_ascii=False))

        async def send_bytes(payload: bytes) -> None:
            async with lock:
                await ws.send_bytes(payload)

        b = app.state.backends
        voice_cfg = settings.voice
        session = VoiceSession(
            b.llm, b.stt, b.tts, b.vad_factory(), send_json, send_bytes,
            max_history_chars=int(voice_cfg.get("max_history_chars", 6000)),
            max_session_seconds=int(voice_cfg.get("max_session_seconds", 900)),
            tutor=app.state.tutor, scorer=getattr(app.state, "scorer", None),
        )
        try:
            while not session.ended:
                message = await ws.receive()
                if message["type"] == "websocket.disconnect":
                    break
                if message.get("bytes") is not None:
                    await session.handle_audio(message["bytes"])
                elif message.get("text") is not None:
                    try:
                        data = json.loads(message["text"])
                    except json.JSONDecodeError:
                        continue
                    if isinstance(data, dict):
                        await session.handle_json(data)
        except WebSocketDisconnect:
            pass  # the browser closed the page: an ordinary end of a session, not an error
        except BackendUnavailable as exc:
            try:
                await send_json({"type": "error", "code": "ai_unavailable", "message": str(exc)})
            except (WebSocketDisconnect, RuntimeError):
                pass
        finally:
            await session._cancel_turn(announce=False)
            try:
                await ws.close()
            except RuntimeError:
                pass

    @app.websocket("/shadow/ws")
    async def shadow_ws(ws: WebSocket, token: Optional[str] = None):
        """Realtime shadowing (contract: docs/agents/shadowing.md section 1). One session, many turns."""
        header_token = ws.headers.get("x-ai-token")
        if not authorized(header_token or token):
            await ws.close(code=4401)
            return
        await ws.accept()
        lock = asyncio.Lock()

        async def send_json(payload: dict) -> None:
            async with lock:
                await ws.send_text(json.dumps(payload, ensure_ascii=False))

        scorer = getattr(app.state, "scorer", None)
        if scorer is None:
            await send_json({"type": "error", "message": "pronunciation scoring is not available"})
            await ws.close(code=1011)
            return
        vad_cfg = settings.vad
        session = ShadowSession(
            scorer, lambda: EnergyVAD(threshold=float(vad_cfg.get("threshold", 0.015)), min_silence_ms=SHADOW_SILENCE_MS,
                                      min_speech_ms=int(vad_cfg.get("min_speech_ms", 160))), send_json)
        try:
            while True:
                message = await ws.receive()
                if message["type"] == "websocket.disconnect":
                    break
                if message.get("bytes") is not None:
                    frame = message["bytes"]
                    if len(frame) > MAX_SHADOW_FRAME:
                        await send_json({"type": "error", "message": "audio frame is larger than 64 KB"})
                        continue
                    for event in await session.on_audio(frame):
                        await send_json(event)
                elif message.get("text") is not None:
                    if len(message["text"]) > MAX_SHADOW_CONTROL:
                        await send_json({"type": "error", "message": "control frame is too large"})
                        continue
                    try:
                        data = json.loads(message["text"])
                    except json.JSONDecodeError:
                        await send_json({"type": "error", "message": "invalid JSON"})
                        continue
                    kind = data.get("type") if isinstance(data, dict) else None
                    if kind == "start":
                        text = data.get("text")
                        await send_json(await session.start(text if isinstance(text, str) else ""))
                    elif kind == "stop":
                        await send_json(await session.stop())
                    elif kind == "cancel":
                        session.cancel()
                    else:
                        await send_json({"type": "error", "message": "unknown message type"})
        except (WebSocketDisconnect, RuntimeError):
            pass  # the browser closed the page
        except Exception as exc:  # noqa: BLE001  never take the service down because of one connection
            print(f"[shadow] connection failed: {type(exc).__name__}: {exc}")
        finally:
            session.cancel()
            try:
                await ws.close()
            except RuntimeError:
                pass

    @app.exception_handler(BackendUnavailable)
    async def unavailable_handler(_, exc: BackendUnavailable):
        return JSONResponse(status_code=503, content={"error": str(exc)})

    return app


_default: Optional[FastAPI] = None


def __getattr__(name: str):
    """`uvicorn app.main:app` resolves `app` lazily, so importing this module in tests needs no config file."""
    global _default
    if name == "app":
        if _default is None:
            _default = create_app()
        return _default
    raise AttributeError(name)
