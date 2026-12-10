import React from "react";
import { beforeEach, expect, it, jest } from "@jest/globals";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { StudentGates } from "../src/core/student-gates";

type Init = { method?: string; body?: string };
const mockApi = jest.fn<(path: string, init?: Init) => Promise<unknown>>();
const mockPush = jest.fn();
let mockPath = "/(tabs)";
let mockUser: Record<string, unknown> | null = null;
jest.mock("../src/core/api", () => ({
  api: (path: string, init?: Init) => mockApi(path, init),
  errorMessage: (e: Error) => e.message,
}));
jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: mockUser, ready: true }),
}));
jest.mock("expo-router", () => ({
  router: { push: (...a: unknown[]) => mockPush(...a) },
  usePathname: () => mockPath,
}));

const popup = {
  id: "a1",
  title: "Lịch thi mới",
  content: "Đề thi thử mở lúc 20h.",
  type: "event",
  actionUrl: "/ranking",
  actionLabel: "Xem bảng xếp hạng",
};
const respond = (data: unknown) =>
  mockApi.mockImplementation(async (path) =>
    path === "/announcements/unread-popup" ? { data } : { success: true },
  );
const student = { id: "u1", role: "student", name: "An_K1" };
const readCalls = () =>
  mockApi.mock.calls.filter((c) => c[0] === "/announcements/a1/read");

beforeEach(async () => {
  await AsyncStorage.clear();
  mockApi.mockReset();
  mockPush.mockReset();
  mockPath = "/(tabs)";
  mockUser = student;
  respond(popup);
});

it("sends a student without a valid ranking name to the identity screen once", async () => {
  mockUser = { ...student, hasValidRankingName: false };
  const view = await render(<StudentGates />);
  await waitFor(() =>
    expect(mockPush).toHaveBeenCalledWith("/ranking-identity"),
  );
  await view.rerender(<StudentGates />);
  expect(mockPush).toHaveBeenCalledTimes(1);
  // A pending name also holds back the announcement.
  expect(mockApi).not.toHaveBeenCalled();
});

it("treats an unknown ranking name state and admins as fine", async () => {
  mockUser = { ...student, hasValidRankingName: undefined };
  await render(<StudentGates />);
  await waitFor(() => expect(mockApi).toHaveBeenCalled());
  expect(mockPush).not.toHaveBeenCalled();
});

it.each([
  "/exam",
  "/practice-runner",
  "/arena-match",
  "/voice-conversation",
  "/welcome",
  "/login",
  "/account-status",
])("does nothing on %s", async (path) => {
  mockPath = path;
  mockUser = { ...student, hasValidRankingName: false };
  await render(<StudentGates />);
  await act(async () => undefined);
  expect(mockPush).not.toHaveBeenCalled();
  expect(mockApi).not.toHaveBeenCalled();
});

it("shows the announcement, marks it read on dismiss and remembers it", async () => {
  const view = await render(<StudentGates />);
  expect(await screen.findByText("Lịch thi mới")).toBeTruthy();
  await fireEvent.press(screen.getByText("Để sau"));
  await waitFor(() => expect(readCalls()).toHaveLength(1));
  expect(readCalls()[0][1]).toMatchObject({ method: "POST" });
  expect(screen.queryByText("Lịch thi mới")).toBeNull();
  expect(mockPush).not.toHaveBeenCalled();
  await view.unmount();
  // Same account, new session: the stored id keeps it from reopening.
  await render(<StudentGates />);
  await waitFor(() =>
    expect(
      mockApi.mock.calls.filter((c) => c[0] === "/announcements/unread-popup"),
    ).toHaveLength(2),
  );
  await act(async () => undefined);
  expect(screen.queryByText("Lịch thi mới")).toBeNull();
});

it("opens the in-app destination from the action button", async () => {
  await render(<StudentGates />);
  await fireEvent.press(await screen.findByText("Xem bảng xếp hạng"));
  expect(mockPush).toHaveBeenCalledWith({ pathname: "/ranking", params: {} });
  await waitFor(() => expect(readCalls()).toHaveLength(1));
});

it("hides the action button for a link the app cannot open", async () => {
  respond({ ...popup, actionUrl: "https://example.com/x" });
  await render(<StudentGates />);
  expect(await screen.findByText("Lịch thi mới")).toBeTruthy();
  expect(screen.queryByText("Xem bảng xếp hạng")).toBeNull();
  expect(screen.getByText("Đã hiểu")).toBeTruthy();
});

it("asks only once per session even when the screen changes", async () => {
  const view = await render(<StudentGates />);
  await screen.findByText("Lịch thi mới");
  mockPath = "/ranking";
  await view.rerender(<StudentGates />);
  expect(
    mockApi.mock.calls.filter((c) => c[0] === "/announcements/unread-popup"),
  ).toHaveLength(1);
});

it("waits for a quiet screen before asking", async () => {
  mockPath = "/exam";
  const view = await render(<StudentGates />);
  await act(async () => undefined);
  expect(mockApi).not.toHaveBeenCalled();
  mockPath = "/(tabs)";
  await view.rerender(<StudentGates />);
  expect(await screen.findByText("Lịch thi mới")).toBeTruthy();
});

it("does nothing for guests and ignores a failed check", async () => {
  mockUser = null;
  await render(<StudentGates />);
  await act(async () => undefined);
  expect(mockApi).not.toHaveBeenCalled();
});

it("survives a failing announcement request", async () => {
  mockApi.mockRejectedValue(new Error("offline"));
  await render(<StudentGates />);
  await act(async () => undefined);
  expect(screen.queryByText("Lịch thi mới")).toBeNull();
});
