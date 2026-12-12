"""Admin AI Content Studio: turn audio/video into dictation exercises and generate TOEIC questions with the local AI.

Everything is a DRAFT in `studio_projects` until an admin publishes it, and only admins can reach any of this.
Heavy work (transcription, translation, question generation) runs in a background task; the page polls the project.
"""
from __future__ import annotations

import asyncio
import base64
import ipaddress
import json
import re
import shutil
import socket
import uuid
from urllib.parse import parse_qs, urlparse
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field

from app import config
from app.db import db
from app.routers.features import require_admin
from app.services.ai_client import AiTaskError, ai_router
from app.services.studio_docx import DocxError, export_listening, export_questions, parse_listening, parse_questions

router = APIRouter(prefix="/api/v1/studio", tags=["Content Studio"])

STUDIO_DIR = Path(config.MEDIA_DIR) / "studio"
AUDIO_EXT = {".mp3", ".wav", ".m4a", ".ogg", ".flac", ".aac"}
VIDEO_EXT = {".mp4", ".webm", ".mov", ".mkv"}
MAX_UPLOAD_BYTES = 200 * 1024 * 1024
MAX_URL_SECONDS = 3600
MAX_SEGMENTS = 400
ENRICH_BATCH = 6
QUESTION_BATCH = 4
MAX_TIMING_WORDS = 120
_ID = re.compile(r"^[0-9a-f-]{36}$")
_YT_ID = re.compile(r"^[A-Za-z0-9_-]{11}$")
_YT_HOSTS = {"youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com"}
_background: set = set()


def _too_similar(a: str, b: str, threshold: float = 0.6) -> bool:
    """Near-duplicate questions: most of the words are shared (the small model likes to reuse one sentence)."""
    wa, wb = set(re.findall(r"[a-z']+", a.lower())), set(re.findall(r"[a-z']+", b.lower()))
    return bool(wa and wb) and len(wa & wb) / len(wa | wb) >= threshold


def youtube_id(raw: Any) -> Optional[str]:
    """The 11-char id of a YouTube watch / youtu.be / shorts / embed link, else None (other hosts never match)."""
    if not isinstance(raw, str):
        return None
    try:
        parts = urlparse(raw.strip())
    except ValueError:
        return None
    if parts.scheme not in ("http", "https") or not parts.hostname:
        return None
    host, path = parts.hostname.lower(), parts.path
    candidate = None
    if host in ("youtu.be", "www.youtu.be"):
        candidate = path.lstrip("/").split("/")[0]
    elif host in _YT_HOSTS:
        if path.rstrip("/") == "/watch":
            values = parse_qs(parts.query).get("v") or []
            candidate = values[0] if values else None
        else:
            match = re.match(r"^/(?:shorts|embed|live|v)/([^/?#]+)", path)
            candidate = match.group(1) if match else None
    return candidate if candidate and _YT_ID.match(candidate) else None


def canonical_youtube_url(raw: Any) -> Optional[str]:
    vid = youtube_id(raw)
    return f"https://www.youtube.com/watch?v={vid}" if vid else None


def _spawn(coro) -> None:
    task = asyncio.create_task(coro)
    _background.add(task)
    task.add_done_callback(_background.discard)


# ----------------------------------------------------------------------------- cover image (thumbnail)
COVER_EXT = {".jpg", ".jpeg", ".png", ".webp"}
MAX_COVER_BYTES = 4 * 1024 * 1024


def sniff_image_ext(raw: bytes) -> Optional[str]:
    """The real type of an uploaded picture from its first bytes (never from the client's file name)."""
    if raw[:3] == b"\xff\xd8\xff":
        return ".jpg"
    if raw[:8] == b"\x89PNG\r\n\x1a\n":
        return ".png"
    if raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        return ".webp"
    return None


def _save_cover(project_id: str, raw: bytes, ext: str) -> str:
    """Write the project's cover next to its media (replacing an older one) and return its media path."""
    folder = STUDIO_DIR / project_id
    folder.mkdir(parents=True, exist_ok=True)
    for old in folder.glob("cover.*"):
        old.unlink(missing_ok=True)
    (folder / f"cover{ext}").write_bytes(raw)
    return f"studio/{project_id}/cover{ext}"


