import React from "react";
import { afterEach, beforeEach, expect, it, jest } from "@jest/globals";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Arena from "../src/app/arena";
import ArenaMatch from "../src/app/arena-match";
import { arenaPollDelay, normalizeJoinCode } from "../src/services/arena";

const mockApi =
  jest.fn<
    (
      path: string,
      init?: { method?: string; body?: string },
    ) => Promise<unknown>
  >();
jest.mock("../src/core/api", () => ({
  api: (path: string, init?: { method?: string; body?: string }) =>
    mockApi(path, init),
  mediaUrl: (u: string) => u,
  errorMessage: (e: Error) => e.message,
}));
jest.mock("../src/core/session", () => ({
  useSession: () => ({
    user: { id: "me" },
    ready: true,
    refresh: async () => undefined,
  }),
}));
jest.mock("../src/core/features", () => ({
  useFeatureFlags: () => ({ loading: false, allowed: () => true }),
  featureForPath: () => undefined,
}));
jest.mock("expo-router", () => {
  const React = require("react");
  const Noop = ({ children }: { children?: React.ReactNode }) => (
    <>{children}</>
  );
  return {
    router: { push: jest.fn(), back: jest.fn() },
    Stack: Object.assign(Noop, { Screen: Noop }),
    usePathname: () => "/arena",
    useLocalSearchParams: () => ({ id: "m1" }),
    useFocusEffect: (cb: () => void) => React.useEffect(cb, [cb]),
  };
});

const lobby = (balance: number) => ({
  balance,
  modes: [
    { id: "speed", name: "Part 5 Speed Duel", rounds: 7, seconds: 15 },
    { id: "listening", name: "Listening Fill-in", rounds: 5, seconds: 20 },
  ],
  ranks: [
    { name: "Đồng", wager: 20 },
    { name: "Bạc", wager: 100 },
  ],
  stats: { wins: 1, losses: 0, draws: 0, earned_xp: 14 },
  active: null,
});
const wrap = (node: React.ReactElement) =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      {node}
    </QueryClientProvider>,
  );
const playing = (over: Record<string, unknown> = {}) => {
  const now = Date.now() / 1000;
  return {
    id: "m1",
    code: "ABC234",
    hostId: "me",
    mode: "listening",
    wager: 20,
    status: "playing",
    round: 2,
    rounds: 5,
    expiresAt: now + 100,
    endsAt: now + 10,
    serverTime: now,
    winnerId: null,
    players: [
      {
        id: "me",
        name: "An",
        avatar: null,
        ready: true,
        online: true,
        score: 100,
        answered: false,
        xpDelta: 0,
      },
      {
        id: "o",
        name: "Bình",
        avatar: null,
        ready: true,
        online: true,
        score: 0,
        answered: false,
        xpDelta: 0,
      },
    ],
    question: {
      prompt: "She ______ a new car.",
      options: [],
      audio: "/a.mp3",
      audioStart: 3,
      audioEnd: 6,
    },
    feedback: null,
    submitted: false,
    ...over,
  };
};

beforeEach(() => {
  mockApi.mockReset();
});
afterEach(() => {
  jest.useRealTimers();
});

it("uppercases and filters the join code before joining", async () => {
  mockApi.mockImplementation(async (path) =>
    path === "/arena/lobby" ? lobby(500) : playing(),
  );
  await wrap(<Arena />);
  await fireEvent.changeText(
    await screen.findByLabelText("Mã phòng"),
    "ab-c2d9x",
  );
  expect(screen.getByDisplayValue("ABC2D9")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Vào phòng" }));
  await waitFor(() =>
    expect(mockApi).toHaveBeenCalledWith(
      "/arena/join",
      expect.objectContaining({ body: JSON.stringify({ code: "ABC2D9" }) }),
    ),
  );
  // Same character set as the server pattern [A-Z2-9]{6}.
  expect(normalizeJoinCode("o0i1zz99")).toBe("OIZZ99");
});

it("disables play when the wager is above the balance", async () => {
  mockApi.mockResolvedValue(lobby(15));
  await wrap(<Arena />);
  const quick = await screen.findByRole("button", { name: "Ghép trận nhanh" });
  expect(quick.props.accessibilityState?.disabled).toBe(true);
  expect(screen.getByText("Cần thêm 5 XP để cược mức này.")).toBeTruthy();
});

it("sends the typed listening answer trimmed for the current round", async () => {
  mockApi.mockImplementation(async (path) =>
    path === "/arena/matches/m1/answer"
      ? playing({ submitted: true })
      : playing(),
  );
  await wrap(<ArenaMatch />);
  const input = await screen.findByLabelText("Từ còn thiếu");
  await fireEvent.changeText(input, "  bought ");
  await fireEvent.press(screen.getByRole("button", { name: "Gửi đáp án" }));
  await waitFor(() =>
    expect(mockApi).toHaveBeenCalledWith(
      "/arena/matches/m1/answer",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ round: 2, answer: "bought" }),
      }),
    ),
  );
});

it("keeps choices locked during the start countdown, then enables them", async () => {
  jest.useFakeTimers({ now: 1_800_000_000_000 });
  const now = Date.now() / 1000;
  const match = playing({
    mode: "speed",
    round: 1,
    // Round opens in 6 s and lasts 15 s.
    endsAt: now + 6 + 15,
    serverTime: now,
    question: { prompt: "Choose", options: ["go", "goes", "went", "gone"] },
  });
  // Every poll answers with the current server time, like the real server.
  mockApi.mockImplementation(async () => ({
    ...match,
    serverTime: Date.now() / 1000,
  }));
  await wrap(<ArenaMatch />);
  await act(async () => {
    await jest.advanceTimersByTimeAsync(50);
  });
  const choice = () => screen.getByRole("button", { name: "A. go" });
  expect(choice().props.accessibilityState?.disabled).toBe(true);
  expect(screen.getByText("Bắt đầu sau 6 giây")).toBeTruthy();
  await act(async () => {
    await jest.advanceTimersByTimeAsync(6100);
  });
  expect(choice().props.accessibilityState?.disabled).toBe(false);
});

it("backs off polling after errors", () => {
  expect(arenaPollDelay(0, "playing")).toBe(1000);
  expect(arenaPollDelay(0, "waiting")).toBe(2500);
  expect(arenaPollDelay(2, "playing")).toBe(4000);
  expect(arenaPollDelay(9, "playing")).toBe(15000);
});
