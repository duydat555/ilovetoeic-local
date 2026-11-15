"""Word (.docx) import and export for the Content Studio. Pure functions over bytes, no database."""
from __future__ import annotations

import io
import re
from typing import Any, Dict, List

from docx import Document
from docx.shared import Pt

LISTENING_HEADERS = ["#", "Bắt đầu (s)", "Kết thúc (s)", "English", "Tiếng Việt", "Từ cần điền"]
MAX_DOCX_BYTES = 5 * 1024 * 1024


class DocxError(ValueError):
    pass


def _open(data: bytes) -> Document:
    if len(data) > MAX_DOCX_BYTES:
        raise DocxError("File Word lớn hơn 5 MB.")
    try:
        return Document(io.BytesIO(data))
    except Exception as exc:
        raise DocxError("Không đọc được file Word (cần định dạng .docx).") from exc


def _bytes(doc: Document) -> bytes:
    buffer = io.BytesIO()
    doc.save(buffer)
    return buffer.getvalue()


# ----------------------------------------------------------------------------- listening transcripts
def export_listening(title: str, segments: List[Dict[str, Any]]) -> bytes:
    doc = Document()
    doc.add_heading(title or "Listening transcript", level=1)
    doc.add_paragraph("Sửa nội dung rồi nhập lại vào Content Studio. Giữ nguyên hàng tiêu đề và cột #. "
                      "Cột 'Từ cần điền' ngăn cách bằng dấu phẩy.")
    table = doc.add_table(rows=1, cols=len(LISTENING_HEADERS))
    table.style = "Table Grid"
    for cell, header in zip(table.rows[0].cells, LISTENING_HEADERS):
        cell.text = header
        for run in cell.paragraphs[0].runs:
            run.bold = True
    for n, seg in enumerate(segments, 1):
        cells = table.add_row().cells
        values = [str(n), f"{float(seg.get('start', 0)):.2f}", f"{float(seg.get('end', 0)):.2f}", seg.get("text", ""),
                  seg.get("translation", ""), ", ".join(seg.get("words", []))]
        for cell, value in zip(cells, values):
            cell.text = value
            for paragraph in cell.paragraphs:
                for run in paragraph.runs:
                    run.font.size = Pt(10)
    return _bytes(doc)


def parse_listening(data: bytes) -> List[Dict[str, Any]]:
    doc = _open(data)
    for table in doc.tables:
        header = [c.text.strip().lower() for c in table.rows[0].cells]
        if "english" not in header:
            continue
        col = {name: header.index(name) for name in header}
        find = lambda *names: next((col[n] for n in names if n in col), None)  # noqa: E731
        i_start, i_end = find("bắt đầu (s)", "bắt đầu", "start"), find("kết thúc (s)", "kết thúc", "end")
        i_text, i_vi, i_words = col["english"], find("tiếng việt", "vietnamese"), find("từ cần điền", "words")
        rows = []
        for row in table.rows[1:]:
            cells = [c.text.strip() for c in row.cells]
            text = cells[i_text] if i_text < len(cells) else ""
            if not text:
                continue
            try:
                start = float(cells[i_start].replace(",", ".")) if i_start is not None else None
                end = float(cells[i_end].replace(",", ".")) if i_end is not None else None
            except (ValueError, IndexError):
                raise DocxError(f"Thời gian ở hàng {len(rows) + 1} không phải số.")
            words = [w.strip() for w in re.split(r"[,;]", cells[i_words]) if w.strip()] if i_words is not None and i_words < len(cells) else []
            rows.append({"start": start, "end": end, "text": text,
                         "translation": cells[i_vi] if i_vi is not None and i_vi < len(cells) else "", "words": words})
        if rows:
            return rows
    raise DocxError("Không thấy bảng transcript hợp lệ (cần cột 'English').")


# ----------------------------------------------------------------------------- exam questions
def export_questions(title: str, questions: List[Dict[str, Any]]) -> bytes:
    doc = Document()
    doc.add_heading(title or "TOEIC Part 5 questions", level=1)
    for n, q in enumerate(questions, 1):
        doc.add_paragraph(f"{n}. {q.get('question', '')}")
        for letter in "ABCD":
            doc.add_paragraph(f"{letter}. {q.get('options', {}).get(letter, '')}")
        doc.add_paragraph(f"Answer: {q.get('answer', '')}")
        if q.get("explanation"):
            doc.add_paragraph(f"Explanation: {q['explanation']}")
        doc.add_paragraph("")
    return _bytes(doc)


_Q = re.compile(r"^\s*(\d{1,3})\s*[.)]\s+(.+)$")
_OPT = re.compile(r"^\s*\(?([A-Da-d])[.)]\s+(.+)$")
_ANS = re.compile(r"^\s*(?:answer|đáp án|dap an|key)\s*[:：]\s*\(?([A-Da-d])\)?", re.I)
_EXP = re.compile(r"^\s*(?:explanation|giải thích|giai thich)\s*[:：]\s*(.*)$", re.I)


def parse_questions(data: bytes) -> List[Dict[str, Any]]:
    doc = _open(data)
    lines = [p.text.strip() for p in doc.paragraphs]
    questions: List[Dict[str, Any]] = []
    current: Dict[str, Any] = {}
    in_explanation = False

    def close() -> None:
        if current.get("question") and len(current.get("options", {})) == 4:
            questions.append({"question": current["question"], "options": current["options"], "answer": current.get("answer", ""),
                              "explanation": current.get("explanation", "").strip(), "point": ""})

    for line in lines:
        if not line:
            continue
        if match := _ANS.match(line):
            current["answer"] = match.group(1).upper()
            in_explanation = False
        elif match := _EXP.match(line):
            current["explanation"] = match.group(1)
            in_explanation = True
        elif (match := _OPT.match(line)) and current:
            current.setdefault("options", {})[match.group(1).upper()] = match.group(2).strip()
            in_explanation = False
        elif match := _Q.match(line):
            close()
            current = {"question": match.group(2).strip(), "options": {}}
            in_explanation = False
        elif in_explanation and current:
            current["explanation"] = current.get("explanation", "") + " " + line
    close()
    if not questions:
        raise DocxError("Không tìm thấy câu hỏi nào. Mỗi câu cần dạng: '1. Câu hỏi', 'A. ...' đến 'D. ...', 'Answer: B'.")
    return questions