def _fetch_youtube_cover(info: dict) -> Optional[bytes]:
    """Blocking: the picture YouTube shows for the video. Only https images of YouTube's own image hosts are fetched."""
    import urllib.request
    candidates = [f"https://i.ytimg.com/vi/{info['id']}/hqdefault.jpg"] if info.get("id") and _YT_ID.match(str(info["id"])) else []
    if isinstance(info.get("thumbnail"), str):
        candidates.append(info["thumbnail"])
    for url in candidates:
        host = urlparse(url).hostname or ""
        if urlparse(url).scheme != "https" or not (host == "ytimg.com" or host.endswith(".ytimg.com")):
            continue
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"}), timeout=15) as resp:
                raw = resp.read(MAX_COVER_BYTES + 1)
        except Exception:
            continue
        if len(raw) <= MAX_COVER_BYTES and sniff_image_ext(raw):
            return raw
    return None


def _cover_url(row: dict, data: dict) -> Optional[str]:
    path = data.get("cover_path")
    return f"/media/{path}" if path else None


# ----------------------------------------------------------------------------- storage helpers
def _row(project_id: str) -> dict:
    if not _ID.match(project_id):
        raise HTTPException(status_code=404, detail="Không tìm thấy dự án.")
    row = db.fetch_one("SELECT * FROM studio_projects WHERE id = ?", (project_id,), use_cache=False)
    if not row:
        raise HTTPException(status_code=404, detail="Không tìm thấy dự án.")
    return row


def _present(row: dict, with_data: bool = True) -> dict:
    out = {
        "id": row["id"], "kind": row["kind"], "title": row["title"], "status": row["status"], "progress": int(row["progress"] or 0),
        "error": row["error"], "mediaType": row["media_type"], "duration": row["duration_seconds"],
        "mediaUrl": f"/media/{row['media_path']}" if row["media_path"] else None, "publishedRef": row["published_ref"],
        "updatedAt": row["updated_at"].isoformat() if hasattr(row["updated_at"], "isoformat") else str(row["updated_at"]),
    }
    data = json.loads(row["data"]) if row["data"] else {}
    out["coverUrl"] = _cover_url(row, data)
    out["sourceVideoUrl"] = data.get("source_video_url")
    if with_data:
        out["data"] = data
    return out


def _update(project_id: str, **fields) -> None:
    columns = {"status": "status", "progress": "progress", "error": "error", "duration": "duration_seconds", "title": "title",
               "published_ref": "published_ref", "media_path": "media_path", "media_type": "media_type"}
    sets, params = [], []
    for key, value in fields.items():
        if key == "data":
            sets.append("data = ?")
            params.append(json.dumps(value, ensure_ascii=False))
        else:
            sets.append(f"{columns[key]} = ?")
            params.append(value)
    db.execute(f"UPDATE studio_projects SET {', '.join(sets)} WHERE id = ?", (*params, project_id), invalidate_cache=False)


def _create(user_id: str, kind: str, title: str, media_path: Optional[str] = None, media_type: Optional[str] = None,
            data: Optional[dict] = None) -> str:
    project_id = str(uuid.uuid4())
    db.execute(
        "INSERT INTO studio_projects (id, created_by, kind, title, status, progress, media_path, media_type, data) "
        "VALUES (?, ?, ?, ?, 'processing', 0, ?, ?, ?)",
        (project_id, user_id, kind, title[:255], media_path, media_type, json.dumps(data or {}, ensure_ascii=False)),
        invalidate_cache=False,
    )
    return project_id


# ----------------------------------------------------------------------------- validation of editor data
def clean_timings(raw: Any, start: float, end: float) -> List[dict]:
    """Per-word timings [{word,start,end}] (absolute seconds) of one sentence: monotonic and inside [start, end].
    Anything unusable (not a list, too many words, empty) gives [] so a sentence never carries half-broken karaoke."""
    if not isinstance(raw, list) or not raw or len(raw) > MAX_TIMING_WORDS:
        return []
    out: List[dict] = []
    cursor = start
    for item in raw:
        if not isinstance(item, dict):
            return []
        word = re.sub(r"\s+", " ", str(item.get("word") or "")).strip()[:40]
        try:
            w_start, w_end = float(item.get("start")), float(item.get("end"))
        except (TypeError, ValueError):
            return []
        if not word:
            continue
        w_start = min(max(w_start, cursor, start), end)
        w_end = min(max(w_end, w_start), end)
        out.append({"word": word, "start": round(w_start, 3), "end": round(w_end, 3)})
        cursor = w_start
    return out


