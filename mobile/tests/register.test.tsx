import { beforeEach, expect, it, jest } from "@jest/globals";
import React from "react";
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { router } from "expo-router";
import Register from "../src/app/register";

const mockRegister = jest.fn<(input: unknown) => Promise<void>>();
jest.mock("../src/core/session", () => ({
  useSession: () => ({ register: mockRegister }),
}));
jest.mock("expo-router", () => ({
  router: {
    back: jest.fn(),
    canGoBack: () => true,
    navigate: jest.fn(),
    push: jest.fn(),
    replace: jest.fn(),
  },
}));
jest.mock("../src/core/onboarding", () => ({
  markWelcomeSeen: async () => undefined,
}));
jest.mock("../src/core/api", () => ({ errorMessage: (e: Error) => e.message }));

const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Register />
    </QueryClientProvider>,
  );
const fill = async (confirm = "test-only-password") => {
  await fireEvent.changeText(screen.getByLabelText("Họ tên"), "An Nguyễn");
  await fireEvent.changeText(screen.getByLabelText("Email"), "an@example.test");
  await fireEvent.changeText(
    screen.getByLabelText("Mật khẩu"),
    "test-only-password",
  );
  await fireEvent.changeText(
    screen.getByLabelText("Nhập lại mật khẩu"),
    confirm,
  );
  await fireEvent.press(screen.getByRole("button", { name: "Tạo tài khoản" }));
};
beforeEach(() => {
  mockRegister.mockReset();
  (router.replace as jest.Mock).mockClear();
});

it("signs the new learner in and opens the app without any approval notice", async () => {
  mockRegister.mockResolvedValueOnce(undefined);
  await show();
  expect(screen.queryByText(/duyệt/)).toBeNull();
  await fill();
  await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/(tabs)"));
  expect(mockRegister).toHaveBeenCalledWith({
    name: "An Nguyễn",
    email: "an@example.test",
    password: "test-only-password",
    targetScore: 750,
  });
  expect(screen.queryByText(/duyệt|chờ/)).toBeNull();
});

it("keeps validation and shows server errors without navigating", async () => {
  await show();
  await fill("khac");
  expect(await screen.findByText("Mật khẩu nhập lại chưa khớp.")).toBeTruthy();
  expect(mockRegister).not.toHaveBeenCalled();
  mockRegister.mockRejectedValueOnce(new Error("Email đã được sử dụng."));
  await fireEvent.changeText(
    screen.getByLabelText("Nhập lại mật khẩu"),
    "test-only-password",
  );
  await fireEvent.press(screen.getByRole("button", { name: "Tạo tài khoản" }));
  expect(await screen.findByText("Email đã được sử dụng.")).toBeTruthy();
  expect(router.replace).not.toHaveBeenCalled();
});
