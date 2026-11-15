"""Small PCM helpers shared by the real STT/TTS backends (numpy only)."""
from __future__ import annotations

import numpy as np


def pcm16_to_float32(pcm: bytes) -> np.ndarray:
    return np.frombuffer(pcm, dtype="<i2").astype(np.float32) / 32768.0


def float32_to_pcm16(samples: np.ndarray) -> bytes:
    return (np.clip(samples, -1.0, 1.0) * 32767.0).astype("<i2").tobytes()


def resample(samples: np.ndarray, src_rate: int, dst_rate: int) -> np.ndarray:
    """High-quality (soxr) when available, otherwise linear interpolation, which is fine for 16-24 kHz speech.

    Going down from 48 kHz without a low-pass filter would alias, so soxr matters for VieNeu."""
    if src_rate == dst_rate or len(samples) == 0:
        return samples
    try:
        import soxr
        return soxr.resample(samples.astype(np.float32, copy=False), src_rate, dst_rate).astype(np.float32, copy=False)
    except ImportError:
        pass
    target_len = max(1, int(round(len(samples) * dst_rate / src_rate)))
    positions = np.linspace(0, len(samples) - 1, target_len)
    return np.interp(positions, np.arange(len(samples)), samples).astype(np.float32)


def chunk_pcm(pcm: bytes, seconds: float = 0.2, rate: int = 24000) -> list[bytes]:
    """Split audio so the client can start playing before a whole sentence has been sent."""
    size = int(rate * seconds) * 2
    return [pcm[i:i + size] for i in range(0, len(pcm), size)] or [b""]
