import { jest } from "@jest/globals";
// Native animation runtimes do not exist in Jest: a small hand-written stand-in
// for react-native-reanimated (hooks run, layout animations are chainable no-ops).
jest.mock("react-native-reanimated", () => {
  const React = require("react");
  const RN = require("react-native");
  const builder: any = new Proxy(function () {}, {
    get: (_t, k) => (k === "build" ? () => undefined : builder),
    apply: () => builder,
  });
  const createAnimatedComponent = (C: any) =>
    React.forwardRef(({ entering, exiting, layout, ...p }: any, ref: any) =>
      React.createElement(C, { ...p, ref }),
    );
  const sv = (v: any) => {
    const ref = {
      value: v,
      get: () => ref.value,
      set: (n: any) => void (ref.value = n),
    };
    return ref;
  };
  return {
    __esModule: true,
    default: {
      View: createAnimatedComponent(RN.View),
      Text: createAnimatedComponent(RN.Text),
      ScrollView: createAnimatedComponent(RN.ScrollView),
      Image: createAnimatedComponent(RN.Image),
      createAnimatedComponent,
    },
    createAnimatedComponent,
    useSharedValue: (v: any) => React.useRef(sv(v)).current,
    useAnimatedStyle: (f: () => any) => f(),
    useReducedMotion: () => false,
    useAnimatedProps: (f: () => any) => f(),
    useDerivedValue: (f: () => any) => ({ value: f(), get: f }),
    withTiming: (v: any) => v,
    withSpring: (v: any) => v,
    withDelay: (_d: any, v: any) => v,
    withSequence: (...v: any[]) => v[v.length - 1],
    withRepeat: (v: any) => v,
    runOnJS: (f: any) => f,
    cancelAnimation: () => undefined,
    interpolate: (x: number) => x,
    Easing: new Proxy({}, { get: () => builder }),
    FadeIn: builder,
    FadeOut: builder,
    FadeInDown: builder,
    FadeInUp: builder,
    FadeOutDown: builder,
    SlideInDown: builder,
    SlideInRight: builder,
    ZoomIn: builder,
    LinearTransition: builder,
    Layout: builder,
  };
});
jest.mock("expo-haptics", () => ({
  selectionAsync: jest.fn(async () => undefined),
  impactAsync: jest.fn(async () => undefined),
  notificationAsync: jest.fn(async () => undefined),
  ImpactFeedbackStyle: { Light: "light", Medium: "medium", Heavy: "heavy" },
  NotificationFeedbackType: {
    Success: "success",
    Warning: "warning",
    Error: "error",
  },
}));
jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));
jest.mock("expo-audio", () => ({
  useAudioPlayer: () => ({
    play: jest.fn(),
    pause: jest.fn(),
    seekTo: jest.fn(),
    replace: jest.fn(),
    remove: jest.fn(),
  }),
  useAudioPlayerStatus: () => ({
    playing: false,
    currentTime: 0,
    duration: 0,
    isLoaded: false,
  }),
  useAudioStream: () => ({
    stream: { start: jest.fn(), stop: jest.fn() },
    isStreaming: false,
  }),
  useAudioRecorder: () => ({ record: jest.fn(), stop: jest.fn() }),
  requestRecordingPermissionsAsync: jest.fn(async () => ({ granted: false })),
  setAudioModeAsync: jest.fn(async () => undefined),
  RecordingPresets: { HIGH_QUALITY: {} },
}));
