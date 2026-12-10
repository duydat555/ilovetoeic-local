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
