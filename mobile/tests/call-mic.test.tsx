import { beforeEach, expect, it, jest } from "@jest/globals";
import { renderHook, act } from "@testing-library/react-native";
import { useCallMic } from "../src/audio/use-call-mic";

let mockSupported = true;
const mockRemove = jest.fn();
let mockListener: ((b64: string) => void) | null = null;
const mockStart = jest.fn(async () => undefined);
const mockStop = jest.fn(async () => undefined);
jest.mock("../modules/toeic-native", () => ({
  callMic: {
    get supported() {
      return mockSupported;
    },
    start: () => mockStart(),
    stop: () => mockStop(),
    onBuffer: (fn: (b64: string) => void) => {
      mockListener = fn;
      return { remove: mockRemove };
    },
  },
}));
const mockStreamStart = jest.fn(async () => undefined);
jest.mock("expo-audio", () => ({
  useAudioStream: () => ({
    stream: { start: mockStreamStart, stop: jest.fn() },
    isStreaming: false,
  }),
  requestRecordingPermissionsAsync: async () => ({ granted: true }),
  setAudioModeAsync: async () => undefined,
}));
jest.mock("../src/audio/mic-support", () => ({
  micBlockedReason: () => null,
}));

beforeEach(() => {
  mockSupported = true;
  mockListener = null;
  mockRemove.mockClear();
  mockStart.mockClear();
  mockStop.mockClear();
  mockStreamStart.mockClear();
});

it("captures through the call engine and hands decoded PCM to the caller", async () => {
  const got: number[][] = [];
  const { result } = await renderHook(() =>
    useCallMic((pcm) => got.push(Array.from(new Uint8Array(pcm)))),
  );
  await act(async () => {
    await result.current.start();
  });
  expect(mockStart).toHaveBeenCalledTimes(1);
  // The generic recorder (it switches the session to .record/.measurement) must stay untouched.
  expect(mockStreamStart).not.toHaveBeenCalled();
  await act(async () => mockListener?.("AQID")); // bytes 1,2,3
  expect(got).toEqual([[1, 2, 3]]);
});

it("stops listening and stops the native capture", async () => {
  const { result } = await renderHook(() => useCallMic(() => undefined));
  await act(async () => {
    await result.current.start();
  });
  await act(async () => result.current.stop());
  expect(mockRemove).toHaveBeenCalled();
  expect(mockStop).toHaveBeenCalled();
});

it("does not keep listening when the native capture fails to start", async () => {
  mockStart.mockRejectedValueOnce(new Error("Không tìm thấy micro"));
  const { result } = await renderHook(() => useCallMic(() => undefined));
  await act(async () => {
    await expect(result.current.start()).rejects.toThrow(
      "Không tìm thấy micro",
    );
  });
  expect(mockRemove).toHaveBeenCalled();
});

it("uses the generic recorder when the app has no native call microphone", async () => {
  mockSupported = false;
  const { result } = await renderHook(() => useCallMic(() => undefined));
  await act(async () => {
    await result.current.start();
  });
  expect(mockStreamStart).toHaveBeenCalledTimes(1);
  expect(mockStart).not.toHaveBeenCalled();
});
