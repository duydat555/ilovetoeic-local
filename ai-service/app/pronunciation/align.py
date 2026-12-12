"""Compare the phonemes a learner SHOULD have said with the ones a phoneme recognizer HEARD.

Pure Python (no model): standard edit-distance alignment over the whole sentence, then the result is split back
per word. Accents that are normal for a TOEIC speaker (American flap, cot-caught vowels, r variants, schwa
colours) are treated as correct so the learner is not told off for sounding American or British.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Dict, List, Optional, Sequence, Tuple

IGNORED = set("ˈˌːˑ‿.|ʰ")

# Sounds that count as the same for scoring. Each group is one "equivalence class".
EQUIVALENT_GROUPS = [
    {"ə", "ɐ", "ɚ", "ɜ", "ɝ", "ᵻ", "ᵿ"},      # schwa colours and r-coloured schwa
    {"ɑ", "ɒ", "ɔ", "a"},                      # cot-caught / father-bother variants
    {"ɹ", "r", "ɻ", "ɾ"},                      # r variants
    {"t", "ɾ", "ʔ"}, {"d", "ɾ"},               # American flapping of t/d, glottal stop
    {"oʊ", "əʊ", "o"}, {"eɪ", "e"},
    {"i", "ɪ"} ,                               # unstressed word-final i versus ɪ
    {"g", "ɡ"},
    {"ə", "ɪ"},                                # weak forms: "the" /ðə/ or /ðɪ/, "to", "of"
    {"ɔɪ", "oɪ"}, {"ɛ", "e"},
    {"ɔɹ", "ɜ", "ɚ", "ɝ", "ɔ"},                # r-coloured vowels and the weak form of "for"
    {"l", "əl", "ɫ"}, {"n", "ən"}, {"m", "əm"},  # syllabic consonants (schedule, button, rhythm)
]


# Words that natural speech reduces when unstressed (to /tə/, the /ðə/ /ðɪ/, and /ən/...). Their vowels are not
# penalised for reductions; their consonants and the word being present at all still count.
FUNCTION_WORDS = frozenset("""to the a an of and for at can that than your her him them was were do does has have had be been are is as
but or from some would could should must there we he she you me my our""".split())
VOWEL_LETTERS = set("aeiouæɑɒɔəɐɚɜɝɛɪʊʌᵻᵿ")
REDUCED_VOWELS = {"ə", "ɐ", "ɚ", "ɜ", "ɝ", "ɪ", "ʊ", "i", "u", "ᵻ", "ᵿ"}


def is_vowel(phone: str) -> bool:
    return bool(phone) and phone[0] in VOWEL_LETTERS


def normalize(phone: str) -> str:
    return "".join(ch for ch in phone if ch not in IGNORED).strip()


def same_sound(a: str, b: str) -> bool:
    if a == b:
        return True
    return any(a in group and b in group for group in EQUIVALENT_GROUPS)


# Short Vietnamese coaching lines for the sounds Vietnamese speakers most often miss.
TIPS_VI: Dict[str, str] = {
    "θ": "Âm /θ/ (th): đặt đầu lưỡi giữa hai hàm răng rồi thổi nhẹ, không đọc thành /t/ hay /s/.",
    "ð": "Âm /ð/ (th trong 'the'): đầu lưỡi giữa hai răng, rung dây thanh, không đọc thành /d/ hay /z/.",
    "ʃ": "Âm /ʃ/ (sh): chu môi, lưỡi lùi lại, hơi thoát ra liên tục, không đọc thành /s/.",
    "ʒ": "Âm /ʒ/ (như 's' trong 'vision'): giống /ʃ/ nhưng có rung dây thanh.",
    "tʃ": "Âm /tʃ/ (ch): bật hơi mạnh, chu môi, không đọc thành /t/ hoặc /s/.",
    "dʒ": "Âm /dʒ/ (j): giống /tʃ/ nhưng có rung dây thanh.",
    "ɪ": "Âm /ɪ/ ngắn, môi thả lỏng (ship); khác với /iː/ dài (sheep).",
    "i": "Âm /iː/ dài, môi kéo ngang (sheep); khác với /ɪ/ ngắn.",
    "æ": "Âm /æ/: mở miệng rộng, hàm dưới hạ thấp (cat), không đọc thành /e/.",
    "ʌ": "Âm /ʌ/: miệng mở vừa, lưỡi thả lỏng (cup), không đọc thành /ɑː/.",
    "ʊ": "Âm /ʊ/ ngắn, môi tròn nhẹ (book); khác với /uː/ dài.",
    "u": "Âm /uː/ dài, môi tròn chặt (food); khác với /ʊ/ ngắn.",
    "v": "Âm /v/: răng trên chạm môi dưới và rung dây thanh, không đọc thành /w/ hay /b/.",
    "z": "Âm /z/: giống /s/ nhưng có rung dây thanh.",
    "ŋ": "Âm /ŋ/ cuối từ (sing): cuống lưỡi chạm ngạc mềm, không bật thành /g/.",
    "ɹ": "Âm /r/ tiếng Anh: cuộn nhẹ lưỡi nhưng không chạm vòm miệng, không rung lưỡi.",
    "l": "Âm /l/: đầu lưỡi chạm lợi trên; khi ở cuối từ vẫn phải nghe rõ, không bỏ.",
    "s": "Âm /s/ cuối từ rất quan trọng (số nhiều, ngôi thứ ba): đừng bỏ mất.",
    "t": "Phụ âm /t/ cuối từ: vẫn phải bật nhẹ, đừng bỏ.",
    "d": "Phụ âm /d/ cuối từ (-ed): vẫn phải đọc, đừng bỏ.",
    "k": "Phụ âm /k/ cuối từ: vẫn phải chạm cuống lưỡi, đừng bỏ.",
}


@dataclass
class PhonemeResult:
    expected: str
    heard: Optional[str]          # None = the sound was missing
    ok: bool


@dataclass
class WordResult:
    word: str
    score: int                    # 0-100
    phonemes: List[PhonemeResult] = field(default_factory=list)
    tip: str = ""


def _align(expected: Sequence[str], heard: Sequence[str], free_tail: bool = False, free_head: bool = False) -> List[Tuple[Optional[int], Optional[int]]]:
    """Edit-distance alignment; returns pairs of indices (expected, heard); None marks an insertion or a deletion.

    free_tail: the expected side may end early at no cost (the learner has not got that far yet); the unmatched
    expected tail is simply left out of the returned pairs. Ties prefer matching more of the expected sentence."""
    n, m = len(expected), len(heard)
    cost = [[0.0] * (m + 1) for _ in range(n + 1)]
    for i in range(1, n + 1):
        cost[i][0] = 0.0 if free_head else float(i)
    for j in range(1, m + 1):
        cost[0][j] = float(j)
    for i in range(1, n + 1):
        for j in range(1, m + 1):
            sub = 0.0 if same_sound(expected[i - 1], heard[j - 1]) else 1.0
            cost[i][j] = min(cost[i - 1][j - 1] + sub, cost[i - 1][j] + 1.0, cost[i][j - 1] + 1.0)
    pairs: List[Tuple[Optional[int], Optional[int]]] = []
    i, j = n, m
    if free_tail:
        best = cost[n][m]
        for k in range(n - 1, -1, -1):
            if cost[k][m] < best:
                best, i = cost[k][m], k
    while i > 0 or j > 0:
        if free_head and j == 0:
            break
        if i > 0 and j > 0:
            sub = 0.0 if same_sound(expected[i - 1], heard[j - 1]) else 1.0
            if cost[i][j] == cost[i - 1][j - 1] + sub:
                pairs.append((i - 1, j - 1)); i -= 1; j -= 1
                continue
        if i > 0 and cost[i][j] == cost[i - 1][j] + 1.0:
            pairs.append((i - 1, None)); i -= 1
        else:
            pairs.append((None, j - 1)); j -= 1
    pairs.reverse()
    return pairs


def score_words(expected_words: List[Tuple[str, List[str]]], heard: List[str]) -> Tuple[int, List[WordResult]]:
    """expected_words: [(word, [phonemes])]. heard: phonemes from the recognizer. Returns (overall 0-100, per word)."""
    flat: List[str] = []
    owner: List[int] = []
    for w, (_, phones) in enumerate(expected_words):
        for phone in phones:
            p = normalize(phone)
            if p:
                flat.append(p)
                owner.append(w)
    heard_clean = [h for h in (normalize(x) for x in heard) if h]
    results = [WordResult(word=word, score=0) for word, _ in expected_words]
    if not flat:
        return 0, results

    _attach(results, flat, owner, heard_clean, _align(flat, heard_clean))
    return _grade(results)


def _attach(results: List[WordResult], flat: List[str], owner: List[int], heard_clean: List[str],
            pairs: List[Tuple[Optional[int], Optional[int]]]) -> None:
    """Turn alignment pairs into per-word phoneme results."""
    for exp_i, heard_j in pairs:
        if exp_i is None:
            continue                      # an extra sound the learner added: not blamed on a specific expected phoneme
        heard_phone = heard_clean[heard_j] if heard_j is not None else None
        ok = heard_phone is not None and same_sound(flat[exp_i], heard_phone)
        results[owner[exp_i]].phonemes.append(PhonemeResult(flat[exp_i], heard_phone, ok))
    for result in results:
        if result.word.lower() in FUNCTION_WORDS and any(p.heard is not None for p in result.phonemes):
            for p in result.phonemes:      # reduced vowel (or a swallowed one) in an unstressed function word is fine
                if not p.ok and is_vowel(p.expected) and (p.heard is None or (is_vowel(p.heard) and p.heard in REDUCED_VOWELS)):
                    p.ok = True


def _grade(results: List[WordResult]) -> Tuple[int, List[WordResult]]:
    """Per-word score and Vietnamese tip from the attached phonemes; returns (overall 0-100, results)."""
    right = total = 0
    for result in results:
        good = sum(1 for p in result.phonemes if p.ok)
        result.score = round(100 * good / len(result.phonemes)) if result.phonemes else 0
        right += good
        total += len(result.phonemes)
        wrong = [p for p in result.phonemes if not p.ok]
        for p in wrong:
            if p.expected in TIPS_VI:
                result.tip = TIPS_VI[p.expected]
                break
    return (round(100 * right / total) if total else 0), results


# ---- live (partial) scoring while the learner is still speaking
PARTIAL_WORD_FRACTION = 0.6      # the word being spoken counts once this share of its sounds has been heard
PASS_SCORE = 70


@dataclass
class PrefixWord:
    word: str
    state: str                    # "ok" | "bad" | "current" | "pending"
    score: Optional[int] = None
    tip: str = ""
    phonemes: List[PhonemeResult] = field(default_factory=list)


def align_prefix(expected_words: List[str], expected_phonemes_per_word: List[List[str]],
                 heard_phonemes: List[str], free_head: bool = False) -> Tuple[int, List[PrefixWord]]:
    """Align what has been heard so far with the START of the sentence. Words the learner has not reached are
    `pending` and never penalised. Returns (cursor, words): words < cursor are ok/bad, the word at cursor is
    `current` (being spoken or next), the rest pending. cursor == len(words) when the whole sentence was reached."""
    flat: List[str] = []
    owner: List[int] = []
    for w, phones in enumerate(expected_phonemes_per_word):
        for phone in phones:
            p = normalize(phone)
            if p:
                flat.append(p)
                owner.append(w)
    heard_clean = [h for h in (normalize(x) for x in heard_phonemes) if h]
    count = len(expected_words)
    results = [WordResult(word=word, score=0) for word in expected_words]
    pairs = _align(flat, heard_clean, free_tail=True, free_head=free_head) if flat and heard_clean else []
    _attach(results, flat, owner, heard_clean, pairs)

    totals = [0] * count
    for w in owner:
        totals[w] += 1
    material = [sum(1 for p in r.phonemes if p.heard is not None) for r in results]
    reached = [w for w in range(count) if material[w] > 0]
    last = reached[-1] if reached else -1
    if last < 0:
        cursor = 0
    elif material[last] / max(1, totals[last]) < PARTIAL_WORD_FRACTION:
        cursor = last                          # still in the middle of this word
    else:
        cursor = last + 1
    _grade(results)
    first = min((w for w in range(count) if results[w].phonemes), default=0) if free_head else 0

    words: List[PrefixWord] = []
    for w, r in enumerate(results):
        if w < first and w < cursor:
            words.append(PrefixWord(r.word, "skipped"))
        elif w < cursor:
            words.append(PrefixWord(r.word, "ok" if r.score >= PASS_SCORE else "bad", r.score, r.tip, r.phonemes))
        else:
            words.append(PrefixWord(r.word, "current" if w == cursor else "pending"))
    return cursor, words
