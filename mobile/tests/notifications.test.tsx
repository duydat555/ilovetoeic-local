import React from "react";
import { beforeEach, expect, it, jest } from "@jest/globals";
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Notifications from "../src/app/notifications";

const mockApi =
  jest.fn<(path: string, init?: { method?: string }) => Promise<unknown>>();
jest.mock("../src/core/api", () => ({
  api: (path: string, init?: { method?: string }) => mockApi(path, init),
  errorMessage: (e: Error) => e.message,
}));
jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: { id: "u1" } }),
}));
jest.mock("expo-router", () => ({
  useFocusEffect: (cb: () => void) => require("react").useEffect(cb, [cb]),
  router: {
    push: jest.fn(),
    back: jest.fn(),
    canGoBack: () => true,
    replace: jest.fn(),
  },
}));

const item = (id: string, read: boolean) => ({
  id,
  type: "achievement",
  title: `Thông báo ${id}`,
  message: "Nội dung",
  createdAt: "2026-11-20T09:41:13Z",
  read,
  actionUrl: null,
});
beforeEach(() => {
  mockApi.mockReset();
  mockApi.mockImplementation(async (path, init) =>
    init?.method
      ? { ok: true }
      : { data: [item("a", false), item("b", true)], unreadCount: 1 },
  );
});
const view = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <Notifications />
    </QueryClientProvider>,
  );

it("lists notifications with the unread count and marks one read", async () => {
  await view();
  expect(await screen.findByText("1 chưa đọc")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Đã đọc" }));
  await waitFor(() =>
    expect(mockApi).toHaveBeenCalledWith(
      "/notifications/a/read",
      expect.objectContaining({ method: "PATCH" }),
    ),
  );
});

it("deletes and marks all as read", async () => {
  await view();
  await fireEvent.press(
    await screen.findByRole("button", { name: "Đánh dấu tất cả đã đọc" }),
  );
  await waitFor(() =>
    expect(mockApi).toHaveBeenCalledWith(
      "/notifications/read-all",
      expect.objectContaining({ method: "POST" }),
    ),
  );
  await fireEvent.press(screen.getAllByRole("button", { name: "Xóa" })[0]);
  await waitFor(() =>
    expect(mockApi).toHaveBeenCalledWith(
      "/notifications/a",
      expect.objectContaining({ method: "DELETE" }),
    ),
  );
});
