import { jest, it, expect } from "@jest/globals";
import React from "react";
import { fireEvent, render, screen } from "@testing-library/react-native";
import ForgotPassword from "../src/app/forgot-password";
import { ResetError } from "../src/services/password-reset";

const mockRequest =
  jest.fn<(e: string) => Promise<{ resendIn: number; expiresIn: number }>>();
const mockVerify = jest.fn<(e: string, c: string) => Promise<string>>();
const mockConfirm = jest.fn<(t: string, p: string) => Promise<void>>();
jest.mock("../src/services/password-reset", () => ({
  ...jest.requireActual<object>("../src/services/password-reset"),
  requestResetCode: (e: string) => mockRequest(e),
  verifyResetCode: (e: string, c: string) => mockVerify(e, c),
  confirmPasswordReset: (t: string, p: string) => mockConfirm(t, p),
}));
jest.mock("expo-router", () => ({
  router: { replace: jest.fn(), push: jest.fn(), back: jest.fn() },
}));

const press = (name: string) =>
  fireEvent.press(screen.getByRole("button", { name }));

it("walks through email, code and new password", async () => {
  mockRequest.mockResolvedValue({ resendIn: 60, expiresIn: 300 });
  mockVerify.mockResolvedValue("token-1");
  mockConfirm.mockResolvedValue();
  await render(<ForgotPassword />);

  await fireEvent.changeText(screen.getByLabelText("Email"), "hoc@vien.test");
  await press("Gửi mã OTP");
  expect(await screen.findByText("Nhập mã xác thực")).toBeTruthy();
  expect(mockRequest).toHaveBeenCalledWith("hoc@vien.test");

  // only digits, max six
  await fireEvent.changeText(
    screen.getByLabelText("Mã xác thực 6 số"),
    "12a3456789",
  );
  await press("Xác nhận mã");
  expect(mockVerify).toHaveBeenCalledWith("hoc@vien.test", "123456");

  expect(await screen.findByText("Đặt mật khẩu mới")).toBeTruthy();
  await fireEvent.changeText(
    screen.getByLabelText("Mật khẩu mới"),
    "matkhau-moi-1",
  );
  await fireEvent.changeText(
    screen.getByLabelText("Nhập lại mật khẩu"),
    "matkhau-moi-1",
  );
  await press("Lưu mật khẩu");
  expect(await screen.findByText("Đã đổi mật khẩu")).toBeTruthy();
  expect(mockConfirm).toHaveBeenCalledWith("token-1", "matkhau-moi-1");
});

it("shows a wrong-code error and keeps the user on the code step", async () => {
  mockRequest.mockResolvedValue({ resendIn: 60, expiresIn: 300 });
  mockVerify.mockRejectedValue(
    new ResetError("wrong-code", "Mã chưa đúng. Hãy kiểm tra lại."),
  );
  await render(<ForgotPassword />);
  await fireEvent.changeText(screen.getByLabelText("Email"), "hoc@vien.test");
  await press("Gửi mã OTP");
  await screen.findByText("Nhập mã xác thực");
  await fireEvent.changeText(
    screen.getByLabelText("Mã xác thực 6 số"),
    "000000",
  );
  await press("Xác nhận mã");
  expect(
    await screen.findByText("Mã chưa đúng. Hãy kiểm tra lại."),
  ).toBeTruthy();
  expect(screen.getByText("Nhập mã xác thực")).toBeTruthy();
});

it("rejects an invalid e-mail before calling the server", async () => {
  mockRequest.mockClear();
  await render(<ForgotPassword />);
  await fireEvent.changeText(screen.getByLabelText("Email"), "khong-hop-le");
  await press("Gửi mã OTP");
  expect(
    await screen.findByText("Hãy nhập địa chỉ email hợp lệ."),
  ).toBeTruthy();
  expect(mockRequest).not.toHaveBeenCalled();
});
