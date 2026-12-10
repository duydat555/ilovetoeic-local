import { jest, it, expect, beforeEach } from "@jest/globals";
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react-native";
import { AiExplain } from "../src/components/ai-explain";

type Init = RequestInit | undefined;
const mockApi = jest.fn<(path: string, init?: Init) => Promise<unknown>>();
let mockAiAllowed = true;
jest.mock("../src/core/api", () => ({
  ...(jest.requireActual("../src/core/api") as object),
  api: (path: string, init?: Init) => mockApi(path, init),
}));
jest.mock("../src/core/features", () => ({
  useFeatureFlags: () => ({ allowed: () => mockAiAllowed }),
}));

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));

beforeEach(() => {
  mockAiAllowed = true;
  mockApi.mockReset();
});

it("is hidden when the AI feature is off", async () => {
  mockAiAllowed = false;
  await render(<AiExplain questionId="q1" selected="A" />);
  expect(screen.queryByText("Nhờ AI giải thích")).toBeNull();
});

it("shows the explanation with the disclaimer", async () => {
  mockApi.mockResolvedValue({
    explanation: "Vì cần động từ.",
    why_wrong: ["A: sai dạng từ"],
    tip: "Xem chủ ngữ",
  });
  await render(<AiExplain questionId="q1" selected="B" />);
  await fireEvent.press(screen.getByText("Nhờ AI giải thích"));
  expect(await screen.findByText("Vì cần động từ.")).toBeTruthy();
  expect(screen.getByText(/A: sai dạng từ/)).toBeTruthy();
  expect(screen.getByText("Mẹo: Xem chủ ngữ")).toBeTruthy();
  expect(screen.getByText(/có thể sai/)).toBeTruthy();
  const [path, init] = mockApi.mock.calls[0];
  expect(path).toBe("/ai/explain");
  expect(JSON.parse(String(init?.body))).toEqual({
    question_id: "q1",
    selected: "B",
  });
});

it("sends an empty selection for a skipped question and retries after an error", async () => {
  mockApi.mockRejectedValueOnce(new Error("AI đang bận"));
  mockApi.mockResolvedValueOnce({ explanation: "Đã xong." });
  await render(<AiExplain questionId="q2" />);
  await fireEvent.press(screen.getByText("Nhờ AI giải thích"));
  expect(await screen.findByText("AI đang bận")).toBeTruthy();
  await fireEvent.press(screen.getByText("Thử lại"));
  expect(await screen.findByText("Đã xong.")).toBeTruthy();
  expect(JSON.parse(String(mockApi.mock.calls[0][1]?.body)).selected).toBe("");
});
