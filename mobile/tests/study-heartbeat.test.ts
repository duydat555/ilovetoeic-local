import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";
import { renderHook } from "@testing-library/react-native";
import { AppState, type AppStateStatus } from "react-native";

const mockPing = jest.fn<(seconds: number, source: string) => Promise<unknown>>(
  async () => ({ success: true }),
);
let mockUser: { id: string } | null = null;
jest.mock("../src/services/progress", () => ({
  studyTimeService: { ping: (s: number, src: string) => mockPing(s, src) },
}));
jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: mockUser }),
}));

import {
  startStudyHeartbeat,
  useStudyHeartbeat,
} from "../src/core/study-heartbeat";

function fakeAppState(initial: AppStateStatus = "active") {
  let listener: ((s: AppStateStatus) => void) | null = null;
  const state = {
    currentState: initial,
    addEventListener: ((_: "change", cb: (s: AppStateStatus) => void) => {
      listener = cb;
      return { remove: () => (listener = null) };
    }) as any,
    set(next: AppStateStatus) {
      state.currentState = next;
      listener?.(next);
    },
    get subscribed() {
      return listener !== null;
    },
  };
  return state;
}
const flush = () => Promise.resolve().then(() => Promise.resolve());

beforeEach(() => {
  jest.useFakeTimers();
  mockPing.mockClear();
  mockPing.mockImplementation(async () => ({ success: true }));
  mockUser = null;
});
afterEach(() => {
  jest.useRealTimers();
});

describe("study heartbeat (web ActiveTimeTracker parity)", () => {
  it("given the app in use, when 30 s pass, then it pings 30 s", () => {
    const app = fakeAppState("active");
    const stop = startStudyHeartbeat(mockPing, app);
    jest.advanceTimersByTime(29000);
    expect(mockPing).not.toHaveBeenCalled();
    jest.advanceTimersByTime(1000);
    expect(mockPing).toHaveBeenCalledTimes(1);
    expect(mockPing).toHaveBeenCalledWith(30, "heartbeat");
    stop();
  });

  it("given 12 s of use, when the app goes to the background, then it flushes", () => {
    const app = fakeAppState("active");
    const stop = startStudyHeartbeat(mockPing, app);
    jest.advanceTimersByTime(12000);
    app.set("background");
    expect(mockPing).toHaveBeenCalledWith(12, "app_background");
    // Nothing counts while in the background.
    jest.advanceTimersByTime(120000);
    expect(mockPing).toHaveBeenCalledTimes(1);
    stop();
  });

  it("given the app is inactive, then time is not counted nor sent", () => {
    const app = fakeAppState("active");
    const stop = startStudyHeartbeat(mockPing, app);
    jest.advanceTimersByTime(10000);
    app.set("inactive");
    expect(mockPing).not.toHaveBeenCalled();
    jest.advanceTimersByTime(300000);
    expect(mockPing).not.toHaveBeenCalled();
    // Back to active: the 10 s are kept and the next 20 s complete a heartbeat.
    app.set("active");
    jest.advanceTimersByTime(30000);
    expect(mockPing).toHaveBeenCalledWith(40, "heartbeat");
    stop();
  });

  it("given the app starts in the background, then nothing is counted", () => {
    const app = fakeAppState("background");
    const stop = startStudyHeartbeat(mockPing, app);
    jest.advanceTimersByTime(120000);
    expect(mockPing).not.toHaveBeenCalled();
    stop();
    expect(app.subscribed).toBe(false);
  });

  it("given a failed ping, then the seconds are sent again later (≤60 per ping)", async () => {
    mockPing.mockRejectedValueOnce(new Error("offline"));
    const app = fakeAppState("active");
    const stop = startStudyHeartbeat(mockPing, app);
    jest.advanceTimersByTime(30000);
    await flush();
    jest.advanceTimersByTime(30000);
    expect(mockPing).toHaveBeenLastCalledWith(60, "heartbeat");
    stop();
  });

  it("given a guest, then no ping is ever sent", async () => {
    mockUser = null;
    const { unmount } = await renderHook(() => useStudyHeartbeat());
    jest.advanceTimersByTime(120000);
    expect(mockPing).not.toHaveBeenCalled();
    await unmount();
  });

  it("given a signed-in learner, then the hook sends heartbeats", async () => {
    mockUser = { id: "u1" };
    Object.defineProperty(AppState, "currentState", {
      value: "active",
      configurable: true,
    });
    const { unmount } = await renderHook(() => useStudyHeartbeat());
    jest.advanceTimersByTime(30000);
    expect(mockPing).toHaveBeenCalledWith(30, "heartbeat");
    await unmount();
  });
});
