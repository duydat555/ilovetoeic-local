"""Builds backend instances from the active profile's config."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Callable

from ..settings import Settings
from .base import BackendUnavailable, LLMBackend, STTBackend, TTSBackend, VADBackend
from .energy_vad import EnergyVAD
from .fake import FakeLLM, FakeSTT, FakeTTS
from .ollama_llm import OllamaLLM


@dataclass
class Backends:
    llm: LLMBackend
    stt: STTBackend
    tts: TTSBackend
    vad_factory: Callable[[], VADBackend]


def _build_llm(cfg: dict) -> LLMBackend:
    kind = cfg.get("backend", "ollama")
    if kind == "fake":
        return FakeLLM()
    if kind == "ollama":
        return OllamaLLM(base_url=cfg.get("base_url", "http://127.0.0.1:11434"), model=cfg.get("model", "gemma4:26b-mlx"),
                         keep_alive=cfg.get("keep_alive", "30m"), num_ctx=int(cfg.get("num_ctx", 4096)),
                         temperature=float(cfg.get("temperature", 0.6)),
                         embed_model=cfg.get("embed_model", "bge-m3"),
                         structured_min_temperature=float(cfg.get("structured_min_temperature", 0.0)),
                         sampling={k: cfg[k] for k in ("top_p", "top_k", "repeat_penalty") if k in cfg})
    raise BackendUnavailable(f"Unknown llm backend {kind!r}")


def _build_stt(cfg: dict) -> STTBackend:
    kind = cfg.get("backend", "fake")
    if kind == "fake":
        return FakeSTT()
    if kind == "mlx-whisper":
        from .mlx_whisper_stt import MlxWhisperSTT
        return MlxWhisperSTT(model=cfg.get("model", "mlx-community/whisper-large-v3-turbo"))
    raise BackendUnavailable(f"STT backend {kind!r} is not available in this build")


def _build_tts_engine(cfg: dict) -> TTSBackend:
    kind = cfg.get("backend", "fake")
    if kind == "fake":
        return FakeTTS()
    if kind == "kokoro-onnx":
        from .kokoro_tts import KokoroTTS
        return KokoroTTS(model_path=_model_path(cfg["model_path"]), voices_path=_model_path(cfg["voices_path"]),
                         default_voice=cfg.get("voice", "am_michael"))
    if kind == "vieneu":
        from .vieneu_tts import VieNeuTTS
        return VieNeuTTS(model_dir=_model_path(cfg["model_dir"]), codec_dir=_model_path(cfg["codec_dir"]),
                         voice=cfg.get("voice", "Hải Đăng"),
                         voices_dir=_model_path(cfg["voices_dir"]) if cfg.get("voices_dir") else None)
    if kind == "piper":
        from .piper_tts import PiperTTS
        return PiperTTS(model_path=_model_path(cfg["model_path"]))
    raise BackendUnavailable(f"TTS backend {kind!r} is not available in this build")


def _model_path(value: str) -> str:
    """Paths in the config are relative to the ai-service folder."""
    from pathlib import Path
    path = Path(value)
    return str(path if path.is_absolute() else Path(__file__).resolve().parents[2] / path)


def _build_tts(tts_cfg: dict) -> TTSBackend:
    languages = {k: v for k, v in tts_cfg.items() if isinstance(v, dict)}
    if not languages:
        return _build_tts_engine(tts_cfg)
    if len(languages) == 1:
        return _build_tts_engine(next(iter(languages.values())))
    from .routing_tts import RoutingTTS
    return RoutingTTS({lang: _build_tts_engine(cfg) for lang, cfg in languages.items()},
                      default_voice=str(tts_cfg.get("default_voice") or ""))


def build_backends(settings: Settings) -> Backends:
    vad_cfg = settings.vad

    def make_vad() -> VADBackend:
        return EnergyVAD(threshold=float(vad_cfg.get("threshold", 0.015)),
                         min_silence_ms=int(vad_cfg.get("min_silence_ms", 600)),
                         min_speech_ms=int(vad_cfg.get("min_speech_ms", 160)))

    return Backends(
        llm=_build_llm(settings.llm),
        stt=_build_stt(settings.stt),
        tts=_build_tts(settings.tts),
        vad_factory=make_vad,
    )
