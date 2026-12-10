import { jest, it, expect } from "@jest/globals";
import React from "react";
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import Login from "../src/app/login";
const mockLogin = jest.fn<(...args: string[]) => Promise<void>>();
jest.mock("../src/core/session", () => ({
  useSession: () => ({ login: mockLogin }),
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
it("validates email before sending credentials", async () => {
  await render(<Login />);
  await fireEvent.changeText(screen.getByLabelText("Email"), "bad-email");
  await fireEvent.changeText(
    screen.getByLabelText("Mật khẩu"),
    "test-only-password",
  );
  await fireEvent.press(screen.getByRole("button", { name: "Đăng nhập" }));
  expect(
    await screen.findByText("Hãy nhập địa chỉ email hợp lệ."),
  ).toBeTruthy();
  expect(mockLogin).not.toHaveBeenCalled();
});
it("shows a failed login without navigating away", async () => {
  mockLogin.mockRejectedValueOnce(
    new Error("Email hoặc mật khẩu không chính xác."),
  );
  await render(<Login />);
  await fireEvent.changeText(
    screen.getByLabelText("Email"),
    "learner@example.test",
  );
  await fireEvent.changeText(
    screen.getByLabelText("Mật khẩu"),
    "test-only-password",
  );
  await fireEvent.press(screen.getByRole("button", { name: "Đăng nhập" }));
  expect(
    await screen.findByText("Email hoặc mật khẩu không chính xác."),
  ).toBeTruthy();
});
it("lets the password be revealed", async () => {
  await render(<Login />);
  expect(screen.getByLabelText("Mật khẩu").props.secureTextEntry).toBe(true);
  await fireEvent.press(screen.getByLabelText("Hiện mật khẩu"));
  expect(screen.getByLabelText("Mật khẩu").props.secureTextEntry).toBe(false);
});
