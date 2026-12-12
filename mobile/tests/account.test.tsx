import React from "react";
import { beforeEach, expect, it, jest } from "@jest/globals";
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Account from "../src/app/account";
import AccountStatus from "../src/app/account-status";

type Init = { method?: string; body?: string };
const mockLaunch = jest.fn<(o: unknown) => Promise<unknown>>();
jest.mock("expo-image-picker", () => ({
  launchImageLibraryAsync: (o: unknown) => mockLaunch(o),
}));
const mockApi = jest.fn<(path: string, init?: Init) => Promise<unknown>>();
const mockRefresh = jest.fn(async () => undefined);
let mockUser: Record<string, unknown> = {};
jest.mock("../src/core/api", () => ({
  api: (path: string, init?: Init) => mockApi(path, init),
  errorMessage: (e: Error) => e.message,
}));
jest.mock("../src/core/session", () => ({
  useSession: () => ({
    user: mockUser,
    ready: true,
    refresh: mockRefresh,
    logout: jest.fn(),
  }),
}));
jest.mock("../src/core/features", () => ({
  useFeatureFlags: () => ({ allowed: () => true, loading: false }),
  featureForPath: () => undefined,
}));
jest.mock("expo-router", () => {
  const Noop = ({ children }: { children?: React.ReactNode }) => (
    <>{children}</>
  );
  return {
    router: { push: jest.fn(), replace: jest.fn() },
    Stack: Object.assign(Noop, { Screen: Noop }),
    usePathname: () => "/account",
  };
});
beforeEach(() => {
  mockLaunch.mockReset();
  mockApi.mockReset();
  mockApi.mockResolvedValue({ user: {} });
  mockUser = {
    id: "u1",
    role: "student",
    name: "Đạt_K38",
    familyMiddleName: "Nguyễn Văn",
    email: "dat@example.test",
    avatar: "data:image/png;base64,AAAA",
    targetScore: 700,
    examDate: "2027-01-10",
  };
});
const view = (node: React.ReactElement) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      {node}
    </QueryClientProvider>,
  );
const putBody = () =>
  JSON.parse(
    mockApi.mock.calls.find((c) => c[0] === "/auth/profile")![1]!.body!,
  );

it("keeps family_middle_name and the stored avatar when only the target changes", async () => {
  await view(<Account />);
  expect(screen.getByPlaceholderText("Đạt_K38")).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText("Mục tiêu TOEIC"), "800");
  await fireEvent.press(screen.getByText("Lưu hồ sơ"));
  await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
  expect(putBody()).toEqual({
    name: "Đạt_K38",
    email: "dat@example.test",
    avatar: "",
    family_middle_name: "Nguyễn Văn",
    target_score: 800,
    exam_date: "2027-01-10",
  });
});

it("sends an edited family name and a cleared exam date", async () => {
  await view(<Account />);
  await fireEvent.changeText(screen.getByLabelText("Họ và tên đệm"), "Trần");
  await fireEvent.press(screen.getByText("Bỏ ngày thi"));
  await fireEvent.press(screen.getByText("Lưu hồ sơ"));
  await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
  expect(putBody()).toMatchObject({
    family_middle_name: "Trần",
    exam_date: "",
  });
});

it("explains a frozen account", async () => {
  mockUser = { id: "u1", name: "An", isFrozen: true };
  await view(<AccountStatus />);
  expect(screen.getByText("Tài khoản đang được bảo lưu")).toBeTruthy();
  expect(screen.queryByText(/xét duyệt|phê duyệt/)).toBeNull();
});

it("shows the access end date of an expired account", async () => {
  mockUser = {
    id: "u1",
    name: "An",
    approvalStatus: "approved",
    accessExpiresAt: "2025-03-04T00:00:00",
  };
  await view(<AccountStatus />);
  expect(screen.getByText("Thời hạn học đã kết thúc")).toBeTruthy();
  expect(screen.getByText("04/03/2025")).toBeTruthy();
});

const picked = (base64: string) => ({
  canceled: false,
  assets: [{ base64, mimeType: "image/jpeg" }],
});

it("previews a library photo and saves it with every other profile field kept", async () => {
  mockLaunch.mockResolvedValue(picked("QUJD"));
  await view(<Account />);
  await fireEvent.press(screen.getByText("Đổi ảnh đại diện"));
  expect(await screen.findByText("Ảnh mới chưa được lưu.")).toBeTruthy();
  expect(mockLaunch).toHaveBeenCalledWith(
    expect.objectContaining({
      allowsEditing: true,
      aspect: [1, 1],
      mediaTypes: ["images"],
    }),
  );
  await fireEvent.press(screen.getByText("Lưu ảnh đại diện"));
  await waitFor(() => expect(mockRefresh).toHaveBeenCalled());
  expect(putBody()).toEqual({
    name: "Đạt_K38",
    email: "dat@example.test",
    avatar: "data:image/jpeg;base64,QUJD",
    family_middle_name: "Nguyễn Văn",
    target_score: 700,
    exam_date: "2027-01-10",
  });
});

it("keeps the chosen photo for a retry when saving the avatar fails", async () => {
  mockLaunch.mockResolvedValue(picked("QUJD"));
  mockApi.mockRejectedValueOnce(new Error("Mất kết nối."));
  await view(<Account />);
  await fireEvent.press(screen.getByText("Đổi ảnh đại diện"));
  await fireEvent.press(await screen.findByText("Lưu ảnh đại diện"));
  expect(await screen.findByText("Mất kết nối.")).toBeTruthy();
  expect(mockRefresh).not.toHaveBeenCalled();
  expect(screen.getByText("Lưu ảnh đại diện")).toBeTruthy();
});

it("changes nothing when the photo picker is cancelled", async () => {
  mockLaunch.mockResolvedValue({ canceled: true, assets: null });
  await view(<Account />);
  await fireEvent.press(screen.getByText("Đổi ảnh đại diện"));
  await waitFor(() => expect(mockLaunch).toHaveBeenCalled());
  expect(screen.queryByText("Lưu ảnh đại diện")).toBeNull();
  expect(mockApi).not.toHaveBeenCalled();
});

it("refuses a photo that is too large", async () => {
  mockLaunch.mockResolvedValue(picked("A".repeat(5_000_000)));
  await view(<Account />);
  await fireEvent.press(screen.getByText("Đổi ảnh đại diện"));
  expect(
    await screen.findByText("Ảnh quá lớn. Hãy chọn ảnh nhỏ hơn."),
  ).toBeTruthy();
  expect(screen.queryByText("Lưu ảnh đại diện")).toBeNull();
});