def clean_segments(raw: Any) -> List[dict]:
    if not isinstance(raw, list) or len(raw) > MAX_SEGMENTS:
        raise HTTPException(status_code=422, detail=f"Cần danh sách tối đa {MAX_SEGMENTS} câu.")
    out = []
    for n, item in enumerate(raw):
        if not isinstance(item, dict):
            raise HTTPException(status_code=422, detail="Câu không hợp lệ.")
        try:
            start, end = round(float(item.get("start")), 2), round(float(item.get("end")), 2)
        except (TypeError, ValueError):
            raise HTTPException(status_code=422, detail=f"Câu {n + 1}: thời gian không hợp lệ.")
        if start < 0 or end <= start:
            raise HTTPException(status_code=422, detail=f"Câu {n + 1}: thời gian kết thúc phải sau thời gian bắt đầu.")
        words = [str(w).strip()[:40] for w in (item.get("words") or []) if str(w).strip()][:8]
        segment = {"id": str(item.get("id") or f"s{n + 1}")[:20], "start": start, "end": end,
                   "text": str(item.get("text") or "").strip()[:600],
                   "translation": str(item.get("translation") or "").strip()[:900], "words": words}
        timings = clean_timings(item.get("timings"), start, end)  # `words` = words to fill; `timings` = per-word karaoke times
        if timings:
            segment["timings"] = timings
        out.append(segment)
    return sorted(out, key=lambda s: s["start"])


def clean_questions(raw: Any) -> List[dict]:
    if not isinstance(raw, list) or len(raw) > 60:
        raise HTTPException(status_code=422, detail="Cần danh sách tối đa 60 câu hỏi.")
    out = []
    for n, item in enumerate(raw):
        options = item.get("options") if isinstance(item, dict) else None
        if not isinstance(options, dict):
            raise HTTPException(status_code=422, detail=f"Câu {n + 1}: thiếu đáp án A-D.")
        answer = str(item.get("answer") or "").upper()
        out.append({
            "id": str(item.get("id") or f"q{n + 1}")[:20], "question": str(item.get("question") or "").strip()[:600],
            "options": {k: str(options.get(k) or "").strip()[:200] for k in "ABCD"},
            "answer": answer if answer in ("A", "B", "C", "D") else "",
            "explanation": str(item.get("explanation") or "").strip()[:1500], "point": str(item.get("point") or "").strip()[:120]})
    return out


# ----------------------------------------------------------------------------- background jobs
async def _enrich(segments: List[dict], ids: Optional[List[str]] = None, progress=None) -> int:
    """Translate and pick fill-in words for segments; returns how many batches failed (those segments stay as they were)."""
    targets = [s for s in segments if ids is None or s["id"] in ids]
    failed = 0
    for offset in range(0, len(targets), ENRICH_BATCH):
        batch = targets[offset:offset + ENRICH_BATCH]
        try:
            result = await ai_router.post_task("studio_enrich", {"items": [{"i": n, "text": s["text"]} for n, s in enumerate(batch)]},
                                               timeout=240.0)
            for entry in result.get("items", []):
                seg = batch[entry["i"]] if 0 <= entry["i"] < len(batch) else None
                if seg is not None:
                    seg["translation"] = entry.get("translation_vi") or seg["translation"]
                    seg["words"] = entry.get("words_to_fill") or seg["words"]
        except (AiTaskError, KeyError, IndexError, TypeError):
            failed += 1
        if progress:
            progress(min(1.0, (offset + len(batch)) / max(len(targets), 1)))
    return failed


async def _process_media(project_id: str, path: Path, ext: str, language: str, extra: Optional[dict] = None) -> None:
    try:
        raw = await asyncio.to_thread(path.read_bytes)
        found = await ai_router.request("/media/transcribe", content=raw, params={"language": language, "suffix": ext}, timeout=1800.0)
        segments = []
        for n, s in enumerate(found.get("segments", [])[:MAX_SEGMENTS]):
            segment = {"id": f"s{n + 1}", "start": s["start"], "end": s["end"], "text": s["text"], "translation": "", "words": []}
            timings = clean_timings(s.get("words"), float(s["start"]), float(s["end"]))
            if timings:
                segment["timings"] = timings
            segments.append(segment)
        if not segments:
            raise AiTaskError(422, "Không nghe thấy lời nói nào trong file này.")
        data = {"segments": segments, "language": found.get("language", language),
                "settings": {"part": "Part 3", "difficulty": "medium"}, **(extra or {})}
        if not data.get("cover_path") and found.get("thumbnail"):  # a frame of the video, made by the AI service
            try:
                raw_cover = base64.b64decode(found["thumbnail"], validate=True)
                if len(raw_cover) <= MAX_COVER_BYTES and sniff_image_ext(raw_cover):
                    data["cover_path"] = _save_cover(project_id, raw_cover, ".jpg")
            except ValueError:
                pass
        _update(project_id, data=data, duration=found.get("duration"), progress=35)
        failed = await _enrich(segments, progress=lambda f: _update(project_id, progress=35 + int(f * 63)))
        _update(project_id, data=data, status="ready", progress=100,
                error=("Một số câu chưa được dịch, hãy bấm 'Dịch lại câu thiếu'." if failed else None))
    except AiTaskError as exc:
        _update(project_id, status="failed", error=exc.message[:480])
    except Exception as exc:  # never leave a project spinning forever
        _update(project_id, status="failed", error=f"Lỗi xử lý: {type(exc).__name__}"[:480])


