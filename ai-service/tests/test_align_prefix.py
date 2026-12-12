import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.pronunciation.align import align_prefix  # noqa: E402

WORDS = ["you", "think", "cat", "now"]
PHONES = [["j", "u"], ["θ", "ɪ", "ŋ", "k"], ["k", "æ", "t"], ["n", "aʊ"]]
FULL = ["j", "u", "θ", "ɪ", "ŋ", "k", "k", "æ", "t", "n", "aʊ"]


def states(words):
    return [w.state for w in words]


class AlignPrefixTests(unittest.TestCase):
    def test_full_sentence_all_ok(self):
        cursor, words = align_prefix(WORDS, PHONES, FULL)
        self.assertEqual(cursor, 4)
        self.assertEqual(states(words), ["ok"] * 4)
        self.assertTrue(all(w.score == 100 for w in words))

    def test_half_sentence_leaves_the_tail_pending(self):
        cursor, words = align_prefix(WORDS, PHONES, FULL[:6])
        self.assertEqual(cursor, 2)
        self.assertEqual(states(words), ["ok", "ok", "current", "pending"])
        self.assertIsNone(words[3].score)

    def test_mispronounced_word_is_bad_with_tip_and_tail_stays_pending(self):
        heard = ["j", "u", "s", "ɪ", "n", "k"]          # th -> s, ng -> n
        cursor, words = align_prefix(WORDS, PHONES, heard)
        self.assertEqual(cursor, 2)
        self.assertEqual(states(words), ["ok", "bad", "current", "pending"])
        self.assertIn("/θ/", words[1].tip)
        self.assertLess(words[1].score, 100)

    def test_bad_word_below_threshold(self):
        _, words = align_prefix(WORDS, PHONES, ["j", "u", "s", "ɪ", "n", "t"])
        self.assertEqual(words[1].state, "bad")

    def test_silence_means_cursor_zero(self):
        for heard in ([], ["ə"][:0]):
            cursor, words = align_prefix(WORDS, PHONES, heard)
            self.assertEqual(cursor, 0)
            self.assertEqual(states(words), ["current", "pending", "pending", "pending"])

    def test_word_in_progress_is_current_not_scored(self):
        cursor, words = align_prefix(WORDS, PHONES, ["j", "u", "θ"])      # 1 of 4 sounds of "think"
        self.assertEqual(cursor, 1)
        self.assertEqual(states(words), ["ok", "current", "pending", "pending"])

    def test_word_mostly_said_is_scored(self):
        cursor, words = align_prefix(WORDS, PHONES, ["j", "u", "θ", "ɪ", "ŋ"])
        self.assertEqual(cursor, 2)
        self.assertEqual(words[1].state, "ok")

    def test_extra_words_at_the_end_do_not_crash(self):
        cursor, words = align_prefix(WORDS, PHONES, FULL + ["h", "ɛ", "l", "oʊ", "w", "ɜ", "l", "d"])
        self.assertEqual(cursor, 4)
        self.assertEqual(states(words), ["ok"] * 4)

    def test_accent_variants_count_as_correct(self):
        heard = ["j", "u", "θ", "ɪ", "ŋ", "k", "k", "æ", "ɾ"]            # flap for t
        _, words = align_prefix(WORDS, PHONES, heard)
        self.assertEqual(words[2].state, "ok")

    def test_empty_expected(self):
        self.assertEqual(align_prefix([], [], ["a"]), (0, []))


if __name__ == "__main__":
    unittest.main()


from app.pronunciation.align import score_words  # noqa: E402


class FunctionWordTests(unittest.TestCase):
    TO = ("to", ["t", "u"])
    THE = ("the", ["ð", "i"])
    CAT = ("cat", ["k", "æ", "t"])

    def test_reduced_to_is_correct_in_final_path(self):
        _, words = score_words([self.TO, self.CAT], ["t", "ə", "k", "æ", "t"])
        self.assertEqual(words[0].score, 100)
        self.assertEqual(words[0].tip, "")

    def test_reduced_the_is_correct(self):
        for vowel in ("ə", "ɪ"):
            _, words = score_words([self.THE, self.CAT], ["ð", vowel, "k", "æ", "t"])
            self.assertEqual(words[0].score, 100)

    def test_content_words_stay_strict(self):
        _, words = score_words([("zoo", ["z", "u"])], ["z", "ə"])
        self.assertEqual(words[0].score, 50)

    def test_wrong_consonant_in_function_word_still_penalised(self):
        _, words = score_words([self.TO, self.CAT], ["d", "ə", "k", "æ", "t"])      # "to" heard as "do"
        self.assertEqual(words[0].score, 50)

    def test_missing_function_word_still_penalised(self):
        _, words = score_words([self.TO, self.CAT], ["k", "æ", "t"])
        self.assertLess(words[0].score, 70)

    def test_partial_path_does_not_mark_reduced_the_bad(self):
        cursor, words = align_prefix(["the", "cat", "now"], [["ð", "i"], ["k", "æ", "t"], ["n", "aʊ"]],
                                     ["ð", "ə", "k", "æ", "t"])
        self.assertEqual([w.state for w in words], ["ok", "ok", "current"])
        cursor, words = align_prefix(["to", "cat"], [["t", "u"], ["k", "æ", "t"]], ["t", "ə", "k", "æ"])
        self.assertEqual(words[0].state, "ok")
