import React from "react";
import { Alert } from "react-native";
import { beforeEach, expect, it, jest } from "@jest/globals";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Notebook from "../src/app/vocabulary-notebook";
import type { SavedWord } from "../src/services/vocabulary";

const mockDelete = jest.fn<(ids: string[]) => Promise<unknown>>();
const mk = (id: string): SavedWord => ({
  id,
  word: id,
  meaningVi: `nghĩa ${id}`,
  remembered: false,
  phonetic: "",
  partOfSpeech: "",
  topicId: "ai",
  topicName: "Sổ tay",
  exampleEn: "",
  exampleVi: "",
});
jest.mock("../src/services/vocabulary", () => ({
  ...(jest.requireActual("../src/services/vocabulary") as object),
  getWords: async () => [mk("alpha"), mk("beta"), mk("gamma")],
  deleteWordsBatch: (ids: string[]) => mockDelete(ids),
}));
jest.mock("../src/services/vocabulary-topics", () => ({
  ...(jest.requireActual("../src/services/vocabulary-topics") as object),
  getTopics: async () => [],
}));
jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: { id: "learner" }, ready: true }),
}));
jest.mock("../src/core/features", () => ({
  useFeatureFlags: () => ({
    loading: false,
    error: null,
    allowed: () => true,
    refetch: jest.fn(),
  }),
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
  SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("expo-router", () => {
  const Noop = ({ children }: { children?: React.ReactNode }) => (
    <>{children}</>
  );
  return {
    router: {
      push: jest.fn(),
      back: jest.fn(),
      replace: jest.fn(),
      canGoBack: () => true,
    },
    Stack: Object.assign(Noop, { Screen: Noop }),
    useLocalSearchParams: () => ({}),
  };
});

const open = async () => {
  await render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <Notebook />
    </QueryClientProvider>,
  );
  // "Chọn nhiều từ" lives in the "Thao tác khác" menu.
  await fireEvent.press(
    await screen.findByRole("button", { name: "Thao tác khác" }),
  );
  await fireEvent.press(
    await screen.findByRole("button", { name: "Chọn nhiều từ" }),
  );
  await screen.findByRole("button", { name: "Thoát chế độ chọn" });
};
beforeEach(() => {
  mockDelete.mockReset();
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
});
it("asks before deleting the selected words", async () => {
  mockDelete.mockResolvedValue({});
  await open();
  await fireEvent.press(screen.getByRole("button", { name: /alpha/ }));
  await fireEvent.press(screen.getByRole("button", { name: /gamma/ }));
  await fireEvent.press(
    screen.getByRole("button", { name: "Xóa 2 từ đã chọn" }),
  );
  expect(Alert.alert).toHaveBeenCalledWith(
    "Xóa 2 từ?",
    expect.any(String),
    expect.any(Array),
  );
  expect(mockDelete).not.toHaveBeenCalled();
  const buttons = (Alert.alert as jest.Mock).mock.calls[0][2] as {
    text: string;
    onPress?: () => void;
  }[];
  await act(async () => {
    buttons.find((b) => b.text === "Xóa từ")!.onPress!();
  });
  await waitFor(() =>
    expect(mockDelete).toHaveBeenCalledWith(["alpha", "gamma"]),
  );
  // Selection mode ends after a successful delete.
  expect(
    await screen.findByRole("button", { name: "Thao tác khác" }),
  ).toBeTruthy();
  expect(
    screen.queryByRole("button", { name: "Thoát chế độ chọn" }),
  ).toBeNull();
});

it("keeps the selection when deleting fails", async () => {
  mockDelete.mockRejectedValue(new Error("Mất kết nối"));
  await open();
  await fireEvent.press(screen.getByRole("button", { name: /beta/ }));
  await fireEvent.press(
    screen.getByRole("button", { name: "Xóa 1 từ đã chọn" }),
  );
  const buttons = (Alert.alert as jest.Mock).mock.calls[0][2] as {
    text: string;
    onPress?: () => void;
  }[];
  await act(async () => {
    buttons.find((b) => b.text === "Xóa từ")!.onPress!();
  });
  expect(await screen.findByText("Mất kết nối")).toBeTruthy();
  expect(screen.getByRole("button", { name: "Xóa 1 từ đã chọn" })).toBeTruthy();
  expect(screen.getByText("beta")).toBeTruthy();
});
