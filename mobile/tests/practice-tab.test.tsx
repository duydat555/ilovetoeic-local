import React from "react";
import { it, expect, jest, beforeEach } from "@jest/globals";
import { render, screen, fireEvent } from "@testing-library/react-native";
import Practice from "../src/app/(tabs)/practice";

let mockUser: Record<string, unknown> | null = null;
let mockAllowed = (_key: string) => true;
jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: mockUser }),
}));
jest.mock("../src/core/features", () => ({
  useFeatureFlags: () => ({
    allowed: (key: string) => mockAllowed(key),
    loading: false,
    error: null,
    refetch: jest.fn(),
  }),
}));
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), navigate: jest.fn() },
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: { queryKey: unknown[] }) => {
    let data: unknown;
    if (queryKey[0] === "level-stats")
      data = { average_level: 2.5, parts: [{}, {}] };
    if (queryKey[0] === "attempts") data = [];
    return { data, isPending: false, isError: false, refetch: jest.fn() };
  },
}));
const push = () =>
  (jest.requireMock("expo-router") as { router: { push: jest.Mock } }).router
    .push;
beforeEach(() => {
  mockUser = { id: "u1", name: "An" };
  mockAllowed = () => true;
  push().mockClear();
});

it("puts the level finder in the banner and opens it", async () => {
  await render(<Practice />);
  await fireEvent.press(screen.getByText("Tìm Level phù hợp"));
  expect(push()).toHaveBeenCalledWith("/placement");
  // no separate text link below the cards any more
  expect(screen.getAllByText("Tìm Level phù hợp")).toHaveLength(1);
});
it("sends a guest from the banner to login", async () => {
  mockUser = null;
  await render(<Practice />);
  await fireEvent.press(screen.getByText("Tìm Level phù hợp"));
  expect(push()).toHaveBeenCalledWith("/login");
});
it("every practice card opens its own screen", async () => {
  await render(<Practice />);
  expect(screen.getByText(/Trung bình 2,5 · 2 Part đã đạt/)).toBeTruthy();
  await fireEvent.press(screen.getByText("Luyện theo Level"));
  expect(push()).toHaveBeenLastCalledWith("/practice-levels");
  await fireEvent.press(screen.getByText("Ngữ pháp"));
  expect(push()).toHaveBeenLastCalledWith("/grammar");
  await fireEvent.press(screen.getByText("Luyện nghe"));
  expect(push()).toHaveBeenLastCalledWith("/listening");
});
it("hides cards and the finder for features the learner cannot use", async () => {
  mockAllowed = (k) => k === "grammar";
  await render(<Practice />);
  expect(screen.queryByText("Luyện theo Level")).toBeNull();
  expect(screen.queryByText("Luyện nghe")).toBeNull();
  expect(screen.queryByText("Tìm Level phù hợp")).toBeNull();
  expect(screen.getByText("Ngữ pháp")).toBeTruthy();
});
