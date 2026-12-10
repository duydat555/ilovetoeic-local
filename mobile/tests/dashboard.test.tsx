import React from "react";
import { it, expect, jest, beforeEach } from "@jest/globals";
import { render, screen, fireEvent } from "@testing-library/react-native";
import { router } from "expo-router";
import Dashboard from "../src/app/(tabs)/index";
let mockUser: Record<string, unknown> | null = null;
let mockRestricted = false;
jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: mockUser }),
}));
jest.mock("../src/core/features", () => ({
  useFeatureFlags: () => ({
    allowed: (key: string) => !mockRestricted || key !== "vocabulary",
    loading: false,
  }),
}));
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), navigate: jest.fn() },
}));
jest.mock("@tanstack/react-query", () => ({
  useQuery: ({ queryKey }: { queryKey: unknown[] }) => {
    let data: unknown;
    if (queryKey[0] === "levels")
      data = [{ part: 5, level: 1, question_count: 18 }];
    if (queryKey[0] === "vocabulary" && mockUser)
      data = [
        { remembered: false },
        { remembered: false },
        { remembered: true },
      ];
    return { data, isPending: false, isError: false, refetch: jest.fn() };
  },
}));
beforeEach(() => {
  mockUser = null;
  mockRestricted = false;
});
it("keeps the three task rows and four progress cards for guests, without sample scores", async () => {
  await render(<Dashboard />);
  expect(screen.getByText("(3)")).toBeTruthy();
  expect(screen.getByText("(4)")).toBeTruthy();
  expect(screen.getByText("Ôn từ vựng")).toBeTruthy();
  expect(screen.getByText("Nghe chép")).toBeTruthy();
  expect(screen.queryByText("645")).toBeNull();
  expect(screen.queryByText("Minh Anh · Mục tiêu 750")).toBeNull();
  await fireEvent.press(screen.getByText("Ôn từ vựng"));
  expect(router.push).toHaveBeenCalledWith("/login");
  await fireEvent.press(screen.getByText("Luyện Part 5"));
  expect(router.push).toHaveBeenLastCalledWith({
    pathname: "/practice-runner",
    params: { part: 5, level: 1 },
  });
});
it("uses the real notebook review count and hides restricted tasks", async () => {
  mockUser = {
    id: "learner",
    name: "An",
    targetScore: 800,
    currentScore: 0,
    accuracyRate: 0,
  };
  const rendered = await render(<Dashboard />);
  expect(screen.getByText("2")).toBeTruthy();
  expect(screen.queryByText("34")).toBeNull();
  mockRestricted = true;
  await rendered.rerender(<Dashboard />);
  expect(screen.queryByText("Ôn từ vựng")).toBeNull();
  expect(screen.getByText("(2)")).toBeTruthy();
});
