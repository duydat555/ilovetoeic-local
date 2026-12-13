import React from "react";
import { afterEach, beforeEach, expect, it, jest } from "@jest/globals";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Community from "../src/app/community";

const mockApi =
  jest.fn<
    (
      path: string,
      init?: { method?: string; body?: string },
    ) => Promise<unknown>
  >();
jest.mock("../src/core/api", () => ({
  API_URL: "http://127.0.0.1:8000/api/v1",
  api: (path: string, init?: { method?: string; body?: string }) =>
    mockApi(path, init),
  errorMessage: (e: Error) => e.message,
}));
jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: { id: "me" } }),
}));
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), back: jest.fn(), canGoBack: () => true },
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

class FakeSocket {
  static last: FakeSocket | null = null;
  url: string;
  onopen: (() => void) | null = null;
  onmessage: ((e: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  close = jest.fn();
  constructor(url: string) {
    this.url = url;
    FakeSocket.last = this;
  }
  emit(payload: unknown) {
    this.onmessage?.({ data: JSON.stringify(payload) });
  }
}
const realSocket = globalThis.WebSocket;
const msg = (
  id: string,
  content: string,
  extra: Record<string, unknown> = {},
) => ({
  id,
  userId: "other",
  userName: "Lan",
  content,
  createdAt: "2026-12-05T08:00:00",
  reactions: [],
  ...extra,
});

beforeEach(() => {
  mockApi.mockReset();
  (globalThis as { WebSocket: unknown }).WebSocket = FakeSocket;
  FakeSocket.last = null;
});
afterEach(() => {
  (globalThis as { WebSocket: unknown }).WebSocket = realSocket;
});
const view = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <Community />
    </QueryClientProvider>,
  );

it("connects to the chat socket and appends a broadcast message only once", async () => {
  // The "server" keeps the broadcast message too, so the catch-up refetch
  // triggered by onopen agrees with the socket event.
  const server = [msg("1", "Chào cả nhà")];
  mockApi.mockImplementation(async () => ({ data: [...server] }));
  await view();
  expect(await screen.findByText("Chào cả nhà")).toBeTruthy();
  const socket = FakeSocket.last!;
  expect(socket.url).toBe("ws://127.0.0.1:8000/api/v1/community-chat/ws");
  server.push(msg("2", "Tin mới"));
  await act(async () => {
    socket.onopen?.();
    socket.emit({ type: "new_message", data: msg("2", "Tin mới") });
    socket.emit({ type: "new_message", data: msg("2", "Tin mới") });
  });
  // React Query notifies subscribers on a timer, so wait for the re-render.
  await screen.findByText("Tin mới");
  expect(screen.getAllByText("Tin mới")).toHaveLength(1);
  server.shift();
  await act(async () => {
    socket.emit({ type: "delete_message", messageId: "1" });
  });
  await waitFor(() => expect(screen.queryByText("Chào cả nhà")).toBeNull());
});

it("shows the learner's own reaction (userReacted) and keeps it on broadcasts", async () => {
  mockApi.mockResolvedValue({
    data: [
      msg("1", "Hello", {
        reactions: [{ emoji: "👍", count: 2, userReacted: true }],
      }),
    ],
  });
  await view();
  const pill = await screen.findByRole("button", {
    name: "👍 2, bạn đã thả",
  });
  expect(pill.props.accessibilityState?.selected).toBe(true);
  // Another learner reacts: the server's flag is about them, not us.
  await act(async () => {
    FakeSocket.last!.emit({
      type: "reaction_update",
      messageId: "1",
      reactions: [
        { emoji: "👍", count: 3, userReacted: false },
        { emoji: "🔥", count: 1, userReacted: true },
      ],
    });
  });
  expect(
    await screen.findByRole("button", { name: "👍 3, bạn đã thả" }),
  ).toBeTruthy();
  expect(screen.getByRole("button", { name: "🔥 1" })).toBeTruthy();
});

it("toggles a reaction from the six quick emojis", async () => {
  mockApi.mockImplementation(async (path) =>
    path.endsWith("/react")
      ? { data: [{ emoji: "❤️", count: 1, userReacted: true }] }
      : { data: [msg("1", "Hello")] },
  );
  await view();
  await fireEvent.press(await screen.findByText("Hello"));
  await fireEvent.press(screen.getByRole("button", { name: "Thả ❤️" }));
  await waitFor(() =>
    expect(mockApi).toHaveBeenCalledWith(
      "/community-chat/messages/1/react",
      expect.objectContaining({ body: JSON.stringify({ emoji: "❤️" }) }),
    ),
  );
  expect(
    await screen.findByRole("button", { name: "❤️ 1, bạn đã thả" }),
  ).toBeTruthy();
});

it("replies to a message from the action tray and can cancel", async () => {
  mockApi.mockResolvedValue({ data: [msg("1", "Hello")] });
  await view();
  await fireEvent.press(await screen.findByText("Hello"));
  await fireEvent.press(screen.getByRole("button", { name: "Trả lời" }));
  expect(await screen.findByText("Trả lời Lan")).toBeTruthy();
  await fireEvent.press(screen.getByRole("button", { name: "Hủy trả lời" }));
  expect(screen.queryByText("Trả lời Lan")).toBeNull();
});
