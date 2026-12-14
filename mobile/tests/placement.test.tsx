import React from "react";
import { expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Placement from "../src/app/placement";

type Init = { body?: string } | undefined;
const mockApi = jest.fn<(path: string, init?: Init) => Promise<unknown>>();
jest.mock("../src/core/api", () => ({
  api: (path: string, init?: Init) => mockApi(path, init),
  errorMessage: (e: Error) => e.message,
}));
jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: { id: "u1" }, ready: true }),
}));
jest.mock("../src/core/features", () => ({
  featureForPath: () => "mock_test",
  useFeatureFlags: () => ({
    allowed: () => true,
    loading: false,
    error: null,
    refetch: jest.fn(),
  }),
}));
jest.mock("../src/components/html-content", () => ({
  HtmlContent: ({ html }: { html?: string | null }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { Text } = require("react-native");
    return html ? <Text>{html}</Text> : null;
  },
}));
jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn() },
  usePathname: () => "/placement",
}));
const step = (index: number, last: unknown) => ({
  done: false,
  index,
  total: 8,
  last,
  question: {
    id: `p${index}`,
    text: `Question ${index}`,
    options: { A: "one", B: "two", C: "three", D: "four" },
  },
});

it("shows server feedback for the last answer and can start over", async () => {
  mockApi
    .mockResolvedValueOnce(step(1, null))
    .mockResolvedValueOnce(step(2, { correct: false, correct_answer: "C" }))
    .mockResolvedValueOnce({
      done: true,
      index: 8,
      total: 8,
      correct: 5,
      recommended_level: 4,
      last: { correct: true, correct_answer: "A" },
    })
    .mockResolvedValueOnce(step(1, null));
  await render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <Placement />
    </QueryClientProvider>,
  );
  await fireEvent.press(await screen.findByLabelText("A. one"));
  expect(
    screen.getByLabelText("A. one").props.accessibilityState,
  ).toMatchObject({
    selected: true,
  });
  expect(
    screen.getByLabelText("B. two").props.accessibilityState,
  ).toMatchObject({
    selected: false,
  });
  await fireEvent.press(screen.getByText("Câu tiếp theo"));
  expect(await screen.findByText("Chưa đúng, đáp án là C")).toBeTruthy();
  expect(JSON.parse(String(mockApi.mock.calls[1][1]?.body))).toEqual({
    part: 5,
    history: [{ question_id: "p1", selected: "A" }],
  });
  await fireEvent.press(screen.getByLabelText("C. three"));
  await fireEvent.press(screen.getByText("Câu tiếp theo"));
  expect(await screen.findByText("Điểm bắt đầu: Level 4")).toBeTruthy();
  expect(screen.getByText("Chính xác!")).toBeTruthy();
  await fireEvent.press(screen.getByText("Làm lại"));
  expect(await screen.findByText("Question 1")).toBeTruthy();
  expect(JSON.parse(String(mockApi.mock.calls[3][1]?.body)).history).toEqual(
    [],
  );
});
