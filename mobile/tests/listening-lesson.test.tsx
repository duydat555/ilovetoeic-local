import React from "react";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";
import { Alert, Linking, StyleSheet } from "react-native";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Lesson } from "../src/services/listening-native";

const mockApi =
  jest.fn<(path: string, init?: RequestInit) => Promise<unknown>>();
jest.mock("../src/core/api", () => ({
  API_URL: "http://127.0.0.1:8000/api/v1",
  api: (path: string, init?: RequestInit) => mockApi(path, init),
  getApiToken: () => "tok",
  mediaUrl: (v?: string | null) =>
    v ? new URL(v, "http://127.0.0.1:8000/").toString() : undefined,
  errorMessage: (e: unknown) => (e instanceof Error ? e.message : "lỗi"),
}));
jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: { id: "u1" }, ready: true }),
}));
let mockFlags: Record<string, boolean> = { listening: true, ai_voice: true };
jest.mock("../src/core/features", () => ({
  useFeatureFlags: () => ({
    loading: false,
    error: null,
    refetch: jest.fn(),
    allowed: (k: string) => !!mockFlags[k],
  }),
  featureForPath: () => undefined,
}));
const mockPush = jest.fn();
jest.mock("expo-router", () => ({
  useLocalSearchParams: () => ({}),
  useFocusEffect: () => undefined,
  router: {
    back: jest.fn(),
    push: (...a: unknown[]) => mockPush(...a),
    replace: jest.fn(),
  },
}));
jest.mock("expo-file-system", () => ({
  Paths: { cache: "file:///cache/" },
  File: class {
    uri: string;
    constructor(...parts: unknown[]) {
      this.uri = parts.join("");
    }
    create() {}
    async write() {}
    delete() {}
  },
}));
jest.mock("expo-video", () => ({
  useVideoPlayer: () => ({
    play: jest.fn(),
    pause: jest.fn(),
    replaceAsync: jest.fn(),
    addListener: () => ({ remove: jest.fn() }),
    currentTime: 0,
    playing: false,
  }),
  VideoView: () => null,
}));
const mockMicStart = jest.fn(async () => true);
let mockOnBuffer: ((pcm: ArrayBuffer) => void) | undefined;
jest.mock("../src/audio/use-native-mic", () => ({
  useNativeMic: (cb: (pcm: ArrayBuffer) => void) => ({
    ...((mockOnBuffer = cb), {}),
    start: mockMicStart,
    stop: jest.fn(),
    isStreaming: false,
  }),
}));

// Imported after the mocks.
const { LessonContent } =
  require("../src/app/listening-lesson") as typeof import("../src/app/listening-lesson");

const TEN = "one two three four five six seven eight nine ten";
const sentence = (over: Partial<Lesson["sentences"][number]> = {}) => ({
  id: "s1",
  orderIndex: 0,
  audioUrl: "/a.mp3",
  startTime: 1,
  endTime: 4,
  text: TEN,
  wordsToFill: [],
  translationVi: "Mười số",
  distractors: [],
  checkOptions: { is_correct: true, display_text: "x" },
  ...over,
});
const lesson = (
  s = [sentence()],
  progress: Lesson["progress"] = {},
): Lesson => ({
  set: {
    id: "set1",
    categoryId: "c",
    categoryName: "TOEIC",
    title: "Bài 1",
    description: "",
    part: "Part 1",
    difficulty: "easy",
    isPro: false,
    hasVideo: false,
    videoSourceType: "",
    coverImage: "",
    sentenceCount: s.length,
    orderIndex: 0,
    completionRate: 0,
    lastSentenceIndex: 0,
    progressStatus: "not_started",
  },
  sentences: s,
  progress,
});
const show = (
  l: Lesson,
  mode: string,
  extra: { initialSentenceId?: string } = {},
) =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <LessonContent id="set1" lesson={l} initialMode={mode} {...extra} />
    </QueryClientProvider>,
  );
const progressCalls = () =>
  mockApi.mock.calls
    .filter(([p]) => p === "/listening/progress")
    .map(([, init]) => JSON.parse(String(init?.body)));