async def _generate_questions(project_id: str, topic: str, count: int, level: int, focus: str) -> None:
    questions: List[dict] = []
    discarded = 0
    try:
        remaining = count
        attempts = 0
        while remaining > 0 and attempts < 6:
            attempts += 1
            want = min(QUESTION_BATCH, remaining)
            result = await ai_router.post_task(
                "studio_questions", {"topic": topic, "count": want, "level": level, "focus": focus,
                                     "avoid": [q["question"] for q in questions]}, timeout=400.0)
            discarded += int(result.get("discarded", 0))
            for q in result.get("questions", []):
                if not any(_too_similar(q["question"], e["question"]) for e in questions):
                    questions.append({"id": f"q{len(questions) + 1}", "question": q["question"], "answer": q["answer"],
                                      "options": {"A": q["a"], "B": q["b"], "C": q["c"], "D": q["d"]},
                                      "explanation": q.get("explanation_vi", ""), "point": q.get("point", "")})
            remaining = count - len(questions)
            _update(project_id, progress=min(95, int(100 * len(questions) / count)),
                    data={"questions": questions[:count], "topic": topic, "level": level, "discarded": discarded})
        if not questions:
            raise AiTaskError(422, "AI chưa tạo được câu hỏi hợp lệ, hãy thử lại hoặc đổi chủ đề.")
        _update(project_id, status="ready", progress=100,
                data={"questions": questions[:count], "topic": topic, "level": level, "discarded": discarded})
    except AiTaskError as exc:
        _update(project_id, status="failed", error=exc.message[:480])
    except Exception as exc:
        _update(project_id, status="failed", error=f"Lỗi xử lý: {type(exc).__name__}"[:480])


# ----------------------------------------------------------------------------- endpoints: projects
@router.get("/projects")
def list_projects(user=Depends(require_admin)):
    rows = db.fetch_all("SELECT * FROM studio_projects WHERE created_by = ? ORDER BY updated_at DESC LIMIT 100",
                        (user["id"],), use_cache=False) or []
    return {"projects": [_present(r, with_data=False) for r in rows]}


@router.get("/projects/{project_id}")
def get_project(project_id: str, user=Depends(require_admin)):
    return _present(_row(project_id))


@router.post("/projects/upload")
async def upload(request: Request, filename: str = Query(min_length=1, max_length=200), title: str = Query(default="", max_length=200),
                 language: str = Query(default="en", pattern="^(en|vi)$"), user=Depends(require_admin)):
    """Body: the raw audio or video file. A raw body keeps the server free of multipart parsing and streams to disk."""
    ext = Path(filename).suffix.lower()
    if ext not in AUDIO_EXT | VIDEO_EXT:
        raise HTTPException(status_code=422, detail="Chỉ nhận file âm thanh (mp3, wav, m4a, ogg, flac) hoặc video (mp4, webm, mov, mkv).")
    if not ai_router.enabled:
        raise HTTPException(status_code=503, detail="Chưa cấu hình máy chủ AI.")
    project_id = str(uuid.uuid4())
    folder = STUDIO_DIR / project_id
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / f"source{ext}"
    size = 0
    try:
        with target.open("wb") as handle:
            async for chunk in request.stream():
                size += len(chunk)
                if size > MAX_UPLOAD_BYTES:
                    raise HTTPException(status_code=413, detail="File lớn hơn 200 MB.")
                handle.write(chunk)
        if size < 2048:
            raise HTTPException(status_code=422, detail="File quá nhỏ hoặc rỗng.")
    except BaseException:
        shutil.rmtree(folder, ignore_errors=True)
        raise
    db.execute(
        "INSERT INTO studio_projects (id, created_by, kind, title, status, progress, media_path, media_type, data) "
        "VALUES (?, ?, 'listening', ?, 'processing', 0, ?, ?, '{}')",
        (project_id, user["id"], (title or Path(filename).stem)[:255], f"studio/{project_id}/source{ext}",
         "video" if ext in VIDEO_EXT else "audio"), invalidate_cache=False)
    _spawn(_process_media(project_id, target, ext, language))
    return _present(_row(project_id), with_data=False)


