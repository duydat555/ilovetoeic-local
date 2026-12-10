import { jest, it, expect } from "@jest/globals";
import { saveGrammarAnswer } from "../src/services/grammar";
const mockApi = jest.fn<(...args: unknown[]) => Promise<unknown>>();
jest.mock("../src/core/api", () => ({
  API_URL: "http://127.0.0.1:8000/api/v1",
  api: (...args: unknown[]) => mockApi(...args),
}));
it("sends the grammar membership ID, preserving attempt identity on retry", async () => {
  mockApi
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce({ saved: 1 });
  const q = {
    membership_id: "membership-17",
    question_id: "shared-question-8",
  };
  await expect(saveGrammarAnswer("stable-attempt", q, "B")).rejects.toThrow(
    "offline",
  );
  await saveGrammarAnswer("stable-attempt", q, "B");
  for (const call of mockApi.mock.calls) {
    expect(call[0]).toBe("/user-question-activity/batch");
    const body = JSON.parse((call[1] as RequestInit).body as string);
    expect(body.attemptId).toBe("stable-attempt");
    expect(body.sourceType).toBe("grammar");
    expect(body.answers).toEqual([
      { questionId: "membership-17", selectedAnswer: "B" },
    ]);
  }
});
