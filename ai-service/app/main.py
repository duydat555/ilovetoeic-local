"""ai-service entrypoint. Run: uvicorn app.main:app --host 0.0.0.0 --port 8100 (see scripts/)."""
from __future__ import annotations

import asyncio
import json
import secrets
import tempfile
from pathlib import Path
from contextlib import asynccontextmanager
from typing import Optional

from fastapi import FastAPI, Header, Request, WebSocket, WebSocketDisconnect
from fastapi.responses import JSONResponse, StreamingResponse

from .backends.base import BackendUnavailable
from .backends.factory import Backends, build_backends
from .pronunciation.scorer import PhonemeScorer, PronunciationError
from .settings import Settings, load_settings, ROOT
from .media.audio_io import MediaError, decode_to_pcm16
from .media.sentences import sentences_from_words
from .text.tasks import SCHEMAS, TaskError, generate_verified_questions, run_task
from .voice.lang import strip_cjk
from .voice.session import VoiceSession
from .voice.tutor import GrammarTutor


MAX_AUDIO_BYTES = 30 * 16000 * 2 + 4096     # 30 s of 16 kHz PCM16 (pronunciation scoring)
MAX_MEDIA_BYTES = 300 * 1024 * 1024
MAX_CHAT_MESSAGES = 40
MAX_CHAT_CHARS = 24000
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
        yield

    app = FastAPI(title="ilovetoeic ai-service", version="0.1.0", lifespan=lifespan)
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
        result = await app.state.backends.stt.transcribe(pcm, 16000, language if language in ("en", "vi") else "en")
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
        if len(pcm) < 16000:
            return JSONResponse(status_code=422, content={"error": "audio is too short"})
        found = await app.state.backends.stt.transcribe_words(pcm, language if language in ("en", "vi") else "en")
        return {"duration": round(len(pcm) / 32000, 2), "language": found["language"],
                "segments": sentences_from_words(found["words"])}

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
            tutor=app.state.tutor,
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
