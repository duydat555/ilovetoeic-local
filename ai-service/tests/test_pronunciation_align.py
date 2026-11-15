import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.pronunciation.align import normalize, same_sound, score_words  # noqa: E402

CAT = ("cat", ["k", "æ", "t"])
THINK = ("think", ["θ", "ɪ", "ŋ", "k"])


class AlignTests(unittest.TestCase):
    def test_normalize_drops_stress_and_length(self):
        self.assertEqual(normalize("ˈiː"), "i")

    def test_accent_variants_are_equal(self):
        self.assertTrue(same_sound("t", "ɾ"))
        self.assertTrue(same_sound("ɚ", "ə"))
        self.assertFalse(same_sound("θ", "s"))

    def test_perfect_speech_scores_100(self):
        score, words = score_words([CAT, THINK], ["k", "æ", "t", "θ", "ɪ", "ŋ", "k"])
        self.assertEqual(score, 100)
        self.assertTrue(all(w.score == 100 for w in words))

    def test_substitution_is_blamed_on_the_right_word_with_a_tip(self):
        score, words = score_words([CAT, THINK], ["k", "æ", "t", "s", "ɪ", "ŋ", "k"])   # th -> s
        self.assertEqual(words[0].score, 100)
        self.assertEqual(words[1].score, 75)
        bad = [p for p in words[1].phonemes if not p.ok][0]
        self.assertEqual((bad.expected, bad.heard), ("θ", "s"))
        self.assertIn("/θ/", words[1].tip)
        self.assertEqual(score, round(100 * 6 / 7))

    def test_dropped_final_consonant_is_reported_missing(self):
        _, words = score_words([THINK], ["θ", "ɪ", "ŋ"])
        missing = [p for p in words[0].phonemes if not p.ok]
        self.assertEqual([(p.expected, p.heard) for p in missing], [("k", None)])

    def test_extra_sounds_do_not_crash_or_blame_a_word(self):
        score, words = score_words([CAT], ["h", "k", "æ", "t", "ə"])
        self.assertEqual(words[0].score, 100)

    def test_silence_and_empty_inputs(self):
        score, words = score_words([CAT], [])
        self.assertEqual((score, words[0].score), (0, 0))
        self.assertEqual(score_words([], ["k"])[0], 0)

    def test_weak_forms_and_syllabic_consonants_are_fine(self):
        for a, b in (("ə", "ɪ"), ("ɔɹ", "ɜ"), ("l", "əl"), ("ɔɪ", "oɪ")):
            self.assertTrue(same_sound(a, b), (a, b))
        self.assertFalse(same_sound("ɪ", "i" if False else "æ"))

    def test_american_flap_is_not_an_error(self):
        _, words = score_words([("water", ["w", "ɔ", "t", "ɚ"])], ["w", "ɑ", "ɾ", "ə"])
        self.assertEqual(words[0].score, 100)


if __name__ == "__main__":
    unittest.main()