beforeEach(() => {
  mockFlags = { listening: true, ai_voice: true };
  mockApi.mockImplementation(async (path) => {
    if (path.endsWith("/notes")) return { notes: [] };
    return { success: true, xp: 0 };
  });
});
afterEach(() => {
  jest.restoreAllMocks();
});

describe("Chép cả câu", () => {
  it("hides the sentence until checked and saves score 8 for 8/10 words", async () => {
    await show(lesson(), "transcribe");
    expect(screen.queryByText(TEN)).toBeNull();
    await fireEvent.changeText(
      screen.getByLabelText("Câu bạn nghe được"),
      "one two three four five six seven eight",
    );
    await fireEvent.press(screen.getByRole("button", { name: "Kiểm tra" }));
    expect(screen.getByText(TEN)).toBeTruthy();
    expect(screen.getByText(/8\/10 từ đúng/)).toBeTruthy();
    await waitFor(() =>
      expect(progressCalls()).toEqual([
        {
          set_id: "set1",
          mode: "transcribe",
          sentence_id: "s1",
          sentence_index: 0,
          completed: true,
          score: 8,
          hint_count: 0,
        },
      ]),
    );
  });
  it("saves nothing below 70%", async () => {
    await show(lesson(), "transcribe");
    await fireEvent.changeText(
      screen.getByLabelText("Câu bạn nghe được"),
      "one two",
    );
    await fireEvent.press(screen.getByRole("button", { name: "Kiểm tra" }));
    expect(screen.getByText(/chưa được tính/)).toBeTruthy();
    expect(progressCalls()).toEqual([]);
  });
});

it("Chọn nghĩa: 3 choices, a wrong pick saves nothing", async () => {
  await show(
    lesson([sentence({ distractors: ["Sai một", "Sai hai"] })]),
    "mean_select",
  );
  for (const label of ["Mười số", "Sai một", "Sai hai"])
    expect(screen.getByRole("button", { name: label })).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Sai một" }));
  expect(screen.getByText("Chưa đúng")).toBeTruthy();
  expect(progressCalls()).toEqual([]);
});

it("Chọn từ: hides one word and saves 10 for the right pick", async () => {
  await show(
    lesson([sentence({ text: "We meet at noon.", wordsToFill: ["noon"] })]),
    "word_select",
  );
  expect(screen.queryByText("We meet at noon.")).toBeNull();
  const options = screen
    .getAllByRole("button")
    .filter((b) =>
      ["noon", "schedule", "contract", "colleagues"].includes(
        b.props.accessibilityLabel,
      ),
    );
  expect(options).toHaveLength(4);
  await fireEvent.press(screen.getByRole("button", { name: "noon" }));
  await waitFor(() => expect(progressCalls()[0]?.score).toBe(10));
});

describe("Nghe chép", () => {
  const dict = () =>
    lesson([
      sentence({ text: "The meeting starts now.", wordsToFill: ["meeting"] }),
    ]);
  it("a letter hint costs one point: score 9", async () => {
    await show(dict(), "dictation");
    await fireEvent.press(
      screen.getByRole("button", { name: "Gợi ý 1 chữ cái" }),
    );
    expect(screen.getByLabelText("Ô trống 1").props.value).toBe("m");
    await fireEvent.changeText(screen.getByLabelText("Ô trống 1"), "Meeting");
    await waitFor(() =>
      expect(progressCalls()).toEqual([
        expect.objectContaining({
          mode: "dictation",
          completed: true,
          score: 9,
          hint_count: 1,
        }),
      ]),
    );
  });
  it("looking at the model sentence is a hint (no full score)", async () => {
    await show(dict(), "dictation");
    await fireEvent.press(screen.getByRole("button", { name: "Xem câu mẫu" }));
    expect(screen.getByText("The meeting starts now.")).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText("Ô trống 1"), "meeting");
    await waitFor(() => expect(progressCalls()[0]?.score).toBe(9));
  });
  it("a wrong blank shows the answer and saves nothing", async () => {
    await show(dict(), "dictation");
    await fireEvent.changeText(screen.getByLabelText("Ô trống 1"), "meting");
    await fireEvent.press(screen.getByRole("button", { name: "Kiểm tra" }));
    expect(screen.getByText("0/1 ô đúng")).toBeTruthy();
    expect(screen.getByText("meeting")).toBeTruthy();
    expect(progressCalls()).toEqual([]);
  });
});

