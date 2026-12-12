"""Decode any audio/video file to 16 kHz mono PCM16 with ffmpeg."""
from __future__ import annotations

import asyncio
import shutil

from ..backends.base import BackendUnavailable


class MediaError(ValueError):
    pass


async def decode_to_pcm16(path: str, max_seconds: float = 3600.0) -> bytes:
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise BackendUnavailable("ffmpeg is not installed (brew install ffmpeg)")
    process = await asyncio.create_subprocess_exec(
        ffmpeg, "-v", "error", "-nostdin", "-i", path, "-vn", "-t", str(max_seconds + 1),
        "-ac", "1", "-ar", "16000", "-f", "s16le", "-",
        stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
    out, err = await process.communicate()
    if process.returncode != 0 or not out:
        raise MediaError("could not read audio from this file: " + err.decode("utf-8", "replace")[-200:])
    if len(out) / 32000 > max_seconds:
        raise MediaError(f"media is longer than {int(max_seconds // 60)} minutes")
    return out


VIDEO_SUFFIXES = {".mp4", ".webm", ".mov", ".mkv", ".m4v", ".avi"}


async def extract_thumbnail(path: str, at_seconds: float = 2.0, width: int = 640) -> bytes | None:
    """One JPEG frame of a video (None when the file has no picture or ffmpeg is missing): used as the lesson cover."""
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        return None
    process = await asyncio.create_subprocess_exec(
        ffmpeg, "-v", "error", "-nostdin", "-ss", f"{max(0.0, at_seconds):.2f}", "-i", path,
        "-frames:v", "1", "-vf", f"scale='min({width},iw)':-2", "-q:v", "4", "-f", "image2pipe", "-vcodec", "mjpeg", "-",
        stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
    out, _ = await process.communicate()
    if process.returncode != 0 or len(out) < 500:
        return None
    return out
