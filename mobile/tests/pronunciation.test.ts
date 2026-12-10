import { afterEach, beforeEach, expect, it, jest } from "@jest/globals";
import * as Speech from "expo-speech";

type Listener = (status: Record<string, unknown>) => void;
const mockPlayers: {
  uri: string;
  emit: Listener;
  play: jest.Mock;
  remove: jest.Mock;
  setPlaybackRate: jest.Mock;
}[] = [];
jest.mock("expo-audio", () => ({
  createAudioPlayer: (source: { uri: string }) => {
    let listener: Listener = () => undefined;
    const player = {
      uri: source.uri,
      playing: false,
      play: jest.fn(),
      remove: jest.fn(),
      setPlaybackRate: jest.fn(),
      addListener: (_: string, l: Listener) => {
        listener = l;
        return { remove: jest.fn() };
      },
      emit: (s: Record<string, unknown>) => listener(s),
    };
    mockPlayers.push(player);
    return player;
  },
}));
jest.mock("expo-speech", () => ({ stop: jest.fn(), speak: jest.fn() }));
jest.mock("../src/core/api", () => ({
  mediaUrl: (v: string) => `http://127.0.0.1:8000${v}`,
}));
const { playPronunciation, recordingFor, PRONUNCIATION_RATE } =
  require("../src/services/pronunciation") as typeof import("../src/services/pronunciation");

beforeEach(() => {
  jest.useFakeTimers();
  mockPlayers.length = 0;
  jest.mocked(Speech.speak).mockClear();
});
afterEach(() => {
  jest.useRealTimers();
});

it("plays the recorded US file first at rate 0.9, without the device voice", () => {
  const result = playPronunciation(
    { word: "invoice", audioUrl: "https://cdn.test/invoice-us.mp3" },
    "US",
  );
  expect(result).toBe("recording");
  expect(mockPlayers[0].uri).toBe("https://cdn.test/invoice-us.mp3");
  expect(mockPlayers[0].play).toHaveBeenCalled();
  expect(mockPlayers[0].setPlaybackRate).toHaveBeenCalledWith(
    PRONUNCIATION_RATE,
  );
  mockPlayers[0].emit({ isLoaded: true, playing: true });
  mockPlayers[0].emit({ didJustFinish: true });
  jest.advanceTimersByTime(6000);
  expect(Speech.speak).not.toHaveBeenCalled();
  expect(mockPlayers[0].remove).toHaveBeenCalled();
});

it("falls back to the device voice when the recording fails", () => {
  const onError = jest.fn();
  playPronunciation(
    { word: "invoice", audioUk: "https://cdn.test/invoice-uk.mp3" },
    "UK",
    onError,
  );
  expect(mockPlayers[0].uri).toBe("https://cdn.test/invoice-uk.mp3");
  mockPlayers[0].emit({ error: "404" });
  expect(Speech.speak).toHaveBeenCalledTimes(1);
  const [text, options] = jest.mocked(Speech.speak).mock.calls[0];
  expect(text).toBe("invoice");
  expect(options).toMatchObject({ language: "en-GB", rate: 0.9 });
  options?.onError?.(new Error("no voice"));
  expect(onError).toHaveBeenCalled();
});

it("falls back to the device voice when the recording never loads", () => {
  playPronunciation({ word: "budget", audioUrl: "https://cdn.test/b.mp3" });
  jest.advanceTimersByTime(5000);
  expect(Speech.speak).toHaveBeenCalledWith(
    "budget",
    expect.objectContaining({ language: "en-US", rate: 0.9 }),
  );
});

it("speaks directly when there is no recording for the accent", () => {
  expect(
    playPronunciation(
      { word: "agenda", audioUrl: "https://cdn.test/us.mp3" },
      "UK",
    ),
  ).toBe("speech");
  expect(mockPlayers).toHaveLength(0);
  expect(Speech.speak).toHaveBeenCalledWith(
    "agenda",
    expect.objectContaining({ language: "en-GB" }),
  );
  expect(recordingFor({ word: "a", audioUs: "/audio/a.mp3" }, "US")).toBe(
    "http://127.0.0.1:8000/audio/a.mp3",
  );
  expect(recordingFor({ word: "a", audioUrl: "file.mp3" }, "US")).toBe(
    undefined,
  );
});
