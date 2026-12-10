import { expect, it, jest } from "@jest/globals";
import type { SavedWord } from "../src/services/vocabulary";

const mockApi = jest.fn<(path: string, init?: RequestInit) => Promise<unknown>>();
jest.mock("../src/core/api", () => ({
  api: (path: string, init?: RequestInit) => mockApi(path, init),
}));
const { getTopics, topicWords, saveTopic } =
  require("../src/services/vocabulary-topics") as typeof import("../src/services/vocabulary-topics");

const word = (id: string, text: string, topicId = "ai"): SavedWord => ({
  id,
  word: text,
  meaningVi: text,
  remembered: false,
  phonetic: "",
  partOfSpeech: "",
  topicId,
  topicName: "",
  exampleEn: "",
  exampleVi: "",
});

it("includes words moved into a topic through topic overrides", async () => {
  mockApi.mockImplementation(async (path) =>
    path === "/vocabulary/topics"
      ? {
          data: [
            {
              id: "custom-office",
              name: "Công sở",
              icon: "briefcase",
              description: "",
              wordIds: ["w1"],
            },
          ],
        }
      : {
          data: [
            {
              word_key: "Invoice ",
              topic_id: "custom-office",
              topic_name: "Công sở",
            },
            { word_key: "agenda", topic_id: "other", topic_name: "Khác" },
          ],
        },
  );
  const [topic] = await getTopics();
  expect(mockApi).toHaveBeenCalledWith("/vocabulary/topic-overrides", undefined);
  const words = [
    word("w1", "budget"),
    word("w2", "invoice"),
    word("w3", "agenda"),
    word("w4", "memo", "custom-office"),
  ];
  expect(topicWords(topic, words).map((w) => w.id)).toEqual([
    "w1",
    "w2",
    "w4",
  ]);
  // Override keys are read-only: they are not sent back with the topic.
  mockApi.mockResolvedValueOnce({ success: true });
  await saveTopic(topic);
  const body = JSON.parse(String(mockApi.mock.calls.at(-1)?.[1]?.body));
  expect(body).toEqual({
    id: "custom-office",
    name: "Công sở",
    icon: "briefcase",
    description: "",
    wordIds: ["w1"],
  });
});

it("still lists topics when overrides cannot be loaded", async () => {
  mockApi.mockImplementation(async (path) => {
    if (path === "/vocabulary/topics")
      return {
        data: [{ id: "t", name: "T", icon: "", description: "", wordIds: [] }],
      };
    throw new Error("offline");
  });
  const topics = await getTopics();
  expect(topics).toHaveLength(1);
  expect(topics[0].overrideWordKeys).toEqual([]);
});
