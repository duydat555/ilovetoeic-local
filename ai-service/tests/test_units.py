import array
import math
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.backends.energy_vad import EnergyVAD  # noqa: E402
from app.settings import load_settings  # noqa: E402
from app.voice.chunker import SentenceChunker  # noqa: E402
from app.voice.lang import detect_lang  # noqa: E402
from app.voice.prompts import build_system_prompt  # noqa: E402


def tone(ms: int, amp: float = 0.3, rate: int = 16000) -> bytes:
    n = rate * ms // 1000
    return array.array("h", (int(amp * 32767 * math.sin(2 * math.pi * 220 * i / rate)) for i in range(n))).tobytes()


def silence(ms: int, rate: int = 16000) -> bytes:
    return b"\x00\x00" * (rate * ms // 1000)


class ChunkerTests(unittest.TestCase):
    def run_stream(self, text, step=3):
        c = SentenceChunker()
        out = []
        for i in range(0, len(text), step):
            out += c.feed(text[i:i + step])
        return out + c.flush()

    def test_splits_sentences_regardless_of_token_size(self):
        text = "Hello there. How are you today? I am fine!"
        for step in (1, 2, 5, 100):
            self.assertEqual(self.run_stream(text, step),
                             ["Hello there.", "How are you today?", "I am fine!"], f"step={step}")

    def test_keeps_decimals_and_abbreviations_together(self):
        out = self.run_stream("Mr. Smith paid 3.5 dollars. Then he left.")
        self.assertEqual(out, ["Mr. Smith paid 3.5 dollars.", "Then he left."])

    def test_first_chunk_cut_early_at_clause(self):
        c = SentenceChunker(first_clause_min=20)
        out = c.feed("Well, that is a really good question, and here is more")
        self.assertEqual(out[0], "Well, that is a really good question,")

    def test_strips_markdown_and_handles_vietnamese(self):
        out = self.run_stream("**Xin chào** bạn! Hôm nay bạn thế nào?")
        self.assertEqual(out, ["Xin chào bạn!", "Hôm nay bạn thế nào?"])

    def test_flush_returns_unterminated_tail(self):
        c = SentenceChunker()
        self.assertEqual(c.feed("No ending here"), [])
        self.assertEqual(c.flush(), ["No ending here"])


class CjkTests(unittest.TestCase):
    def test_detects_han_hiragana_katakana_hangul_and_fullwidth_forms(self):
        from app.voice.lang import has_cjk
        for sample in ("好吧", "ありがとう", "カタカナ", "안녕하세요", "OK，好", "Hello！", "字幕由Amara.org社区提供"):
            self.assertTrue(has_cjk(sample), sample)

    def test_leaves_english_and_vietnamese_alone(self):
        from app.voice.lang import has_cjk, strip_cjk
        for sample in ("Hello, how are you?", "Phát âm \"schedule\" như thế nào? Đọc là /ˈskedʒuːl/.",
                       "Ừm… vâng ạ!", "Từ 'invoice' nghĩa là hóa đơn"):
            self.assertFalse(has_cjk(sample), sample)
            self.assertEqual(strip_cjk(sample), sample)

    def test_strip_removes_only_the_cjk_part(self):
        from app.voice.lang import strip_cjk
        self.assertEqual(strip_cjk("Sure 当然 thing"), "Sure  thing")


class LangTests(unittest.TestCase):
    def test_detects(self):
        self.assertEqual(detect_lang("Xin chào, bạn khỏe không?"), "vi")
        self.assertEqual(detect_lang("How are you doing today?"), "en")
        self.assertEqual(detect_lang("Từ 'invoice' nghĩa là hóa đơn."), "vi")
        self.assertEqual(detect_lang("12345"), "en")
        self.assertEqual(detect_lang("toi khong biet ban duoc"), "vi")


class VadTests(unittest.TestCase):
    def test_start_and_end_with_odd_chunk_sizes(self):
        vad = EnergyVAD(min_silence_ms=300, min_speech_ms=100)
        audio = silence(200) + tone(600) + silence(500)
        events = []
        for i in range(0, len(audio), 777):  # deliberately not frame-aligned
            events += vad.process(audio[i:i + 777])
        self.assertEqual(events, ["speech_start", "speech_end"])

    def test_short_blip_is_ignored(self):
        vad = EnergyVAD(min_silence_ms=300, min_speech_ms=160)
        self.assertEqual(vad.process(silence(100) + tone(40) + silence(600)), [])


class QuietMicVadTests(unittest.TestCase):
    """A phone mic without automatic gain delivers speech far under the configured threshold."""

    def hiss(self, ms, amp=0.0015):
        return tone(ms, amp)

    def test_quiet_speech_after_quiet_room_is_heard(self):
        vad = EnergyVAD(min_silence_ms=300, min_speech_ms=100)
        # RMS of a 0.03 amplitude sine is about 0.021 * 0.7 = 0.0149; use 0.02 -> ~0.014 (< 0.015 before)
        audio = self.hiss(1500) + tone(600, 0.02) + self.hiss(500)
        events = []
        for i in range(0, len(audio), 640):
            events += vad.process(audio[i:i + 640])
        self.assertEqual(events, ["speech_start", "speech_end"])

    def test_constant_hiss_is_never_speech(self):
        vad = EnergyVAD(min_silence_ms=300, min_speech_ms=100)
        self.assertEqual(vad.process(self.hiss(4000, 0.004)), [])

    def test_loud_noise_floor_keeps_threshold_from_dropping(self):
        vad = EnergyVAD(min_silence_ms=300, min_speech_ms=100)
        vad.process(tone(3000, 0.012))  # a noisy room (rms ~0.0085)
        self.assertGreaterEqual(vad.current_threshold(), 0.0085)

    def test_adaptive_can_be_switched_off(self):
        vad = EnergyVAD(adaptive=False)
        vad.process(self.hiss(3000))
        self.assertEqual(vad.current_threshold(), 0.015)


class PersonaAndHintTests(unittest.TestCase):
    def test_hot_tempered_persona_scolds_the_sound_but_keeps_hard_limits(self):
        prompt = build_system_prompt("speaking", "hot_tempered", "instant")
        self.assertIn("HARD LIMITS", prompt)
        self.assertIn("no profanity", prompt)
        self.assertIn("never call the learner stupid", prompt)
        self.assertIn("criticise the sound, never the person", prompt)
        self.assertIn("If nothing was unclear, do not scold", prompt)

    def test_persona_prompt_has_no_example_lines_for_the_model_to_parrot(self):
        prompt = build_system_prompt("speaking", "hot_tempered")
        for line in ("Sai bét", "nói lại coi", "Trời đất ơi", "nghe ra tiếng người"):
            self.assertNotIn(line, prompt)

    def test_hint_lists_words_and_carries_the_coaching_instructions(self):
        from app.voice.prompts import pronunciation_hint
        self.assertEqual(pronunciation_hint([], None), "")
        hint = pronunciation_hint([("schedule", 0.31), ("invoice", 0.44)], 0.52)
        for part in ("'schedule' (0.31)", "'invoice' (0.44)", "clarity 0.52", "never read it out", "IPA",
                     "stressed syllable", "repeat", "in Vietnamese"):
            self.assertIn(part, hint)
        self.assertNotIn("scolding", hint, "only the hot-tempered persona is told to scold")
        scolding = pronunciation_hint([("schedule", 0.31)], None, scold=True)
        self.assertIn("scolding line in Vietnamese", scolding)
        self.assertIn("no insults about the person", scolding)


class DotenvTests(unittest.TestCase):
    def test_reads_file_but_environment_wins(self):
        import os
        import tempfile
        from app.settings import load_dotenv
        with tempfile.TemporaryDirectory() as d:
            env = Path(d) / ".env"
            env.write_text('# comment\nDOTENV_A=from-file\nDOTENV_B="quoted value"\n\nbroken line\n', encoding="utf-8")
            os.environ["DOTENV_A"] = "from-env"
            os.environ.pop("DOTENV_B", None)
            try:
                load_dotenv(env)
                self.assertEqual(os.environ["DOTENV_A"], "from-env")
                self.assertEqual(os.environ["DOTENV_B"], "quoted value")
            finally:
                os.environ.pop("DOTENV_A", None)
                os.environ.pop("DOTENV_B", None)


class SettingsPromptTests(unittest.TestCase):
    def test_both_profiles_load(self):
        mac = load_settings("mac")
        lite = load_settings("win-lite")
        self.assertEqual(mac.llm["model"], "gemma4:26b-mlx")
        self.assertIn("3b", lite.llm["model"])
        self.assertEqual(lite.host, "127.0.0.1")

    def test_prompt_contains_voice_rules_and_language_policy(self):
        p = build_system_prompt("assistant", "strict", "instant", user_brief="weak at Part 5")
        self.assertIn("Vietnamese", p)
        self.assertIn("Never use markdown", p)
        self.assertIn("weak at Part 5", p)
        self.assertIn("always speak english", build_system_prompt("speaking").lower())


if __name__ == "__main__":
    unittest.main()