it("Nghe check: types word by word, never shows Đúng / Sai", async () => {
  await show(lesson([sentence({ text: "Good morning." })]), "listen_check");
  expect(screen.queryByText("Đúng")).toBeNull();
  expect(screen.queryByText("Sai")).toBeNull();
  await fireEvent.changeText(screen.getByLabelText("Từ thứ 1"), "good");
  await fireEvent.press(
    screen.getByRole("button", { name: "Mở từ tiếp theo" }),
  );
  await fireEvent.press(screen.getByRole("button", { name: "Hoàn thành" }));
  await waitFor(() =>
    expect(progressCalls()[0]).toEqual(
      expect.objectContaining({
        mode: "listen_check",
        score: 9,
        hint_count: 1,
      }),
    ),
  );
});

it("lists the set's notes", async () => {
  mockApi.mockImplementation(async (path) =>
    path.endsWith("/notes")
      ? {
          notes: [
            {
              id: "n1",
              word: "invoice",
              note: "hóa đơn",
              createdAt: "2026-01-01",
            },
          ],
        }
      : { success: true },
  );
  await show(lesson(), "watch");
  expect(await screen.findByText("hóa đơn")).toBeTruthy();
  expect(mockApi).toHaveBeenCalledWith("/listening/sets/set1/notes", undefined);
});

it("moving saves the position only (no score) and redo sends reset:true", async () => {
  jest.useFakeTimers();
  try {
    await show(
      lesson([sentence(), sentence({ id: "s2" })], {
        dictation: {
          currentSentenceIndex: 0,
          completedSentences: ["s1"],
          sentenceScores: { s1: { score: 10, hints: 0, completedAt: "" } },
          completionRate: 50,
          totalScore: 10,
          totalHintsUsed: 0,
        },
      }),
      "dictation",
    );
    expect(screen.getByText("Bạn đã hoàn thành câu này")).toBeTruthy();
    await fireEvent.press(
      screen.getByRole("button", { name: "Làm lại câu này" }),
    );
    await fireEvent.press(screen.getByRole("button", { name: "Câu tiếp" }));
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    expect(progressCalls()).toEqual([
      expect.objectContaining({
        sentence_id: "s1",
        completed: false,
        score: 0,
        reset: true,
      }),
      {
        set_id: "set1",
        mode: "dictation",
        sentence_index: 1,
        completed: false,
        score: 0,
      },
    ]);
  } finally {
    jest.useRealTimers();
  }
});

it("resets a mode after confirming", async () => {
  jest.spyOn(Alert, "alert").mockImplementation((_t, _m, buttons) => {
    buttons?.find((b) => b.style === "destructive")?.onPress?.();
  });
  await show(lesson(), "transcribe");
  await fireEvent.press(
    screen.getByRole("button", { name: "Làm lại chế độ Chép cả câu từ đầu" }),
  );
  await waitFor(() =>
    expect(mockApi).toHaveBeenCalledWith(
      "/listening/sets/set1/progress?mode=transcribe",
      { method: "DELETE" },
    ),
  );
});

it("YouTube video: thumbnail and opens YouTube at the start time", async () => {
  const open = jest.spyOn(Linking, "openURL").mockResolvedValue();
  await show(
    lesson([
      sentence({
        videoUrl: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        startTime: 42.5,
      }),
    ]),
    "watch",
  );
  await fireEvent.press(
    screen.getByRole("button", { name: "Xem trên YouTube" }),
  );
  expect(open).toHaveBeenCalledWith(
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=42s",
  );
});

