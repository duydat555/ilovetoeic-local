import React from "react";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { QuestionAudio } from "../src/components/question-media";

const mockPlayer = {
  play: jest.fn(),
  pause: jest.fn(),
  seekTo: jest.fn(async (_seconds: number) => undefined),
  setPlaybackRate: jest.fn(),
  volume: 0.4,
};
let mockStatus = {
  playing: false,
  currentTime: 30,
  duration: 120,
  isLoaded: true,
  didJustFinish: false,
};
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), back: jest.fn() },
}));
jest.mock("expo-audio", () => ({
  useAudioPlayer: () => mockPlayer,
  useAudioPlayerStatus: () => mockStatus,
}));

const bar = () => screen.getByLabelText("Tua bài nghe");
const layout = (width: number) =>
  fireEvent(bar(), "layout", {
    nativeEvent: { layout: { width, height: 44 } },
  });

beforeEach(async () => {
  await AsyncStorage.clear();
  Object.values(mockPlayer).forEach(
    (f) => typeof f === "function" && (f as jest.Mock).mockClear(),
  );
  mockPlayer.volume = 0.4;
  mockStatus = {
    playing: false,
    currentTime: 30,
    duration: 120,
    isLoaded: true,
    didJustFinish: false,
  };
});

describe("QuestionAudio", () => {
  it("shows the position and a seek bar that reports where the learner is", async () => {
    await render(<QuestionAudio uri="a.mp3" />);
    expect(screen.getByText("0:30 / 2:00")).toBeTruthy();
    expect(bar().props.accessibilityValue).toMatchObject({
      min: 0,
      max: 120,
      now: 30,
    });
  });

  it("jumps to the touched spot and to the released spot when dragging", async () => {
    await render(<QuestionAudio uri="a.mp3" />);
    await layout(200);
    await fireEvent(bar(), "responderGrant", {
      nativeEvent: { locationX: 50 },
    });
    await fireEvent(bar(), "responderMove", {
      nativeEvent: { locationX: 100 },
    });
    await fireEvent(bar(), "responderRelease", {
      nativeEvent: { locationX: 150 },
    });
    expect(mockPlayer.seekTo).toHaveBeenCalledTimes(1);
    expect(mockPlayer.seekTo).toHaveBeenCalledWith(90); // 75% of 120 s
  });

  it("can be adjusted 5 seconds at a time with a screen reader", async () => {
    await render(<QuestionAudio uri="a.mp3" />);
    await fireEvent(bar(), "accessibilityAction", {
      nativeEvent: { actionName: "increment" },
    });
    expect(mockPlayer.seekTo).toHaveBeenLastCalledWith(35);
    await fireEvent(bar(), "accessibilityAction", {
      nativeEvent: { actionName: "decrement" },
    });
    expect(mockPlayer.seekTo).toHaveBeenLastCalledWith(25);
  });

  it("seeks inside a clip that starts later in the file", async () => {
    mockStatus = { ...mockStatus, currentTime: 40 };
    await render(<QuestionAudio uri="a.mp3" start={30} end={50} />);
    expect(screen.getByText("0:10 / 0:20")).toBeTruthy();
    await layout(200);
    await fireEvent(bar(), "responderRelease", {
      nativeEvent: { locationX: 100 },
    });
    expect(mockPlayer.seekTo).toHaveBeenLastCalledWith(40); // 30 + half of 20 s
  });

  it("changes the speed, applies it to the player and remembers it", async () => {
    await render(<QuestionAudio uri="a.mp3" />);
    await fireEvent.press(screen.getByLabelText("Tốc độ 1.25 lần"));
    expect(mockPlayer.setPlaybackRate).toHaveBeenLastCalledWith(1.25);
    expect(
      screen.getByLabelText("Tốc độ 1.25 lần").props.accessibilityState,
    ).toMatchObject({ selected: true });
    expect(await AsyncStorage.getItem("audio_playback_rate")).toBe("1.25");
  });

  it("starts at the remembered speed", async () => {
    await AsyncStorage.setItem("audio_playback_rate", "0.75");
    await render(<QuestionAudio uri="a.mp3" />);
    await act(async () => undefined);
    expect(mockPlayer.setPlaybackRate).toHaveBeenLastCalledWith(0.75);
  });

  it("plays at full volume even if something lowered it", async () => {
    await render(<QuestionAudio uri="a.mp3" />);
    await fireEvent.press(screen.getByLabelText("Phát bài nghe"));
    expect(mockPlayer.volume).toBe(1);
    expect(mockPlayer.play).toHaveBeenCalled();
  });

  it("exam listening is locked: no speed, no seeking, always 1x", async () => {
    await AsyncStorage.setItem("audio_playback_rate", "1.25");
    await render(<QuestionAudio uri="a.mp3" locked />);
    await act(async () => undefined);
    expect(screen.queryByLabelText("Tốc độ 1.25 lần")).toBeNull();
    await layout(200);
    await fireEvent(bar(), "responderRelease", {
      nativeEvent: { locationX: 100 },
    });
    expect(mockPlayer.seekTo).not.toHaveBeenCalled();
    expect(mockPlayer.setPlaybackRate).not.toHaveBeenCalledWith(1.25);
  });
});
