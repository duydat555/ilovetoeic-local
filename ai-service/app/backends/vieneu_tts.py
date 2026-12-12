"""Vietnamese text-to-speech with VieNeu-TTS v3 Turbo (torch-free ONNX, 48 kHz, bilingual en/vi).

Natural-sounding preset voices, and English words inside Vietnamese sentences are pronounced as English.

Why local files: the Hugging Face cache stores the weights behind symlinks, and onnxruntime >= 1.2x refuses
external-data files that resolve outside the model directory. We therefore keep real copies under models/
(see scripts/download_models.py) and point the SDK at them.
"""
from __future__ import annotations

import asyncio
import json
import threading
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import AsyncIterator, List, Optional

import numpy as np

from .audio_utils import float32_to_pcm16, resample
from .base import OUTPUT_SAMPLE_RATE, BackendUnavailable, TTSBackend

VIENEU_RATE = 48000


def _use_local_codec(codec_dir: Path) -> None:
    """Make the SDK read the audio codec from our real-file copy instead of the symlinked HF cache."""
    from vieneu._v3_turbo_engine import onnx_runtime_lite as engine

    original = engine.OnnxV3LiteEngine._fetch
    codec_repo = engine._CODEC_REPO

    def fetch(repo, files, subfolder):
        return codec_dir if repo == codec_repo else original(repo, files, subfolder)

    engine.OnnxV3LiteEngine._fetch = staticmethod(fetch)


class VieNeuTTS(TTSBackend):
    def __init__(self, model_dir: str, codec_dir: str, voice: str = "Hải Đăng", voices_dir: Optional[str] = None):
        self.model_dir, self.codec_dir, self.default_voice = Path(model_dir), Path(codec_dir), voice
        self._engine = None
        self._voices: List[str] = []
        self._custom = self._scan_custom_voices(Path(voices_dir)) if voices_dir else {}
        self._pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="tts-vi")

    @staticmethod
    def _scan_custom_voices(root: Path) -> dict:
        """Own voices: models/voices/<folder>/ref.wav (about 5-8 s of clean speech) + voice.json {"name": "..."}.

        The reference clip carries the speaker and the speaking style; nothing is trained. These folders live under
        models/ (not committed): only add a voice you are allowed to use.
        """
        found = {}
        for meta in sorted(root.glob("*/voice.json")) if root.is_dir() else []:
            try:
                name = str(json.loads(meta.read_text(encoding="utf-8")).get("name") or "").strip()
            except (OSError, ValueError):
                continue
            ref = meta.parent / "ref.wav"
            if name and ref.is_file():
                found[name] = ref
        return found

    def owns_voice(self, voice: str) -> bool:
        return voice in self._custom

    def _load(self):
        if self._engine is None:
            try:
                from vieneu import Vieneu
            except ImportError as exc:
                raise BackendUnavailable("vieneu is not installed (pip install -r requirements-mac.txt)") from exc
            for needed in (self.model_dir / "onnx_update" / "vieneu_prefill.onnx", self.codec_dir / "moss_audio_tokenizer_decode_full.onnx"):
                if not needed.is_file():
                    raise BackendUnavailable(f"VieNeu file missing: {needed} (run scripts/download_models.py)")
            _use_local_codec(self.codec_dir)
            self._engine = Vieneu(backbone_repo=str(self.model_dir), onnx_dir=str(self.model_dir / "onnx_update"))
            self._voices = [name for _label, name in self._engine.list_preset_voices()] + list(self._custom)
        return self._engine

    def voice_names(self) -> List[str]:
        self._load()
        return list(self._voices)

    def _resolve_voice(self, requested: str) -> str:
        """The learner's choice if it exists, otherwise the configured default (never an error mid-conversation)."""
        self._load()
        if requested in self._voices:
            return requested
        return self.default_voice if self.default_voice in self._voices else self._voices[0]

    @staticmethod
    def _to_pcm(chunk: np.ndarray) -> bytes:
        return float32_to_pcm16(resample(np.asarray(chunk, dtype=np.float32).reshape(-1), VIENEU_RATE, OUTPUT_SAMPLE_RATE))

    async def synthesize(self, text: str, lang: str, voice: str = "", speed: float = 1.0) -> AsyncIterator[bytes]:
        """Streams audio as the model produces it. `speed` is not supported by this engine and is ignored."""
        loop = asyncio.get_running_loop()
        queue: "asyncio.Queue[object]" = asyncio.Queue()
        stop = threading.Event()

        def worker() -> None:
            stream = None
            try:
                name = self._resolve_voice(voice)          # also loads the engine on first use
                ref = self._custom.get(name)
                stream = (self._engine.infer_stream(text, ref_audio=str(ref)) if ref
                          else self._engine.infer_stream(text, voice=name))
                for chunk in stream:
                    if stop.is_set():          # the learner interrupted: stop after the current chunk
                        break
                    loop.call_soon_threadsafe(queue.put_nowait, self._to_pcm(chunk))
            except BaseException as exc:  # reported to the caller below
                loop.call_soon_threadsafe(queue.put_nowait, exc)
            finally:
                if stream is not None:
                    stream.close()
                loop.call_soon_threadsafe(queue.put_nowait, None)

        self._pool.submit(worker)
        try:
            while True:
                item = await queue.get()
                if item is None:
                    return
                if isinstance(item, BaseException):
                    raise item
                yield item  # type: ignore[misc]
        finally:
            stop.set()

    async def warmup(self) -> None:
        async for _ in self.synthesize("Xin chào.", "vi", "", 1.0):
            pass
