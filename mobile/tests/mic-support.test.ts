import { afterEach, expect, it, jest } from "@jest/globals";

let mockIsDevice: boolean | undefined = true;
jest.mock("expo-device", () => ({
  get isDevice() {
    return mockIsDevice;
  },
}));
jest.mock("expo-audio", () => ({
  useAudioStream: () => ({ stream: { start: jest.fn(), stop: jest.fn() } }),
  requestRecordingPermissionsAsync: jest.fn(async () => ({ granted: true })),
  setAudioModeAsync: jest.fn(async () => undefined),
}));
import { micBlockedReason, SIMULATOR_NO_MIC } from "../src/audio/mic-support";

afterEach(() => {
  mockIsDevice = true;
});

it("blocks capture only on the iOS Simulator", () => {
  expect(micBlockedReason()).toBeNull();
  mockIsDevice = false;
  expect(micBlockedReason()).toBe(SIMULATOR_NO_MIC);
});

it("a missing Device value is treated as a real phone", () => {
  mockIsDevice = undefined;
  expect(micBlockedReason()).toBeNull();
});
