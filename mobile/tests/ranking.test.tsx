import React from "react";
import { beforeEach, expect, it, jest } from "@jest/globals";
import { render, screen } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Ranking from "../src/app/ranking";

const mockApi = jest.fn<(path: string) => Promise<unknown>>();
jest.mock("../src/core/api", () => ({
  api: (path: string) => mockApi(path),
  mediaUrl: () => undefined,
  errorMessage: (e: Error) => e.message,
}));
jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: { id: "me" }, ready: true }),
}));
jest.mock("../src/core/features", () => ({
  useFeatureFlags: () => ({ loading: false, allowed: () => true }),
  featureForPath: () => undefined,
}));
jest.mock("expo-router", () => {
  const Noop = ({ children }: { children?: React.ReactNode }) => (
    <>{children}</>
  );
  return {
    router: { push: jest.fn() },
    Stack: Object.assign(Noop, { Screen: Noop }),
    usePathname: () => "/ranking",
  };
});

const member = (i: number, extra: Record<string, unknown> = {}) => ({
  id: `u${i}`,
  name: `Học viên ${i}_K38`,
  familyMiddleName: "Nguyễn",
  cohortCode: "K38",
  xp: 5000 - i * 100,
  streakDays: 2,
  accuracyRate: 80,
  totalQuestions: 50,
  ...extra,
});
const view = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <Ranking />
    </QueryClientProvider>,
  );

beforeEach(() => {
  mockApi.mockReset();
});

it("numbers rows from the list order (no rank field) without 'undefined'", async () => {
  mockApi.mockResolvedValue({
    currentMemberId: "me",
    currentCohort: "K38",
    members: [
      {
        id: "a",
        name: "An",
        xp: 900,
        streakDays: 1,
        accuracyRate: 90,
        totalQuestions: 30,
      },
      member(2),
    ],
  });
  await view();
  expect(await screen.findByText("1. An")).toBeTruthy();
  expect(screen.getByText("2. Nguyễn Học viên 2")).toBeTruthy();
  expect(screen.queryByText(/undefined/)).toBeNull();
  expect(mockApi).toHaveBeenCalledWith("/leaderboard?scope=course");
});

it("hides accuracy under 20 questions and pins the learner outside the top 10", async () => {
  const members = Array.from({ length: 12 }, (_, i) => member(i + 1));
  members.push(
    member(13, {
      id: "me",
      name: "Bình",
      familyMiddleName: "",
      xp: 100,
      totalQuestions: 5,
    }),
  );
  mockApi.mockResolvedValue({ currentMemberId: "me", members });
  await view();
  expect(
    await screen.findByText(/Vị trí của bạn · Hạng #13 \/ 13/),
  ).toBeTruthy();
  expect(screen.getByText(/13\. Bình/)).toBeTruthy();
  expect(screen.getByText(/Chưa đủ 20 câu/)).toBeTruthy();
  // 10th member has 4000 XP: 4000 − 100 + 10
  expect(
    screen.getByText(/Còn khoảng 3\.910 XP nữa để vào Top 10/),
  ).toBeTruthy();
  expect(screen.queryByText(/^11\. /)).toBeNull();
});
