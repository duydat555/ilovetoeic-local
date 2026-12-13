import React from "react";
import { expect, it, jest } from "@jest/globals";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react-native";
import { router } from "expo-router";
import { TopicForm } from "../src/app/vocabulary-topic";
import type { PersonalTopic } from "../src/services/vocabulary-topics";
import type { SavedWord } from "../src/services/vocabulary";
const mockSave = jest.fn<(topic: PersonalTopic) => Promise<unknown>>();
jest.mock("../src/services/vocabulary-topics", () => ({
  saveTopic: (p: PersonalTopic) => mockSave(p),
}));
jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: { id: "learner" } }),
}));
jest.mock("expo-router", () => ({ router: { back: jest.fn() } }));
it("retains the draft and stable topic ID after a failed save", async () => {
  mockSave
    .mockRejectedValueOnce(new Error("Không lưu được"))
    .mockResolvedValueOnce({ success: true });
  await render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: {
            queries: { gcTime: Infinity, retry: false },
            mutations: { gcTime: Infinity },
          },
        })
      }
    >
      <TopicForm words={[]} />
    </QueryClientProvider>,
  );
  expect(
    screen.getByRole("button", { name: "Tạo chủ đề" }).props.accessibilityState
      .disabled,
  ).toBe(true);
  await fireEvent.changeText(screen.getByLabelText("Tên chủ đề"), "Công sở");
  await fireEvent.press(screen.getByRole("button", { name: "Tạo chủ đề" }));
  expect(await screen.findByText("Không lưu được")).toBeTruthy();
  expect(router.back).not.toHaveBeenCalled();
  expect(screen.getByLabelText("Tên chủ đề").props.value).toBe("Công sở");
  await fireEvent.press(screen.getByRole("button", { name: "Tạo chủ đề" }));
  await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
  expect(mockSave.mock.calls[0][0].id).toBe(mockSave.mock.calls[1][0].id);
  expect(mockSave.mock.calls[1][0].name).toBe("Công sở");
});

const word = (id: string, w: string, meaningVi: string) =>
  ({ id, word: w, meaningVi }) as unknown as SavedWord;
const mount = (words: SavedWord[]) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TopicForm words={words} />
    </QueryClientProvider>,
  );

it("picks words with checkboxes, searches, filters to the chosen and saves them", async () => {
  mockSave.mockReset();
  mockSave.mockResolvedValue({ success: true });
  await mount([
    word("w1", "budget", "ngân sách"),
    word("w2", "invoice", "hóa đơn"),
    word("w3", "deadline", "hạn chót"),
  ]);
  const box = (name: string) => screen.getByRole("checkbox", { name });
  expect(screen.getByLabelText("0 từ đã chọn")).toBeTruthy();
  await fireEvent.press(box("budget"));
  await fireEvent.press(box("deadline"));
  expect(box("budget").props.accessibilityState.checked).toBe(true);
  expect(screen.getByLabelText("2 từ đã chọn")).toBeTruthy();
  // Search by meaning.
  await fireEvent.changeText(
    screen.getByLabelText("Chọn từ trong Sổ tay"),
    "hóa đơn",
  );
  expect(screen.queryByRole("checkbox", { name: "budget" })).toBeNull();
  expect(box("invoice")).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText("Chọn từ trong Sổ tay"), "");
  await fireEvent.press(
    screen.getByRole("button", { name: "Chỉ hiện từ đã chọn" }),
  );
  expect(screen.queryByRole("checkbox", { name: "invoice" })).toBeNull();
  expect(box("deadline")).toBeTruthy();
  // Unselect one, then save.
  await fireEvent.press(box("deadline"));
  await fireEvent.changeText(screen.getByLabelText("Tên chủ đề"), "Công sở");
  await fireEvent.press(screen.getByRole("button", { name: "Tạo chủ đề" }));
  await waitFor(() => expect(mockSave).toHaveBeenCalledTimes(1));
  expect(mockSave.mock.calls[0][0].wordIds).toEqual(["w1"]);
});
it("says so when the notebook has no words yet", async () => {
  await mount([]);
  expect(screen.getByText(/Sổ tay chưa có từ nào/)).toBeTruthy();
});
