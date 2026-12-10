import React from "react";
import { it, expect, jest } from "@jest/globals";
import { Alert } from "react-native";
import {
  render,
  screen,
  fireEvent,
  waitFor,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Quiz } from "../src/app/vocabulary-quiz";
import type { SavedWord } from "../src/services/vocabulary";
const mockMark = jest.fn<(word: SavedWord, known: boolean) => Promise<void>>();
jest.mock("../src/services/vocabulary", () => ({
  markWord: (word: SavedWord, known: boolean) => mockMark(word, known),
}));
jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: { id: "learner" } }),
}));
jest.mock("expo-speech", () => ({ stop: jest.fn(), speak: jest.fn() }));
jest.mock("expo-router", () => ({
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn() },
}));
const word: SavedWord = {
  id: "one",
  word: "invoice",
  meaningVi: "hóa đơn",
  remembered: false,
  phonetic: "",
  partOfSpeech: "noun",
  topicId: "ai",
  topicName: "Sổ tay",
  exampleEn: "",
  exampleVi: "",
};
it("retains the answered card when save fails, retries and then shows results", async () => {
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
  mockMark
    .mockRejectedValueOnce(new Error("Mất kết nối"))
    .mockResolvedValueOnce(undefined);
  await render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { gcTime: Infinity, retry: false } },
        })
      }
    >
      <Quiz pool={[word]} mode="typing" count={10} reviewOnly />
    </QueryClientProvider>,
  );
  await fireEvent.changeText(
    screen.getByLabelText("Câu trả lời của bạn"),
    " INVOICE ",
  );
  await fireEvent.press(screen.getByRole("button", { name: "Kiểm tra" }));
  expect(screen.getByText("Chính xác!")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Xem kết quả" }));
  await waitFor(() =>
    expect(Alert.alert).toHaveBeenCalledWith(
      "Chưa lưu được lượt ôn",
      "Mất kết nối",
    ),
  );
  expect(screen.queryByText("Hoàn thành lượt luyện")).toBeNull();
  await fireEvent.press(screen.getByRole("button", { name: "Xem kết quả" }));
  expect(await screen.findByText("Hoàn thành lượt luyện")).toBeTruthy();
  expect(mockMark).toHaveBeenCalledTimes(2);
  expect(mockMark).toHaveBeenLastCalledWith(word, true);
});

const renderQuiz = (props: React.ComponentProps<typeof Quiz>) =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { gcTime: Infinity, retry: false } },
        })
      }
    >
      <Quiz {...props} />
    </QueryClientProvider>,
  );
const other = (id: string, meaningVi: string): SavedWord => ({
  ...word,
  id,
  word: id,
  meaningVi,
});

it("scramble: rebuilds the word from tiles and saves as remembered", async () => {
  mockMark.mockResolvedValue(undefined);
  const w = { ...word, word: "deal", id: "deal" };
  await renderQuiz({
    pool: [w],
    mode: "scramble",
    count: 5,
    reviewOnly: false,
  });
  expect(screen.getByRole("button", { name: "Kiểm tra" })).toBeDisabled();
  for (const c of ["d", "e", "a", "l"])
    await fireEvent.press(screen.getAllByLabelText(`Chữ ${c}`)[0]);
  await fireEvent.press(screen.getByRole("button", { name: "Kiểm tra" }));
  expect(screen.getByText("Chính xác!")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Xem kết quả" }));
  await waitFor(() => expect(mockMark).toHaveBeenCalledWith(w, true));
});

it("guess: a hint means the word is not saved as remembered", async () => {
  mockMark.mockResolvedValue(undefined);
  await renderQuiz({
    pool: [word],
    mode: "guess",
    count: 5,
    reviewOnly: false,
  });
  await fireEvent.press(screen.getByRole("button", { name: "Thêm 1 chữ cái" }));
  await fireEvent.changeText(
    screen.getByLabelText("Câu trả lời của bạn"),
    "invoice",
  );
  await fireEvent.press(screen.getByRole("button", { name: "Kiểm tra" }));
  expect(screen.getByText("Đúng rồi, nhưng bạn đã dùng gợi ý")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Xem kết quả" }));
  await waitFor(() => expect(mockMark).toHaveBeenCalledWith(word, false));
});

it("guess: no hint and the right word is full marks", async () => {
  mockMark.mockResolvedValue(undefined);
  await renderQuiz({
    pool: [word],
    mode: "guess",
    count: 5,
    reviewOnly: false,
  });
  await fireEvent.changeText(
    screen.getByLabelText("Câu trả lời của bạn"),
    "Invoice",
  );
  await fireEvent.press(screen.getByRole("button", { name: "Kiểm tra" }));
  await fireEvent.press(screen.getByRole("button", { name: "Xem kết quả" }));
  await waitFor(() => expect(mockMark).toHaveBeenCalledWith(word, true));
});

it("cloze: only words whose example contains them, answered by choice", async () => {
  mockMark.mockResolvedValue(undefined);
  const withExample = { ...word, exampleEn: "Please pay the invoice now." };
  const pool = [
    withExample,
    other("budget", "ngân sách"),
    other("memo", "ghi nhớ"),
    other("audit", "kiểm toán"),
  ];
  await renderQuiz({ pool, mode: "cloze", count: 10, reviewOnly: false });
  expect(screen.getByText("Câu 1 / 1")).toBeTruthy();
  expect(screen.getByText("Please pay the _____ now.")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: /memo/ }));
  await fireEvent.press(screen.getByRole("button", { name: "Kiểm tra" }));
  expect(screen.getByText("Cùng ghi nhớ lại nhé")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Xem kết quả" }));
  await waitFor(() =>
    expect(mockMark).toHaveBeenCalledWith(withExample, false),
  );
});

it("recall: picks the English word for the meaning", async () => {
  mockMark.mockResolvedValue(undefined);
  const pool = [word, other("budget", "ngân sách"), other("memo", "ghi nhớ")];
  await renderQuiz({
    pool: [word],
    notebook: pool,
    mode: "recall",
    count: 1,
    reviewOnly: false,
  });
  expect(screen.getByText("hóa đơn")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: /invoice/ }));
  await fireEvent.press(screen.getByRole("button", { name: "Kiểm tra" }));
  expect(screen.getByText("Chính xác!")).toBeTruthy();
});
