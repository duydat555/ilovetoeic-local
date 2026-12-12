import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.services.word_align import align_words  # noqa: E402


def w(word, start, end):
    return {"word": word, "start": start, "end": end}


class AlignTests(unittest.TestCase):
    def test_words_land_in_their_sentence_window(self):
        windows = [{"id": "a", "start": 0, "end": 2, "text": "Hello there"}, {"id": "b", "start": 2.2, "end": 4, "text": "How are you"}]
        words = [w(" Hello", 0.1, 0.5), w("there", 0.6, 1.2), w("How", 2.3, 2.6), w("are", 2.7, 3.0), w("you", 3.1, 3.9)]
        out = align_words(windows, words)
        self.assertEqual([x["word"] for x in out["a"]], ["Hello", "there"])
        self.assertEqual(out["b"][2], {"word": "you", "start": 3.1, "end": 3.9})

    def test_unordered_input_and_clamping(self):
        out = align_words([{"id": "a", "start": 1, "end": 2}], [w("b", 1.5, 2.3), w("a", 0.95, 1.2)])
        self.assertEqual(out["a"], [{"word": "a", "start": 1.0, "end": 1.2}, {"word": "b", "start": 1.5, "end": 2.0}])

    def test_mismatch_and_empty_are_skipped(self):
        windows = [{"id": "a", "start": 0, "end": 5, "text": "one two three four five six seven eight"}, {"id": "b", "start": 6, "end": 7}]
        out = align_words(windows, [w("one", 0.1, 0.3)])
        self.assertEqual(out, {"a": None, "b": None})

    def test_garbage_words_ignored_and_cap(self):
        out = align_words([{"id": 1, "start": 0, "end": 100}], [{"word": "", "start": 1, "end": 2}, {"start": 1}, w("x", 5, 4)])
        self.assertEqual(out, {"1": None})
        many = [w("x", i * 0.5, i * 0.5 + 0.4) for i in range(121)]
        self.assertIsNone(align_words([{"id": "a", "start": 0, "end": 100}], many)["a"])

    def test_boundary_word_goes_to_nearest_window(self):
        windows = [{"id": "a", "start": 0, "end": 1}, {"id": "b", "start": 1.1, "end": 2}]
        out = align_words(windows, [w("x", 1.02, 1.12)])
        self.assertEqual((out["a"], [i["word"] for i in out["b"]]), (None, ["x"]))


if __name__ == "__main__":
    unittest.main()