@router.put("/projects/{project_id}/cover")
async def upload_cover(project_id: str, request: Request, user=Depends(require_admin)):
    """Body: a JPG, PNG or WebP picture (max 4 MB) that becomes the lesson's thumbnail. The type is read from the bytes."""
    row = _row(project_id)
    if row["kind"] != "listening":
        raise HTTPException(status_code=409, detail="Chỉ bộ luyện nghe mới có ảnh bìa.")
    if row["status"] == "published":
        raise HTTPException(status_code=409, detail="Bộ đã xuất bản, không đổi ảnh bìa ở đây.")
    raw = b""
    async for chunk in request.stream():
        raw += chunk
        if len(raw) > MAX_COVER_BYTES:
            raise HTTPException(status_code=413, detail="Ảnh lớn hơn 4 MB.")
    ext = sniff_image_ext(raw)
    if not ext:
        raise HTTPException(status_code=422, detail="Chỉ nhận ảnh JPG, PNG hoặc WebP.")
    data = json.loads(row["data"] or "{}")
    data["cover_path"] = await asyncio.to_thread(_save_cover, project_id, raw, ext)
    _update(project_id, data=data)
    return _present(_row(project_id))


@router.delete("/projects/{project_id}/cover")
def remove_cover(project_id: str, user=Depends(require_admin)):
    row = _row(project_id)
    if row["status"] == "published":
        raise HTTPException(status_code=409, detail="Bộ đã xuất bản, không đổi ảnh bìa ở đây.")
    data = json.loads(row["data"] or "{}")
    for old in (STUDIO_DIR / project_id).glob("cover.*"):
        old.unlink(missing_ok=True)
    if data.pop("cover_path", None):
        _update(project_id, data=data)
    return _present(_row(project_id))


