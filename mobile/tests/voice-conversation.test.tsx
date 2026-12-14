import React from "react";
import { act } from "react";
import { Alert, AppState } from "react-native";
import { beforeEach, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import VoiceConversation from "../src/app/voice-conversation";

const mockLog: string[] = [];
const mockPermission = jest.fn(async () => {
  mockLog.push("permission");
  return { granted: true };
});
const mockAudioMode = jest.fn(async (_m: object) => undefined);
jest.mock("expo-audio", () => ({
  useAudioStream: () => ({
    stream: { start: jest.fn(async () => undefined), stop: jest.fn() },
    isStreaming: false,
  }),
  requestRecordingPermissionsAsync: () => mockPermission(),
  setAudioModeAsync: (m: object) => mockAudioMode(m),
}));
jest.mock("../modules/toeic-native", () => ({
  callMic: { supported: false },
  pcmOutput: {
    enqueue: jest.fn(async () => undefined),
    flush: jest.fn(async () => undefined),
    close: jest.fn(async () => undefined),
  },
}));
jest.mock("../src/core/api", () => ({
  API_URL: "http://127.0.0.1:8000/api/v1",
  getApiToken: () => "tok",
  errorMessage: (e: Error) => e.message,
}));
jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: { id: "u1" }, ready: true }),
}));
jest.mock("../src/core/features", () => ({
  useFeatureFlags: () => ({ allowed: () => true, loading: false }),
  featureForPath: () => "ai_voice",
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
let mockIsDevice = true;
jest.mock("expo-device", () => ({
  get isDevice() {
    return mockIsDevice;
  },
}));
let mockPrevent: {
  enabled: boolean;
  cb?: (e: { repeat: () => void }) => void;
} = { enabled: false };
jest.mock("expo-router", () => {
  const Noop = ({ children }: { children?: React.ReactNode }) => (
    <>{children}</>
  );
  return {
    Stack: Object.assign(Noop, { Screen: Noop }),
    router: {
      back: jest.fn(),
      replace: jest.fn(),
      push: jest.fn(),
      canGoBack: jest.fn(() => true),
    },
    usePathname: () => "/voice-conversation",
    useLocalSearchParams: () => ({ id: "c1" }),
    usePreventRemove: (
      enabled: boolean,
      cb: (e: { repeat: () => void }) => void,
    ) => {
      mockPrevent = { enabled, cb };
    },
  };
});

class FakeSocket {
  static instances: FakeSocket[] = [];
  readyState = 0;
  sent: unknown[] = [];
  closed = false;
  binaryType = "";
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  constructor(public url: string) {
    mockLog.push("socket");
    FakeSocket.instances.push(this);
  }
  send(data: unknown) {
    this.sent.push(data);
  }
  close() {
    this.closed = true;
  }
}

const mockRouter = (
  jest.requireMock("expo-router") as {
    router: {
      back: jest.Mock;
      replace: jest.Mock;
      canGoBack: jest.Mock<() => boolean>;
    };
  }
).router;
let appState: ((s: string) => void)[] = [];
beforeEach(async () => {
  await AsyncStorage.clear();
  mockLog.length = 0;
  FakeSocket.instances = [];
  appState = [];
  mockPrevent = { enabled: false };
  mockIsDevice = true;
  mockRouter.back.mockClear();
  mockRouter.replace.mockClear();
  mockRouter.canGoBack.mockReturnValue(true);
  (globalThis as { WebSocket: unknown }).WebSocket = FakeSocket;
  jest.spyOn(AppState, "addEventListener").mockImplementation(((
    _t: string,
    fn: (s: string) => void,
  ) => {
    appState.push(fn);
    return { remove: () => undefined };
  }) as never);
});
const emit = (s: string) => act(() => appState.forEach((f) => f(s)));

it("asks for the microphone before connecting and survives an inactive app state", async () => {
  await render(<VoiceConversation />);
  await fireEvent.press(screen.getByText("Bắt đầu trò chuyện"));
  expect(mockLog).toEqual(["permission", "socket"]);
  const ws = FakeSocket.instances[0];
  expect(ws.url).toBe("ws://127.0.0.1:8000/api/v1/ai/voice/ws");
  await emit("inactive");
  expect(ws.closed).toBe(false);
  expect(screen.getByText("Đang kết nối…")).toBeTruthy();
  // Socket opens: start frame first, then capture with recording enabled.
  ws.readyState = 1;
  await act(async () => ws.onopen?.());
  expect(JSON.parse(ws.sent[0] as string)).toMatchObject({
    type: "start",
    token: "tok",
    settings: {
      conversation_id: "c1",
      mode: "assistant",
      persona: "friendly",
      correction: "summary",
      speed: 1,
    },
  });
  expect(mockAudioMode).toHaveBeenCalledWith({
    allowsRecording: true,
    playsInSilentMode: true,
  });
  await emit("background");
  expect(ws.closed).toBe(true);
  expect(ws.sent.map((s) => JSON.parse(s as string).type)).toContain("end");
  expect(mockAudioMode).toHaveBeenLastCalledWith({
    allowsRecording: false,
    playsInSilentMode: true,
  });
});

it("does not connect when the microphone is refused", async () => {
  mockPermission.mockImplementationOnce(async () => ({ granted: false }));
  await render(<VoiceConversation />);
  await fireEvent.press(screen.getByText("Bắt đầu trò chuyện"));
  expect(FakeSocket.instances).toHaveLength(0);
  expect(
    screen.getByText("Hãy cho phép dùng micro trong Cài đặt để luyện nói."),
  ).toBeTruthy();
});

it("confirms before leaving a live talk, then sends end", async () => {
  const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  await render(<VoiceConversation />);
  expect(mockPrevent.enabled).toBe(false);
  await fireEvent.press(screen.getByText("Bắt đầu trò chuyện"));
  const ws = FakeSocket.instances[0];
  ws.readyState = 1;
  await act(async () => ws.onopen?.());
  expect(mockPrevent.enabled).toBe(true);
  const repeat = jest.fn();
  mockPrevent.cb!({ repeat });
  const buttons = alert.mock.calls[0][2] as {
    text: string;
    onPress?: () => void;
  }[];
  await act(async () => buttons.find((b) => b.text === "Kết thúc")!.onPress!());
  expect(ws.sent.map((s) => JSON.parse(s as string).type)).toContain("end");
  expect(ws.closed).toBe(true);
  expect(repeat).toHaveBeenCalled();
});

it("sends the saved voice settings and locks them during a live call", async () => {
  await AsyncStorage.setItem(
    "voice-settings:u1",
    JSON.stringify({
      mode: "examiner",
      persona: "strict",
      correction: "instant",
      speed: 5,
      voices: { en: "bf_emma" },
      captions: true,
    }),
  );
  await render(<VoiceConversation />);
  await act(async () => undefined);
  await fireEvent.press(screen.getByText("Bắt đầu trò chuyện"));
  const ws = FakeSocket.instances[0];
  ws.readyState = 1;
  await act(async () => ws.onopen?.());
  const start = JSON.parse(ws.sent[0] as string);
  expect(start.settings).toMatchObject({
    mode: "examiner",
    persona: "strict",
    correction: "instant",
    speed: 1.3,
    voices: { en: "bf_emma" },
    conversation_id: "c1",
  });
  expect(start.settings.captions).toBeUndefined();
  await fireEvent.press(screen.getByText("Cài đặt trò chuyện"));
  expect(
    screen.getByText(
      "Các thay đổi về chế độ và giọng nói sẽ áp dụng từ cuộc trò chuyện sau.",
    ),
  ).toBeTruthy();
  expect(
    screen.getByLabelText("Hài hước").props.accessibilityState.disabled,
  ).toBe(true);
  expect(
    screen.getByLabelText("Hiện phụ đề khi trợ lý nói").props.accessibilityState
      .disabled,
  ).toBe(false);
});

it("shows call controls while live and a readable summary at the end", async () => {
  await render(<VoiceConversation />);
  await fireEvent.press(screen.getByText("Bắt đầu trò chuyện"));
  const ws = FakeSocket.instances[0];
  ws.readyState = 1;
  await act(async () => ws.onopen?.());
  await fireEvent.press(screen.getByLabelText("Tắt micro"));
  expect(JSON.parse(ws.sent.at(-1) as string)).toEqual({
    type: "mute",
    value: true,
  });
  expect(screen.getByLabelText("Bật micro")).toBeTruthy();
  await act(async () =>
    ws.onmessage?.({
      data: JSON.stringify({
        type: "transcript",
        final: true,
        text: "I go to work",
        source: "voice",
      }),
    }),
  );
  await fireEvent.press(screen.getByLabelText("Kết thúc cuộc trò chuyện"));
  await act(async () =>
    ws.onmessage?.({
      data: JSON.stringify({
        type: "summary",
        duration_seconds: 150,
        turns: 4,
        mistakes: [{ original: "I go", better: "I went", note: "Quá khứ" }],
        new_words: [{ word: "invoice", meaning_vi: "hóa đơn" }],
        tip: "Nói chậm lại.",
        summary_available: true,
      }),
    }),
  );
  expect(await screen.findByText("Tổng kết buổi nói")).toBeTruthy();
  expect(screen.getByText("I went")).toBeTruthy();
  expect(screen.getByText("hóa đơn")).toBeTruthy();
  expect(screen.getByText("Nói tiếp")).toBeTruthy();
});

it("the back button goes back, or to the home tabs when opened without history", async () => {
  await render(<VoiceConversation />);
  await fireEvent.press(screen.getByLabelText("Quay lại"));
  expect(mockRouter.back).toHaveBeenCalledTimes(1);
  expect(mockRouter.replace).not.toHaveBeenCalled();
  mockRouter.canGoBack.mockReturnValue(false);
  await fireEvent.press(screen.getByLabelText("Quay lại"));
  expect(mockRouter.replace).toHaveBeenCalledWith("/(tabs)");
});

it("on the iOS Simulator the talk still works by typing, and the microphone is never started", async () => {
  mockIsDevice = false;
  await render(<VoiceConversation />);
  await fireEvent.press(screen.getByText("Bắt đầu trò chuyện"));
  // No permission prompt and no recording mode: that is what crashes the Simulator.
  expect(mockLog).toEqual(["socket"]);
  expect(mockAudioMode).not.toHaveBeenCalledWith({
    allowsRecording: true,
    playsInSilentMode: true,
  });
  const ws = FakeSocket.instances[0];
  ws.readyState = 1;
  await act(async () => ws.onopen?.());
  expect(JSON.parse(ws.sent[0] as string).type).toBe("start");
  expect(mockAudioMode).not.toHaveBeenCalledWith({
    allowsRecording: true,
    playsInSilentMode: true,
  });
  await act(async () =>
    ws.onmessage?.({
      data: JSON.stringify({ type: "state", value: "listening" }),
    }),
  );
  expect(screen.getByText(/Máy này không có micro/)).toBeTruthy();
  expect(screen.queryByLabelText("Tắt micro")).toBeNull();
  await fireEvent.changeText(
    screen.getByLabelText("Gõ câu hỏi cho trợ lý"),
    "  What is since?  ",
  );
  await fireEvent.press(screen.getByLabelText("Gửi câu hỏi"));
  expect(JSON.parse(ws.sent.at(-1) as string)).toEqual({
    type: "text",
    text: "What is since?",
  });
  expect(screen.getByLabelText("Gõ câu hỏi cho trợ lý").props.value).toBe("");
});

it("lets a learner with a microphone type a question too", async () => {
  await render(<VoiceConversation />);
  await fireEvent.press(screen.getByText("Bắt đầu trò chuyện"));
  const ws = FakeSocket.instances[0];
  ws.readyState = 1;
  await act(async () => ws.onopen?.());
  await act(async () =>
    ws.onmessage?.({
      data: JSON.stringify({ type: "state", value: "listening" }),
    }),
  );
  expect(screen.queryByLabelText("Gửi câu hỏi")).toBeNull();
  await fireEvent.changeText(
    screen.getByLabelText("Gõ câu hỏi cho trợ lý"),
    "Explain for",
  );
  await fireEvent.press(screen.getByLabelText("Gửi câu hỏi"));
  expect(JSON.parse(ws.sent.at(-1) as string)).toEqual({
    type: "text",
    text: "Explain for",
  });
});

it("shows a running clock while live", async () => {
  jest.useFakeTimers();
  try {
    await render(<VoiceConversation />);
    await fireEvent.press(screen.getByText("Bắt đầu trò chuyện"));
    const ws = FakeSocket.instances[0];
    ws.readyState = 1;
    await act(async () => ws.onopen?.());
    await act(async () =>
      ws.onmessage?.({
        data: JSON.stringify({ type: "state", value: "listening" }),
      }),
    );
    expect(screen.getByLabelText("Thời gian trò chuyện")).toHaveTextContent(
      "0:00",
    );
    await act(async () => jest.advanceTimersByTime(75_000));
    expect(screen.getByLabelText("Thời gian trò chuyện")).toHaveTextContent(
      "1:15",
    );
  } finally {
    jest.useRealTimers();
  }
});

it("ending a call where nothing was said closes it at once, without waiting for a review", async () => {
  await render(<VoiceConversation />);
  await fireEvent.press(screen.getByText("Bắt đầu trò chuyện"));
  const ws = FakeSocket.instances[0];
  ws.readyState = 1;
  await act(async () => ws.onopen?.());
  await act(async () =>
    ws.onmessage?.({
      data: JSON.stringify({ type: "state", value: "listening" }),
    }),
  );
  await fireEvent.press(screen.getByLabelText("Kết thúc cuộc trò chuyện"));
  expect(ws.closed).toBe(true);
  expect(screen.getByText("Bắt đầu trò chuyện")).toBeTruthy();
  expect(screen.queryByText("Đóng, không cần tổng kết")).toBeNull();
});

it("while the review is being written the learner can close without it", async () => {
  await render(<VoiceConversation />);
  await fireEvent.press(screen.getByText("Bắt đầu trò chuyện"));
  const ws = FakeSocket.instances[0];
  ws.readyState = 1;
  await act(async () => ws.onopen?.());
  await act(async () =>
    ws.onmessage?.({
      data: JSON.stringify({ type: "state", value: "listening" }),
    }),
  );
  await act(async () =>
    ws.onmessage?.({
      data: JSON.stringify({
        type: "transcript",
        final: true,
        text: "Hello",
        source: "voice",
      }),
    }),
  );
  await fireEvent.press(screen.getByLabelText("Kết thúc cuộc trò chuyện"));
  await fireEvent.press(screen.getByText("Đóng, không cần tổng kết"));
  expect(ws.closed).toBe(true);
  expect(mockRouter.back).toHaveBeenCalled();
});

it("a failed connection offers Thử lại and Đóng", async () => {
  await render(<VoiceConversation />);
  await fireEvent.press(screen.getByText("Bắt đầu trò chuyện"));
  const ws = FakeSocket.instances[0];
  await act(async () => ws.onerror?.());
  expect(screen.getByText(/Chưa kết nối được cuộc trò chuyện/)).toBeTruthy();
  await fireEvent.press(screen.getByText("Đóng"));
  expect(mockRouter.back).toHaveBeenCalled();
  await fireEvent.press(screen.getByLabelText("Thử lại"));
  expect(FakeSocket.instances).toHaveLength(2);
});

it("says so when the review found nothing to correct", async () => {
  await render(<VoiceConversation />);
  await fireEvent.press(screen.getByText("Bắt đầu trò chuyện"));
  const ws = FakeSocket.instances[0];
  ws.readyState = 1;
  await act(async () => ws.onopen?.());
  await act(async () =>
    ws.onmessage?.({
      data: JSON.stringify({
        type: "transcript",
        final: true,
        text: "Hi",
        source: "voice",
      }),
    }),
  );
  await fireEvent.press(screen.getByLabelText("Kết thúc cuộc trò chuyện"));
  await act(async () =>
    ws.onmessage?.({
      data: JSON.stringify({
        type: "summary",
        duration_seconds: 30,
        turns: 1,
        mistakes: [],
        new_words: [],
        tip: "",
        summary_available: true,
      }),
    }),
  );
  expect(
    await screen.findByText("Bạn nói khá trơn tru, chưa có điểm nào cần sửa."),
  ).toBeTruthy();
});

it("the settings and mode buttons respond before and during a call", async () => {
  await render(<VoiceConversation />);
  await fireEvent.press(screen.getByText("Luyện nói tiếng Anh"));
  await fireEvent.press(screen.getByText("Bắt đầu trò chuyện"));
  const ws = FakeSocket.instances[0];
  ws.readyState = 1;
  await act(async () => ws.onopen?.());
  expect(JSON.parse(ws.sent[0] as string).settings.mode).toBe("speaking");
  await fireEvent.press(screen.getByLabelText("Ẩn phụ đề"));
  expect(screen.getByLabelText("Hiện phụ đề")).toBeTruthy();
  await fireEvent.press(screen.getByText("Cài đặt trò chuyện"));
  expect(
    screen.getByText(
      "Các thay đổi về chế độ và giọng nói sẽ áp dụng từ cuộc trò chuyện sau.",
    ),
  ).toBeTruthy();
});

it("is registered as a full-screen modal so it never opens as an offset card under the assistant sheet", () => {
  // Opened from the assistant formSheet, a plain push stacks as an offset card and pushes the
  // start button off the bottom of the screen (it looked like the button did nothing).
  const layout = require("fs").readFileSync(
    require("path").join(__dirname, "../src/app/_layout.tsx"),
    "utf8",
  ) as string;
  const block = layout.slice(layout.indexOf('name="voice-conversation"'));
  expect(block.slice(0, 220)).toMatch(/presentation: "fullScreenModal"/);
});