describe("Shadowing", () => {
  it("is hidden when the AI voice feature is off", async () => {
    mockFlags = { listening: true, ai_voice: false };
    await show(lesson(), "shadowing");
    expect(screen.queryByRole("button", { name: "Shadowing" })).toBeNull();
    // Falls back to Nghe chép.
    expect(screen.getByLabelText("Ô trống 1")).toBeTruthy();
  });
  it("shows the XP returned by the server", async () => {
    const sockets: FakeSocket[] = [];
    class FakeSocket {
      readyState = 1;
      sent: unknown[] = [];
      onopen?: () => void;
      onmessage?: (e: { data: string }) => void;
      onclose?: () => void;
      onerror?: () => void;
      constructor() {
        sockets.push(this);
      }
      send(d: unknown) {
        this.sent.push(d);
      }
      close() {
        this.onclose?.();
      }
    }
    (globalThis as { WebSocket: unknown }).WebSocket = FakeSocket;
    mockApi.mockImplementation(async (path) =>
      path.endsWith("/notes") ? { notes: [] } : { success: true, xp: 3 },
    );
    await show(lesson(), "shadowing");
    await fireEvent.press(screen.getByRole("button", { name: "Bắt đầu nói" }));
    await waitFor(() => expect(sockets).toHaveLength(1));
    const ws = sockets[0];
    await act(async () => {
      ws.onopen?.();
      ws.onmessage?.({ data: JSON.stringify({ type: "ready" }) });
      ws.onmessage?.({
        data: JSON.stringify({
          type: "final",
          score: 82,
          heard: "one two",
          words: [{ i: 0, word: "one", state: "ok", score: 90 }],
        }),
      });
    });
    expect(await screen.findByText("+3 XP")).toBeTruthy();
    expect(progressCalls()[0]).toEqual({
      set_id: "set1",
      mode: "shadowing",
      sentence_id: "s1",
      sentence_index: 0,
      score: 82,
      completed: true,
      hint_count: 0,
    });
    const audio = require("expo-audio") as {
      setAudioModeAsync: jest.Mock;
    };
    expect(audio.setAudioModeAsync).toHaveBeenCalledWith(
      expect.objectContaining({ allowsRecording: true }),
    );
    expect(audio.setAudioModeAsync).toHaveBeenLastCalledWith(
      expect.objectContaining({ allowsRecording: false }),
    );
  });
  it("shows a Vietnamese text for relay error codes", async () => {
    const sockets: {
      onmessage?: (e: { data: string }) => void;
      onopen?: () => void;
    }[] = [];
    (globalThis as { WebSocket: unknown }).WebSocket = class {
      readyState = 1;
      onmessage?: (e: { data: string }) => void;
      onopen?: () => void;
      constructor() {
        sockets.push(this);
      }
      send() {}
      close() {}
    };
    await show(lesson(), "shadowing");
    await fireEvent.press(screen.getByRole("button", { name: "Bắt đầu nói" }));
    await waitFor(() => expect(sockets).toHaveLength(1));
    await act(async () => {
      sockets[0].onmessage?.({
        data: JSON.stringify({
          type: "error",
          code: "already_active",
          message: "x",
        }),
      });
    });
    expect(screen.getByText(/đang luyện nói ở một nơi khác/)).toBeTruthy();
  });
});

describe("Tra từ và nghe lại", () => {
  beforeEach(() => {
    mockPush.mockClear();
  });
  it("long-press on the sentence opens the dictionary with it as context", async () => {
    await show(lesson(), "watch");
    await fireEvent(screen.getByText(TEN), "longPress");
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/dictionary",
      params: { context: TEN },
    });
  });
  it("opens at the sentence of a note", async () => {
    await show(
      lesson([sentence(), sentence({ id: "s2", text: "second line here" })]),
      "watch",
      { initialSentenceId: "s2" },
    );
    expect(screen.getByText("second line here")).toBeTruthy();
    expect(screen.getByText(/Câu 2\/2/)).toBeTruthy();
  });
  it("offers to replay the last attempt after scoring", async () => {
    const sockets: {
      onopen?: () => void;
      onmessage?: (e: { data: string }) => void;
    }[] = [];
    (globalThis as { WebSocket: unknown }).WebSocket = class {
      readyState = 1;
      onopen?: () => void;
      onmessage?: (e: { data: string }) => void;
      constructor() {
        sockets.push(this);
      }
      send() {}
      close() {}
    };
    await show(lesson(), "shadowing");
    expect(
      screen.queryByRole("button", { name: "Nghe lại giọng mình" }),
    ).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Bắt đầu nói" }));
    await waitFor(() => expect(sockets).toHaveLength(1));
    await act(async () => {
      sockets[0].onopen?.();
      sockets[0].onmessage?.({ data: JSON.stringify({ type: "ready" }) });
      mockOnBuffer?.(new Int16Array([1, 2, 3, 4]).buffer);
      sockets[0].onmessage?.({
        data: JSON.stringify({
          type: "final",
          score: 80,
          heard: "x",
          words: [{ i: 0, word: "one", state: "ok", score: 90 }],
        }),
      });
    });
    expect(
      await screen.findByRole("button", { name: "Nghe lại giọng mình" }),
    ).toBeTruthy();
  });
});