# ----------------------------------------------------------------------------- import from a link
def _check_public_url(raw: str) -> str:
    """Only http(s) links to public hosts: the server must not be usable to fetch things on its own network."""
    url = raw.strip()
    parts = urlparse(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise HTTPException(status_code=422, detail="Đường dẫn phải bắt đầu bằng http:// hoặc https://.")
    try:
        addresses = {info[4][0] for info in socket.getaddrinfo(parts.hostname, None)}
    except socket.gaierror:
        raise HTTPException(status_code=422, detail="Không tìm thấy trang web của đường dẫn này.")
    for address in addresses:
        ip = ipaddress.ip_address(address.split("%")[0])
        if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved or ip.is_multicast:
            raise HTTPException(status_code=422, detail="Không nhận đường dẫn trỏ về mạng nội bộ.")
    return url


def _download_audio(url: str, folder: Path, progress) -> dict:
    """Blocking: fetch the audio of a link (YouTube, direct mp3/mp4 …) into folder/source.<ext>. Audio is enough: the AI only
    listens and the learners' player plays audio. Returns yt-dlp's info (title, duration)."""
    import yt_dlp
    from yt_dlp.utils import DownloadError, match_filter_func

    def hook(state: dict) -> None:
        total = state.get("total_bytes") or state.get("total_bytes_estimate")
        if state.get("status") == "downloading" and total:
            progress(min(1.0, state.get("downloaded_bytes", 0) / total))

    options = {
        "format": "bestaudio[ext=m4a]/bestaudio/best", "outtmpl": str(folder / "source.%(ext)s"), "noplaylist": True,
        "quiet": True, "noprogress": True, "no_warnings": True, "socket_timeout": 30, "retries": 3, "max_filesize": MAX_UPLOAD_BYTES,
        "match_filter": match_filter_func(f"duration <=? {MAX_URL_SECONDS} & !is_live"), "progress_hooks": [hook],
    }
    try:
        with yt_dlp.YoutubeDL(options) as ydl:
            return ydl.extract_info(url, download=True) or {}
    except DownloadError as exc:
        text = str(exc).lower()
        if "private" in text or "sign in" in text or "login" in text:
            raise AiTaskError(422, "Video này riêng tư hoặc cần đăng nhập, hệ thống không tải được.")
        if "does not pass filter" in text or "longer than" in text or "live" in text:
            raise AiTaskError(422, f"Chỉ nhận video không phải phát trực tiếp và dài tối đa {MAX_URL_SECONDS // 60} phút.")
        if "larger than max-filesize" in text or "file is larger" in text:
            raise AiTaskError(422, "Tệp lớn hơn 200 MB.")
        raise AiTaskError(422, "Không tải được từ đường dẫn này. Hãy kiểm tra lại link hoặc tải tệp về rồi tải lên.")


async def _import_url(project_id: str, url: str, language: str, title: str) -> None:
    folder = STUDIO_DIR / project_id
    try:
        folder.mkdir(parents=True, exist_ok=True)
        loop = asyncio.get_running_loop()
        last = [0]

        def progress(fraction: float) -> None:  # called from the download thread
            value = int(fraction * 30)
            if value > last[0]:
                last[0] = value
                loop.call_soon_threadsafe(lambda: _update(project_id, progress=value))

        info = await asyncio.to_thread(_download_audio, url, folder, progress)
        files = [f for f in folder.glob("source.*") if f.suffix.lower() in AUDIO_EXT | VIDEO_EXT]
        if not files:
            raise AiTaskError(422, "Không lấy được âm thanh từ đường dẫn này.")
        target = files[0]
        ext = target.suffix.lower()
        _update(project_id, media_path=f"studio/{project_id}/{target.name}", media_type="video" if ext in VIDEO_EXT else "audio", progress=30)
        if not title and info.get("title"):
            _update(project_id, title=str(info["title"])[:255])
        # A YouTube link keeps its video for the learners; only the audio is downloaded here (to transcribe and as fallback).
        source_video = canonical_youtube_url(url)
        extra: Dict[str, Any] = {"source_video_url": source_video} if source_video else {}
        if source_video:
            cover = await asyncio.to_thread(_fetch_youtube_cover, {**info, "id": youtube_id(url) or info.get("id")})
            if cover:
                extra["cover_path"] = _save_cover(project_id, cover, ".jpg")
        await _process_media(project_id, target, ext, language, extra or None)
    except AiTaskError as exc:
        _update(project_id, status="failed", error=exc.message[:480])
        shutil.rmtree(folder, ignore_errors=True)
    except Exception as exc:
        _update(project_id, status="failed", error=f"Lỗi tải: {type(exc).__name__}"[:480])
        shutil.rmtree(folder, ignore_errors=True)


class ImportUrlRequest(BaseModel):
    url: str = Field(min_length=8, max_length=2000)
    title: str = Field(default="", max_length=200)
    language: str = Field(default="en", pattern="^(en|vi)$")


@router.post("/projects/from-url")
async def import_from_url(req: ImportUrlRequest, user=Depends(require_admin)):
    """Create a listening project from a link: the audio is downloaded in the background, then handled like an upload."""
    if not ai_router.enabled:
        raise HTTPException(status_code=503, detail="Chưa cấu hình máy chủ AI.")
    url = await asyncio.to_thread(_check_public_url, req.url)
    project_id = _create(user["id"], "listening", req.title or "Đang lấy từ đường dẫn…")
    _spawn(_import_url(project_id, url, req.language, req.title))
    return _present(_row(project_id), with_data=False)


class GenerateRequest(BaseModel):
    title: str = Field(default="", max_length=200)
    topic: str = Field(min_length=3, max_length=300)
    count: int = Field(default=4, ge=1, le=12)
    level: int = Field(default=3, ge=1, le=5)
    focus: str = Field(default="", max_length=120)


@router.post("/projects/questions")
async def generate_questions(req: GenerateRequest, user=Depends(require_admin)):
    if not ai_router.enabled:
        raise HTTPException(status_code=503, detail="Chưa cấu hình máy chủ AI.")
    project_id = _create(user["id"], "questions", req.title or f"Part 5: {req.topic}"[:200])
    _spawn(_generate_questions(project_id, req.topic, req.count, req.level, req.focus))
    return _present(_row(project_id), with_data=False)


class SaveRequest(BaseModel):
    title: Optional[str] = Field(default=None, max_length=255)
    data: Dict[str, Any]


@router.put("/projects/{project_id}")
def save_project(project_id: str, req: SaveRequest, user=Depends(require_admin)):
    row = _row(project_id)
    if row["status"] == "processing":
        raise HTTPException(status_code=409, detail="Dự án đang được AI xử lý, hãy chờ xong.")
    old = json.loads(row["data"]) if row["data"] else {}
    if row["kind"] == "listening":
        segments = clean_segments(req.data.get("segments"))
        # Timings come only from the stored draft and only for sentences whose text and bounds are untouched:
        # an edited sentence loses them so stale karaoke is never published (the backfill can recreate them).
        known = {(o["start"], o["end"], o["text"]): o.get("timings") for o in clean_segments(old.get("segments") or [])}
        for seg in segments:
            seg.pop("timings", None)
            kept = known.get((seg["start"], seg["end"], seg["text"]))
            if kept:
                seg["timings"] = kept
        data = {**old, "segments": segments,
                "settings": {**(old.get("settings") or {}), **{k: v for k, v in (req.data.get("settings") or {}).items()
                                                                if k in ("part", "difficulty", "category_id")}}}
    else:
        data = {**old, "questions": clean_questions(req.data.get("questions"))}
    fields: Dict[str, Any] = {"data": data}
    if req.title and req.title.strip():
        fields["title"] = req.title.strip()
    _update(project_id, **fields)
    return _present(_row(project_id))


@router.delete("/projects/{project_id}")
def delete_project(project_id: str, user=Depends(require_admin)):
    row = _row(project_id)
    if row["status"] == "published" and row["kind"] == "listening":
        raise HTTPException(status_code=409, detail="Bộ luyện nghe đã xuất bản dùng file âm thanh này. Hãy xóa bộ đề trước.")
    db.execute("DELETE FROM studio_projects WHERE id = ?", (project_id,), invalidate_cache=False)
    shutil.rmtree(STUDIO_DIR / project_id, ignore_errors=True)
    return {"success": True}


class EnrichRequest(BaseModel):
    segment_ids: List[str] = Field(default_factory=list, max_length=12)


@router.post("/projects/{project_id}/enrich")
async def enrich(project_id: str, req: EnrichRequest, user=Depends(require_admin)):
    """Translate and pick fill-in words again for the given segments (or every segment still missing a translation)."""
    row = _row(project_id)
    if row["kind"] != "listening" or row["status"] == "processing":
        raise HTTPException(status_code=409, detail="Không thể dịch lại lúc này.")
    data = json.loads(row["data"] or "{}")
    segments = data.get("segments", [])
    ids = req.segment_ids or [s["id"] for s in segments if not s.get("translation")][:12]
    failed = await _enrich(segments, ids)
    data["segments"] = segments
    _update(project_id, data=data, error=None if not failed else "Một số câu chưa dịch được.")
    return {"failedBatches": failed, "data": data}


# ----------------------------------------------------------------------------- Word
@router.get("/projects/{project_id}/export.docx")
def export_docx(project_id: str, user=Depends(require_admin)):
    row = _row(project_id)
    data = json.loads(row["data"] or "{}")
    if row["kind"] == "listening":
        body = export_listening(row["title"], data.get("segments", []))
    else:
        body = export_questions(row["title"], data.get("questions", []))
    safe = re.sub(r"[^A-Za-z0-9_-]+", "_", row["title"]).strip("_")[:60] or "studio"
    return Response(content=body, media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
                    headers={"Content-Disposition": f'attachment; filename="{safe}.docx"'})


@router.post("/docx/parse")
async def parse_docx(request: Request, kind: str = Query(pattern="^(listening|questions)$"), user=Depends(require_admin)):
    """Body: a .docx file. Returns what was understood; nothing is saved until the editor saves it."""
    body = await request.body()
    try:
        if kind == "listening":
            return {"segments": parse_listening(body)}
        return {"questions": parse_questions(body)}
    except DocxError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


# ----------------------------------------------------------------------------- publish
class PublishListening(BaseModel):
    category_id: str = Field(min_length=1, max_length=100)
    title: str = Field(min_length=1, max_length=255)
    part: str = Field(default="Part 3", max_length=50)
    difficulty: str = Field(default="medium", pattern="^(easy|medium|hard)$")


class PublishQuestions(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    visible: bool = True


@router.post("/projects/{project_id}/publish")
async def publish(project_id: str, request: Request, user=Depends(require_admin)):
    row = _row(project_id)
    if row["status"] != "ready":
        raise HTTPException(status_code=409, detail="Chỉ xuất bản được dự án đã xử lý xong và chưa xuất bản.")
    body = await request.json()
    data = json.loads(row["data"] or "{}")
    if row["kind"] == "listening":
        ref = _publish_listening(row, data, PublishListening(**body))
    else:
        ref = _publish_questions(row, data, PublishQuestions(**body))
    _update(project_id, status="published", published_ref=ref)
    return {"success": True, "publishedRef": ref}


def _publish_listening(row: dict, data: dict, req: PublishListening) -> str:
    segments = clean_segments(data.get("segments"))
    if not segments:
        raise HTTPException(status_code=422, detail="Chưa có câu nào để xuất bản.")
    for n, s in enumerate(segments, 1):
        if not s["text"] or not s["translation"] or not s["words"]:
            raise HTTPException(status_code=422, detail=f"Câu {n} còn thiếu nội dung, bản dịch hoặc từ cần điền.")
    if not db.fetch_one("SELECT id FROM listening_categories WHERE id = ?", (req.category_id,), use_cache=False):
        raise HTTPException(status_code=422, detail="Danh mục không tồn tại.")
    set_id = f"studio-{row['id'][:8]}"
    media = f"/media/{row['media_path']}"
    # YouTube link: the player takes the id and seeks with start/end; the downloaded audio stays as the fallback.
    # Uploaded video file: the player plays the file itself (`video_source_type='file'`, sentences point at the same file).
    # Audio uploads stay audio-only. The cover (a frame of the video / YouTube's picture / one the admin uploaded) is
    # the thumbnail in the library.
    youtube_url = canonical_youtube_url(data.get("source_video_url"))
    file_video = row.get("media_type") == "video" and not youtube_url
    video_url = youtube_url or (media if file_video else None)
    source_type = "youtube" if youtube_url else ("file" if file_video else "audio_only")
    cover = f"/media/{data['cover_path']}" if data.get("cover_path") else None
    with db.transaction() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                INSERT INTO listening_sets (id, category_id, title, description, part, difficulty, is_pro, has_video,
                                            video_source_type, cover_image, sentence_count, order_index)
                VALUES (%s, %s, %s, %s, %s, %s, 0, %s, %s, %s, %s, 9999)
                """,
                (set_id, req.category_id, req.title, "Tạo bằng AI Content Studio", req.part, req.difficulty,
                 1 if video_url else 0, source_type, cover, len(segments)),
            )
            for n, s in enumerate(segments, 1):
                cursor.execute(
                    """
                    INSERT INTO listening_sentences (id, set_id, order_index, audio_url, video_url, start_time, end_time,
                                                     text, words_to_fill, translation_vi, words)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    """,
                    (f"{set_id}-{n}", set_id, n, media, video_url, s["start"], s["end"], s["text"],
                     json.dumps(s["words"], ensure_ascii=False), s["translation"],
                     json.dumps(s["timings"], ensure_ascii=False) if s.get("timings") else None),
                )
    return set_id


def _publish_questions(row: dict, data: dict, req: PublishQuestions) -> str:
    questions = clean_questions(data.get("questions"))
    if not questions:
        raise HTTPException(status_code=422, detail="Chưa có câu hỏi nào để xuất bản.")
    for n, q in enumerate(questions, 1):
        if "___" not in q["question"] or not q["answer"] or not all(q["options"].values()):
            raise HTTPException(status_code=422, detail=f"Câu {n} chưa hợp lệ (cần chỗ trống ___, 4 đáp án và đáp án đúng).")
    level = max(1, min(5, int(data.get("level") or 3)))
    test_id = f"ai-{row['id'][:8]}"
    with db.transaction() as conn:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                INSERT INTO tests (id, name, source, year, difficulty_level, total_questions, is_free, is_hidden)
                VALUES (%s, %s, 'AI Studio', YEAR(CURDATE()), %s, %s, 1, %s)
                """,
                (test_id, req.name, level, len(questions), 0 if req.visible else 1),
            )
            for n, q in enumerate(questions, 1):
                cursor.execute(
                    """
                    INSERT INTO questions (id, test_id, part, section, question_number, question_text, option_a, option_b,
                                           option_c, option_d, correct_answer, explanation_vi, difficulty_level, order_index)
                    VALUES (%s, %s, 5, 'reading', %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    """,
                    (f"{test_id}-q{n}", test_id, 100 + n, q["question"], q["options"]["A"], q["options"]["B"], q["options"]["C"],
                     q["options"]["D"], q["answer"], q["explanation"], level, n),
                )
    return test_id
