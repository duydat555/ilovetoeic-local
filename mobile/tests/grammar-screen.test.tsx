import React from "react";
import { act } from "react";
import { Alert } from "react-native";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Grammar from "../src/app/grammar";
import { progressKey } from "../src/features/grammar-progress";

jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: { id: "u1" }, ready: true }),
}));
jest.mock("../src/core/features", () => ({
  useFeatureFlags: () => ({
    allowed: () => true,
    loading: false,
    error: null,
    refetch: jest.fn(),
  }),
  featureForPath: () => undefined,
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock("expo-router", () => {
  const Noop = ({ children }: { children?: React.ReactNode }) => (
    <>{children}</>
  );
  return {
    Stack: Object.assign(Noop, { Screen: Noop }),
    usePathname: () => "/grammar",
    router: {
      push: jest.fn(),
      back: jest.fn(),
      replace: jest.fn(),
      canGoBack: jest.fn(() => true),
    },
  };
});
jest.mock("../src/services/grammar", () => {
  const actual = jest.requireActual(
    "../src/services/grammar",
  ) as typeof import("../src/services/grammar");
  return {
    ...actual,
    grammarService: {
      ...actual.grammarService,
      getCatalog: async () => ({
        question_count: 600,
        mode_counts: { topic: 600, bank: 200, difficulty: 600 },
        topics: [
          {
            id: "t1",
            title_vi: "Thì",
            description_vi: "Các thì cơ bản",
            question_count: 30,
            book_question_count: 20,
            supplementary_question_count: 10,
            subtopics: [
              {
                id: "s1",
                title_vi: "Hiện tại đơn",
                question_count: 12,
                source_category: "book",
              },
              {
                id: "s2",
                title_vi: "Quá khứ đơn",
                question_count: 8,
                source_category: "book",
              },
              {
                id: "s3",
                title_vi: "Mẹo bổ sung",
                question_count: 10,
                source_category: "supplementary",
              },
            ],
          },
        ],
        banks: [
          {
            set_id: "b1",
            set_name: "ETS 2026",
            question_count: 80,
            test_count: 1,
            tests: [{ test_id: "x1", test_name: "Test 1", question_count: 80 }],
          },
        ],
        difficulties: [{ level: 2, name_vi: "Dễ", question_count: 100 }],
      }),
    },
  };
});

const router = () =>
  (
    jest.requireMock("expo-router") as {
      router: Record<string, jest.Mock>;
    }
  ).router;
const show = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <Grammar />
    </QueryClientProvider>,
  );
const wrong = (id: string) => ({
  question: {
    membership_id: `m-${id}`,
    question_id: `q-${id}`,
    source_mode: "topic",
    topic_id: "t1",
    topic_name_vi: "Thì",
    subtopic_id: "s1",
    subtopic_name_vi: "Hiện tại đơn",
    question_text: `Câu hỏi ${id}`,
    option_a: "alpha",
    option_b: "beta",
    correct_answer: "B",
  },
  selectedAnswer: "A",
  answeredAt: `2026-01-0${id}`,
});

beforeEach(async () => {
  await AsyncStorage.clear();
  Object.values(router()).forEach((f) => f.mockClear());
});

describe("Ngữ pháp TOEIC", () => {
  it("opens a topic, switches source and starts a subtopic or the whole topic", async () => {
    await show();
    expect(await screen.findByText(/600 câu hỏi/)).toBeTruthy();
    await fireEvent.press(await screen.findByLabelText(/^Thì\./));
    expect(screen.getByText("Hiện tại đơn")).toBeTruthy();
    expect(screen.queryByText("Mẹo bổ sung")).toBeNull();
    await fireEvent.press(
      screen.getByRole("button", { name: "Luyện cả chuyên đề (20 câu)" }),
    );
    expect(router().push).toHaveBeenLastCalledWith({
      pathname: "/grammar-runner",
      params: { mode: "topic", topicId: "t1", sourceCategory: "book" },
    });
    await fireEvent.press(screen.getByRole("tab", { name: "Bổ sung (10)" }));
    expect(screen.getByText("Mẹo bổ sung")).toBeTruthy();
    expect(screen.queryByText("Hiện tại đơn")).toBeNull();
    await fireEvent.press(screen.getByLabelText(/^Mẹo bổ sung\./));
    expect(router().push).toHaveBeenLastCalledWith({
      pathname: "/grammar-runner",
      params: {
        mode: "topic",
        topicId: "t1",
        sourceCategory: "supplementary",
        subtopicId: "s3",
      },
    });
    await fireEvent.press(screen.getByText("Tất cả chuyên đề"));
    expect(await screen.findByLabelText(/^Thì\./)).toBeTruthy();
  });
  it("opens a bank test and a difficulty level", async () => {
    await show();
    await fireEvent.press(await screen.findByRole("tab", { name: "Kho đề" }));
    await fireEvent.press(await screen.findByLabelText(/^ETS 2026\./));
    await fireEvent.press(screen.getByLabelText(/^Test 1\./));
    expect(router().push).toHaveBeenLastCalledWith({
      pathname: "/grammar-runner",
      params: { mode: "bank", bankSetId: "b1", testId: "x1" },
    });
    await fireEvent.press(screen.getByText("Tất cả kho đề"));
    await fireEvent.press(screen.getByRole("tab", { name: "Độ khó" }));
    await fireEvent.press(await screen.findByLabelText(/^Dễ\./));
    expect(router().push).toHaveBeenLastCalledWith({
      pathname: "/grammar-runner",
      params: { mode: "difficulty", difficultyLevel: "2" },
    });
  });
  it("back button leaves to the practice tab", async () => {
    await show();
    await fireEvent.press(await screen.findByLabelText("Quay lại Luyện tập"));
    expect(router().back).toHaveBeenCalled();
  });
  it("reviews wrong questions and clears them from the menu after confirming", async () => {
    await AsyncStorage.setItem(
      progressKey("u1"),
      JSON.stringify({
        answers: {},
        wrongAnswers: { "q-1": wrong("1"), "q-2": wrong("2") },
      }),
    );
    const alert = jest.spyOn(Alert, "alert");
    await show();
    expect(await screen.findByText("Ôn câu sai (2)")).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(/^Hiện tại đơn\./));
    expect(router().push).toHaveBeenLastCalledWith({
      pathname: "/grammar-runner",
      params: { mode: "topic", review: "topic:s1" },
    });
    await fireEvent.press(screen.getByLabelText("Tùy chọn câu sai"));
    await fireEvent.press(await screen.findByText("Xóa lịch sử câu sai"));
    await waitFor(() => expect(alert).toHaveBeenCalled());
    const buttons = alert.mock.calls[0][2] as {
      text: string;
      onPress?: () => void;
    }[];
    await act(async () => {
      buttons.find((b) => b.text === "Xóa")!.onPress!();
    });
    await waitFor(() =>
      expect(screen.queryByText("Ôn câu sai (2)")).toBeNull(),
    );
  });
});