describe("Karaoke và khung bài học", () => {
  it("lights words up with the audio clock in Chỉ xem and can be switched off", async () => {
    const audio = jest.requireMock("expo-audio") as {
      useAudioPlayerStatus: () => unknown;
    };
    const original = audio.useAudioPlayerStatus;
    audio.useAudioPlayerStatus = () => ({
      playing: true,
      currentTime: 2.2,
      duration: 5,
      isLoaded: true,
    });
    try {
      await show(lesson(), "watch");
      const word = (t: string) =>
        StyleSheet.flatten(screen.getByText(t).props.style);
      // 10 words over 1..4s: at 2.2s the 4th word is being spoken.
      expect(word("one").color).toBe("#1B2A4A");
      expect(word("ten").color).not.toBe("#1B2A4A");
      await fireEvent.press(screen.getByRole("switch", { name: "Karaoke" }));
      // Off: the sentence is one plain, long-pressable text again.
      expect(screen.getByText(TEN)).toBeTruthy();
    } finally {
      audio.useAudioPlayerStatus = original;
    }
  });
  it("has no karaoke switch in Nghe chép", async () => {
    await show(lesson(), "dictation");
    expect(screen.queryByRole("switch", { name: "Karaoke" })).toBeNull();
  });
});

describe("Giao diện các chế độ luyện", () => {
  it("Nghe check shows word progress and moves it as words open", async () => {
    await show(lesson([sentence({ text: "Good morning." })]), "listen_check");
    const bar = () => screen.getByRole("progressbar");
    expect(bar().props.accessibilityLabel).toBe("0 trên 2 từ");
    await fireEvent.changeText(screen.getByLabelText("Từ thứ 1"), "good");
    expect(bar().props.accessibilityLabel).toBe("1 trên 2 từ");
    expect(screen.getByText("1/2 từ · Điểm 10/10")).toBeTruthy();
    await fireEvent.press(
      screen.getByRole("button", { name: "Mở từ tiếp theo" }),
    );
    expect(bar().props.accessibilityLabel).toBe("2 trên 2 từ");
    expect(screen.getByText("2/2 từ · Điểm 9/10")).toBeTruthy();
  });
  it("Chọn nghĩa marks the wrong pick and the right answer, then offers Làm lại", async () => {
    const s = sentence({
      text: "We meet at noon.",
      translationVi: "Chúng ta gặp nhau lúc trưa.",
      distractors: ["Sai một", "Sai hai", "Sai ba"],
    });
    await show(lesson([s]), "mean_select");
    await fireEvent.press(screen.getByRole("button", { name: "Sai một" }));
    expect(screen.getByText("Chưa đúng")).toBeTruthy();
    const mark = (name: string) =>
      screen.getByRole("button", { name }).props.accessibilityState;
    expect(mark("Sai một")).toEqual(
      expect.objectContaining({ selected: true }),
    );
    expect(mark("Chúng ta gặp nhau lúc trưa.")).toEqual(
      expect.objectContaining({ selected: true }),
    );
    expect(progressCalls()).toHaveLength(0);
    expect(screen.getByRole("button", { name: "Làm lại" })).toBeTruthy();
  });
});
