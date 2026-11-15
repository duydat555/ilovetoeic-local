import asyncio
import sys
import unittest
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.backends.audio_utils import chunk_pcm, float32_to_pcm16, pcm16_to_float32, resample  # noqa: E402
from app.backends.factory import _build_tts, _model_path  # noqa: E402
from app.backends.fake import FakeTTS  # noqa: E402
from app.backends.routing_tts import RoutingTTS  # noqa: E402


class AudioUtilsTests(unittest.TestCase):
    def test_pcm_round_trip_keeps_waveform(self):
        wave = np.sin(np.linspace(0, 40, 4000)).astype(np.float32) * 0.5
        back = pcm16_to_float32(float32_to_pcm16(wave))
        self.assertLess(float(np.max(np.abs(back - wave))), 1e-3)

    def test_clipping_never_wraps_around(self):
        pcm = float32_to_pcm16(np.array([2.0, -2.0], dtype=np.float32))
        self.assertEqual(np.frombuffer(pcm, dtype="<i2").tolist(), [32767, -32767])

    def test_resample_changes_length_proportionally_and_keeps_pitch_content(self):
        tone = np.sin(2 * np.pi * 440 * np.arange(22050) / 22050).astype(np.float32)
        out = resample(tone, 22050, 24000)
        self.assertEqual(len(out), 24000)
        spectrum = np.abs(np.fft.rfft(out))
        self.assertAlmostEqual(float(np.argmax(spectrum)) * 24000 / len(out), 440, delta=2)
        self.assertIs(resample(tone, 24000, 24000), tone)

    def test_chunking_covers_all_bytes_and_stays_sample_aligned(self):
        pcm = b"\x01\x00" * 30000
        chunks = chunk_pcm(pcm, seconds=0.2, rate=24000)
        self.assertEqual(b"".join(chunks), pcm)
        self.assertTrue(all(len(c) % 2 == 0 for c in chunks))
        self.assertEqual(chunk_pcm(b""), [b""])


class RoutingTests(unittest.IsolatedAsyncioTestCase):
    async def test_each_language_goes_to_its_engine_and_unknown_falls_back_to_english(self):
        en, vi = FakeTTS(), FakeTTS()
        router = RoutingTTS({"en": en, "vi": vi})
        for text, lang in [("Hello.", "en"), ("Xin chào.", "vi"), ("Bonjour.", "fr")]:
            _ = [c async for c in router.synthesize(text, lang, "", 1.0)]
        self.assertEqual([t[0] for t in vi.synthesized], ["Xin chào."])
        self.assertEqual([t[0] for t in en.synthesized], ["Hello.", "Bonjour."])


class FakeVieNeuEngine:
    """Stands in for vieneu.Vieneu: a generator of 48 kHz float chunks, like infer_stream."""

    def __init__(self, chunks=5, fail_at=None):
        self.chunks, self.fail_at = chunks, fail_at
        self.requests, self.produced, self.closed = [], 0, False

    def infer_stream(self, text, voice=None, **_):
        self.requests.append((text, voice))
        try:
            for i in range(self.chunks):
                if i == self.fail_at:
                    raise RuntimeError("engine blew up")
                self.produced += 1
                yield np.full(9600, 0.1, dtype=np.float32)   # 0.2 s at 48 kHz
        finally:
            self.closed = True


def make_vieneu(engine, voices=("Trúc Ly", "Hải Đăng")):
    from app.backends.vieneu_tts import VieNeuTTS
    backend = VieNeuTTS(model_dir="/unused", codec_dir="/unused", voice="Trúc Ly")
    backend._engine, backend._voices = engine, list(voices)
    return backend


class VieNeuBackendTests(unittest.IsolatedAsyncioTestCase):
    async def test_streams_every_chunk_downsampled_to_24khz_pcm16(self):
        engine = FakeVieNeuEngine(chunks=4)
        chunks = [c async for c in make_vieneu(engine).synthesize("Xin chào.", "vi", "Hải Đăng", 1.0)]
        self.assertEqual(len(chunks), 4)
        self.assertTrue(all(len(c) == 4800 * 2 for c in chunks), "0.2 s at 24 kHz, 2 bytes per sample")
        self.assertEqual(engine.requests, [("Xin chào.", "Hải Đăng")])

    async def test_unknown_or_empty_voice_falls_back_to_the_default(self):
        engine = FakeVieNeuEngine(chunks=1)
        backend = make_vieneu(engine)
        for asked in ("Giọng Không Có", ""):
            _ = [c async for c in backend.synthesize("Chào.", "vi", asked, 1.0)]
        self.assertEqual([voice for _, voice in engine.requests], ["Trúc Ly", "Trúc Ly"])

    async def test_closing_the_stream_early_stops_the_engine_and_frees_the_worker(self):
        engine = FakeVieNeuEngine(chunks=500)
        backend = make_vieneu(engine)
        stream = backend.synthesize("Một câu rất dài.", "vi", "", 1.0)
        await stream.__anext__()
        await stream.aclose()                       # the learner interrupted
        await asyncio.sleep(0.2)
        self.assertLess(engine.produced, 50, "generation must stop soon after the interruption")
        self.assertTrue(engine.closed)
        again = [c async for c in make_vieneu(FakeVieNeuEngine(chunks=2)).synthesize("ok", "vi", "", 1.0)]
        self.assertEqual(len(again), 2)

    async def test_engine_errors_reach_the_caller(self):
        backend = make_vieneu(FakeVieNeuEngine(chunks=5, fail_at=2))
        with self.assertRaises(RuntimeError):
            _ = [c async for c in backend.synthesize("x", "vi", "", 1.0)]

    async def test_missing_model_files_give_a_clear_error_not_a_crash(self):
        from app.backends.base import BackendUnavailable
        from app.backends.vieneu_tts import VieNeuTTS
        with self.assertRaises(BackendUnavailable):
            _ = [c async for c in VieNeuTTS("/nope", "/nope").synthesize("x", "vi", "", 1.0)]


class FactoryTests(unittest.TestCase):
    def test_model_paths_resolve_next_to_ai_service_not_the_working_directory(self):
        path = Path(_model_path("models/x.onnx"))
        self.assertTrue(path.is_absolute())
        self.assertEqual(path.parent.parent.name, "ai-service")
        self.assertEqual(_model_path("/abs/y.onnx"), "/abs/y.onnx")

    def test_vieneu_config_builds_the_vieneu_backend(self):
        from app.backends.vieneu_tts import VieNeuTTS
        engine = _build_tts({"en": {"backend": "fake"}, "vi": {"backend": "vieneu", "model_dir": "models/vieneu",
                                                              "codec_dir": "models/moss-codec", "voice": "Hải Đăng"}})
        vi = engine.engines["vi"]
        self.assertIsInstance(vi, VieNeuTTS)
        self.assertEqual(vi.default_voice, "Hải Đăng")
        self.assertTrue(str(vi.model_dir).endswith("ai-service/models/vieneu"))

    def test_two_languages_build_a_router_one_language_builds_a_single_engine(self):
        self.assertIsInstance(_build_tts({"en": {"backend": "fake"}, "vi": {"backend": "fake"}}), RoutingTTS)
        self.assertIsInstance(_build_tts({"en": {"backend": "fake"}}), FakeTTS)
        self.assertIsInstance(_build_tts({"backend": "fake"}), FakeTTS)


if __name__ == "__main__":
    unittest.main()
