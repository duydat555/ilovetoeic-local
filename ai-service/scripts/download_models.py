"""Download the TTS voice files into ai-service/models/ (skips files that are already complete).

Whisper and the Ollama model are fetched by their own tools (mlx-whisper on first use, `ollama pull`).
Run with:  python scripts/download_models.py
"""
from __future__ import annotations

import sys
import time
import urllib.request
from pathlib import Path

MODELS = Path(__file__).resolve().parents[1] / "models"

FILES = {
    "kokoro-v1.0.onnx": "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx",
    "voices-v1.0.bin": "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin",
    "vi_VN-vais1000-medium.onnx": "https://huggingface.co/rhasspy/piper-voices/resolve/main/vi/vi_VN/vais1000/medium/vi_VN-vais1000-medium.onnx",
    "vi_VN-vais1000-medium.onnx.json": "https://huggingface.co/rhasspy/piper-voices/resolve/main/vi/vi_VN/vais1000/medium/vi_VN-vais1000-medium.onnx.json",
}


def remote_size(url: str) -> int:
    with urllib.request.urlopen(urllib.request.Request(url, method="HEAD")) as response:
        return int(response.headers.get("Content-Length", 0))


def download(name: str, url: str, attempts: int = 30) -> None:
    """Resumable: a dropped or stalled connection continues from the bytes already on disk."""
    target = MODELS / name
    expected = remote_size(url)
    if target.is_file() and target.stat().st_size == expected:
        print(f"ok    {name} ({expected // 1_000_000} MB, already downloaded)")
        return
    partial = target.with_suffix(target.suffix + ".part")
    print(f"get   {name} ({expected // 1_000_000} MB)")
    for attempt in range(1, attempts + 1):
        have = partial.stat().st_size if partial.exists() else 0
        if have == expected:
            break
        request = urllib.request.Request(url, headers={"Range": f"bytes={have}-"} if have else {})
        try:
            with urllib.request.urlopen(request, timeout=30) as response, partial.open("ab" if have else "wb") as out:
                if have and response.status != 206:   # server ignored Range: start over
                    out.truncate(0)
                while chunk := response.read(1 << 20):
                    out.write(chunk)
        except (OSError, TimeoutError) as exc:
            done = partial.stat().st_size if partial.exists() else 0
            print(f"      attempt {attempt}: {exc} ({done // 1_000_000}/{expected // 1_000_000} MB), retrying")
            time.sleep(min(2 * attempt, 15))
    if not partial.exists() or partial.stat().st_size != expected:
        sys.exit(f"download of {name} did not finish; run the script again to continue")
    partial.replace(target)


def download_vieneu() -> None:
    """VieNeu-TTS and its audio codec as REAL files under models/ (not the symlinked Hugging Face cache).

    onnxruntime refuses external-data files that resolve outside the model folder, which is exactly what the
    symlinked cache looks like. Needs `pip install -r requirements-mac.txt` (huggingface_hub)."""
    from huggingface_hub import snapshot_download

    print("get   VieNeu-TTS v3 Turbo (~520 MB)")
    snapshot_download("pnnbao-ump/VieNeu-TTS-v3-Turbo", local_dir=str(MODELS / "vieneu"),
                      allow_patterns=["onnx_update/*", "config.json", "tokenizer.json", "speaker_encoder.onnx",
                                      "denoiser.onnx", "gguf/voices/*", "README.md"])
    print("get   MOSS audio codec (~90 MB)")
    snapshot_download("OpenMOSS-Team/MOSS-Audio-Tokenizer-Nano-ONNX", local_dir=str(MODELS / "moss-codec"))


def download_phoneme_model() -> None:
    """wav2vec2 phoneme recognizer used for pronunciation scoring (~1.3 GB, Apache-2.0). Resumes if interrupted."""
    from huggingface_hub import snapshot_download

    print("get   wav2vec2 espeak phoneme model (~1.3 GB)")
    snapshot_download("facebook/wav2vec2-lv-60-espeak-cv-ft", local_dir=str(MODELS / "wav2vec2-phoneme"),
                      allow_patterns=["*.json", "*.txt", "pytorch_model.bin"])


if __name__ == "__main__":
    MODELS.mkdir(exist_ok=True)
    for file_name, file_url in FILES.items():
        download(file_name, file_url)
    download_vieneu()
    download_phoneme_model()
    print("done")
