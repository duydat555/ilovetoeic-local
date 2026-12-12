import json
import sys
import unittest
from pathlib import Path

import httpx

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.backends.base import BackendUnavailable  # noqa: E402
from app.backends.ollama_llm import OllamaLLM  # noqa: E402


def make(handler, **kw):
    client = httpx.AsyncClient(base_url="http://ollama.test", transport=httpx.MockTransport(handler))
    return OllamaLLM(model="m", client=client, **kw)


class OllamaLLMTests(unittest.IsolatedAsyncioTestCase):
    async def test_complete_timeout_becomes_backend_unavailable_and_is_not_sent_to_ollama(self):
        seen = {}

        def ok(request):
            seen["body"] = json.loads(request.content)
            return httpx.Response(200, json={"message": {"content": "{}"}})
        self.assertEqual(await make(ok).complete([{"role": "user", "content": "x"}], timeout=300, num_predict=500), "{}")
        self.assertNotIn("timeout", seen["body"]["options"])
        self.assertEqual(seen["body"]["options"]["num_predict"], 500)

        def slow(request):
            raise httpx.ReadTimeout("slow", request=request)
        with self.assertRaises(BackendUnavailable):
            await make(slow).complete([{"role": "user", "content": "x"}])

    async def test_stream_yields_deltas_and_sends_voice_friendly_options(self):
        seen = {}

        def handler(request):
            seen["body"] = json.loads(request.content)
            lines = [{"message": {"content": "Hel"}}, {"message": {"content": "lo"}}, {"message": {"content": ""}, "done": True}]
            return httpx.Response(200, content="\n".join(json.dumps(x) for x in lines))

        llm = make(handler, keep_alive=-1, num_ctx=2048, temperature=0.4)
        out = [d async for d in llm.stream([{"role": "user", "content": "hi"}])]
        self.assertEqual(out, ["Hel", "lo"])
        body = seen["body"]
        self.assertIs(body["think"], False, "thinking must be off for voice, it adds seconds of silence")
        self.assertEqual((body["keep_alive"], body["options"]["num_ctx"], body["options"]["temperature"]), (-1, 2048, 0.4))
        self.assertIs(body["stream"], True)

    async def test_complete_passes_json_schema_as_format(self):
        seen = {}

        def handler(request):
            seen["body"] = json.loads(request.content)
            return httpx.Response(200, json={"message": {"content": '{"ok": true}'}})

        schema = {"type": "object", "properties": {"ok": {"type": "boolean"}}}
        text = await make(handler).complete([{"role": "user", "content": "x"}], json_schema=schema)
        self.assertEqual(json.loads(text), {"ok": True})
        self.assertEqual(seen["body"]["format"], schema)
        self.assertIs(seen["body"]["stream"], True)   # structured calls are read as a stream so a runaway can be cut

    async def test_structured_call_uses_minimum_temperature_and_sampling(self):
        seen = {}

        def handler(request):
            seen["body"] = json.loads(request.content)
            return httpx.Response(200, json={"message": {"content": "{}"}, "done": True})
        llm = make(handler, structured_min_temperature=0.7, sampling={"top_p": 0.95, "top_k": 64})
        await llm.complete([{"role": "user", "content": "x"}], json_schema={"type": "object"}, temperature=0.2)
        self.assertEqual((seen["body"]["options"]["temperature"], seen["body"]["options"]["top_p"], seen["body"]["options"]["top_k"]), (0.7, 0.95, 64))
        await llm.complete([{"role": "user", "content": "x"}], json_schema={"type": "object"}, temperature=0.9)
        self.assertEqual(seen["body"]["options"]["temperature"], 0.9)

    async def test_structured_stream_is_cut_when_the_model_repeats_itself(self):
        loop = "usage/contextual usage/noun form/"
        lines = [{"message": {"content": '{"questions": [{"explanation_vi": "'}}] + [{"message": {"content": loop}}] * 40
        lines.append({"message": {"content": "never read"}, "done": True})

        def handler(request):
            return httpx.Response(200, content="\n".join(json.dumps(x) for x in lines).encode())
        text = await make(handler).complete([{"role": "user", "content": "x"}], json_schema={"type": "object"})
        self.assertNotIn("never read", text)
        self.assertLess(len(text), 600)

    def test_is_looping_ignores_normal_text(self):
        from app.backends.ollama_llm import is_looping
        self.assertFalse(is_looping("a normal sentence about invoices. " * 5 + "and then something different happens here, ok."))
        table = ("| Từ | Cách dùng | Ví dụ | Ghi chú |\n| :--- | :--- | :--- | :--- |\n| since | mốc thời gian | since 2010 | hiện tại hoàn thành |\n"
                 "| for | khoảng thời gian | for 5 years | hiện tại hoàn thành |\n| ago | quá khứ đơn | two years ago | không dùng với perfect |\n"
                 "| during | trong suốt | during the meeting | đi với danh từ |\n")
        self.assertFalse(is_looping(table))
        self.assertTrue(is_looping("Phần này kiểm tra " + "usage/contextual usage/noun form/" * 12))

    async def test_structured_stream_is_cut_when_the_model_loops_on_whitespace(self):
        lines = [{"message": {"content": '{"cards": [{"i": 0}'}}] + [{"message": {"content": "\n  "}}] * 200
        lines.append({"message": {"content": "never read"}, "done": True})

        def handler(request):
            return httpx.Response(200, content="\n".join(json.dumps(x) for x in lines).encode())
        text = await make(handler).complete([{"role": "user", "content": "x"}], json_schema={"type": "object"})
        self.assertTrue(text.startswith('{"cards": [{"i": 0}'))
        self.assertNotIn("never read", text)
        self.assertEqual(text, text.rstrip())

    async def test_warmup_runs_a_real_one_token_generation_with_normal_options(self):
        seen = {}

        def handler(request):
            seen["body"] = json.loads(request.content)
            return httpx.Response(200, json={"message": {"content": "H"}})

        await make(handler, num_ctx=3000).warmup()
        body = seen["body"]
        self.assertTrue(body["messages"], "an empty chat only loads weights; it must generate once")
        self.assertEqual(body["options"]["num_predict"], 1)
        self.assertEqual(body["options"]["num_ctx"], 3000, "different num_ctx would make Ollama reload the model")

    async def test_unreachable_server_becomes_a_friendly_backend_error(self):
        def handler(request):
            raise httpx.ConnectError("refused")

        llm = make(handler)
        with self.assertRaises(BackendUnavailable):
            _ = [d async for d in llm.stream([{"role": "user", "content": "hi"}])]
        with self.assertRaises(BackendUnavailable):
            await llm.complete([{"role": "user", "content": "hi"}])
        await llm.warmup()  # must never raise


if __name__ == "__main__":
    unittest.main()
