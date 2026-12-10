import React from "react";
import { BackHandler } from "react-native";
import { beforeEach, expect, it, jest } from "@jest/globals";
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import RankingIdentity from "../src/app/ranking-identity";

type Init = { method?: string; body?: string };
const mockApi = jest.fn<(path: string, init?: Init) => Promise<unknown>>();
const mockRefresh = jest.fn<() => Promise<void>>();
const mockBack = jest.fn();
let mockUser: Record<string, unknown> | null = null;
jest.mock("../src/core/api", () => ({
  api: (path: string, init?: Init) => mockApi(path, init),
  errorMessage: (e: Error) => e.message,
}));
jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: mockUser, ready: true, refresh: mockRefresh }),
}));
jest.mock("react-native-safe-area-context", () => ({
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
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
    router: {
      back: () => mockBack(),
      canGoBack: () => true,
      replace: jest.fn(),
      push: jest.fn(),
    },
    Stack: Object.assign(Noop, { Screen: Noop }),
    usePathname: () => "/ranking-identity",
  };
});

beforeEach(() => {
  mockApi.mockReset();
  mockApi.mockResolvedValue({ user: {} });
  mockRefresh.mockReset();
  mockRefresh.mockResolvedValue(undefined);
  mockBack.mockReset();
  mockUser = {
    id: "u1",
    role: "student",
    name: "An",
    hasValidRankingName: false,
    familyMiddleName: "Nguyễn",
  };
});
const sentBody = () =>
  JSON.parse(
    mockApi.mock.calls.find((c) => c[0] === "/auth/ranking-identity")![1]!
      .body!,
  );

it("rejects a name without the cohort syntax and sends nothing", async () => {
  await render(<RankingIdentity />);
  await fireEvent.changeText(screen.getByLabelText("Tên và khóa"), "Dat K38");
  await fireEvent.press(screen.getByText("Lưu và tiếp tục"));
  expect(
    await screen.findByText(
      "Tên phải đúng cú pháp Tên_Ksốkhóa, ví dụ: Đạt_K38.",
    ),
  ).toBeTruthy();
  expect(mockApi).not.toHaveBeenCalled();
});

it("saves a valid name, refreshes the session and leaves", async () => {
  await render(<RankingIdentity />);
  await fireEvent.changeText(screen.getByLabelText("Tên và khóa"), "Đạt_K38");
  await fireEvent.press(screen.getByText("Lưu và tiếp tục"));
  await waitFor(() => expect(mockBack).toHaveBeenCalled());
  expect(sentBody()).toEqual({
    name: "Đạt_K38",
    family_middle_name: "Nguyễn",
  });
  expect(mockRefresh).toHaveBeenCalled();
});

it("shows the server message and stays when saving fails", async () => {
  mockApi.mockRejectedValue(new Error("Tên này đã được dùng."));
  await render(<RankingIdentity />);
  await fireEvent.changeText(screen.getByLabelText("Tên và khóa"), "Đạt_K38");
  await fireEvent.press(screen.getByText("Lưu và tiếp tục"));
  expect(await screen.findByText("Tên này đã được dùng.")).toBeTruthy();
  expect(mockBack).not.toHaveBeenCalled();
});

it("only retries the profile reload once the name is stored", async () => {
  mockRefresh.mockRejectedValueOnce(new Error("Mất kết nối."));
  await render(<RankingIdentity />);
  await fireEvent.changeText(screen.getByLabelText("Tên và khóa"), "Đạt_K38");
  await fireEvent.press(screen.getByText("Lưu và tiếp tục"));
  await fireEvent.press(await screen.findByText("Tải lại hồ sơ"));
  await waitFor(() => expect(mockBack).toHaveBeenCalled());
  expect(
    mockApi.mock.calls.filter((c) => c[0] === "/auth/ranking-identity"),
  ).toHaveLength(1);
});

it("blocks the Android back button while the name is required", async () => {
  const add = jest.spyOn(BackHandler, "addEventListener");
  await render(<RankingIdentity />);
  expect(add).toHaveBeenCalledWith("hardwareBackPress", expect.any(Function));
  const handler = add.mock.calls[0][1] as () => boolean;
  expect(handler()).toBe(true);
  add.mockRestore();
});

it("offers a close button when the name is already valid", async () => {
  mockUser = {
    id: "u1",
    role: "student",
    name: "An_K1",
    hasValidRankingName: true,
  };
  await render(<RankingIdentity />);
  expect(screen.getByText("Đóng")).toBeTruthy();
  expect(screen.getByDisplayValue("An_K1")).toBeTruthy();
});
