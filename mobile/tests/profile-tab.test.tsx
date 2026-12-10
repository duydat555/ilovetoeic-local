import React from "react";
import { beforeEach, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import Profile from "../src/app/(tabs)/profile";

let mockAiVoice = true;
jest.mock("../src/core/session", () => ({
  useSession: () => ({
    user: { id: "u1", name: "An", email: "an@example.test", targetScore: 700 },
    ready: true,
    logout: jest.fn(),
  }),
}));
jest.mock("../src/core/features", () => ({
  useFeatureFlags: () => ({
    allowed: (key: string) => key !== "ai_voice" || mockAiVoice,
    loading: false,
    error: null,
    refetch: jest.fn(),
  }),
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }),
  SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("expo-router", () => {
  const Noop = ({ children }: { children?: React.ReactNode }) => (
    <>{children}</>
  );
  return {
    router: { push: jest.fn(), navigate: jest.fn() },
    Stack: Object.assign(Noop, { Screen: Noop }),
    Link: Noop,
    usePathname: () => "/profile",
    useFocusEffect: () => undefined,
    useRouter: () => ({ push: jest.fn() }),
  };
});
jest.mock("@tanstack/react-query", () => ({
  useQuery: () => ({ data: undefined, isPending: false, refetch: jest.fn() }),
  useQueryClient: () => ({ invalidateQueries: jest.fn() }),
}));
beforeEach(() => {
  mockAiVoice = true;
});

it("opens the assistant from the profile extras when ai_voice is on", async () => {
  await render(<Profile />);
  await fireEvent.press(screen.getByText("Trợ lý tiếng Anh"));
  expect(router.push).toHaveBeenCalledWith("/assistant");
});

it("hides the assistant when the ai_voice flag is off", async () => {
  mockAiVoice = false;
  await render(<Profile />);
  expect(screen.queryByText("Trợ lý tiếng Anh")).toBeNull();
  expect(screen.queryByText("Thời khóa biểu")).toBeNull();
});
