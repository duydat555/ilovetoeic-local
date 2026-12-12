import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import React from "react";
import { Text } from "react-native";
import { AppState } from "react-native";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import * as SecureStore from "expo-secure-store";
import { SessionProvider, useSession } from "../src/core/session";

const secure = SecureStore as unknown as {
  getItemAsync: jest.Mock<(key: string) => Promise<string | null>>;
  deleteItemAsync: jest.Mock<(key: string) => Promise<void>>;
};
type Reply = { status: number; body?: unknown } | Error;
let replies: Reply[] = [];
const calls: string[] = [];
const fetchMock = jest.fn(async (input: unknown) => {
  calls.push(String(input));
  const next = replies.shift() ?? { status: 200, body: { user: learner } };
  if (next instanceof Error) throw next;
  return new Response(JSON.stringify(next.body ?? {}), {
    status: next.status,
  });
});
const learner = { id: "u1", name: "An", email: "an@example.test" };

function Probe() {
  const { ready, user, connectionError, retry } = useSession();
  return (
    <>
      <Text>{ready ? "ready" : "loading"}</Text>
      <Text>{user ? `user:${user.name}` : "guest"}</Text>
      {!!connectionError && <Text>offline</Text>}
      <Text accessibilityRole="button" onPress={() => void retry()}>
        retry
      </Text>
    </>
  );
}
const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SessionProvider>
        <Probe />
      </SessionProvider>
    </QueryClientProvider>,
  );
const meCalls = () => calls.filter((u) => u.endsWith("/auth/me")).length;

beforeEach(() => {
  replies = [];
  calls.length = 0;
  global.fetch = fetchMock as unknown as typeof fetch;
  secure.getItemAsync.mockImplementation(async () => "saved-token");
  secure.deleteItemAsync.mockImplementation(async () => undefined);
});

describe("session revalidation (web AuthContext parity)", () => {
  it("given a saved token, when /auth/me answers 401, then the token is deleted", async () => {
    replies = [{ status: 401, body: { detail: "expired" } }];
    await show();
    expect(await screen.findByText("ready")).toBeTruthy();
    expect(screen.getByText("guest")).toBeTruthy();
    expect(screen.queryByText("offline")).toBeNull();
    expect(secure.deleteItemAsync).toHaveBeenCalled();
  });

  it("given a saved token, when the network fails, then the token is kept and retry signs in", async () => {
    replies = [new TypeError("Network request failed")];
    await show();
    expect(await screen.findByText("offline")).toBeTruthy();
    expect(screen.getByText("guest")).toBeTruthy();
    expect(secure.deleteItemAsync).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByText("retry"));
    expect(await screen.findByText("user:An")).toBeTruthy();
    expect(screen.queryByText("offline")).toBeNull();
    expect(secure.deleteItemAsync).not.toHaveBeenCalled();
  });

  it("given a server error, then the token is kept", async () => {
    replies = [{ status: 502, body: {} }];
    await show();
    expect(await screen.findByText("offline")).toBeTruthy();
    expect(secure.deleteItemAsync).not.toHaveBeenCalled();
  });

  it("when the app becomes active again, then /auth/me is re-checked", async () => {
    await show();
    expect(await screen.findByText("user:An")).toBeTruthy();
    expect(meCalls()).toBe(1);
    const listeners = (
      AppState.addEventListener as unknown as jest.Mock
    ).mock.calls.map((c) => c[1] as (s: string) => void);
    await act(async () => {
      listeners.forEach((l) => l("background"));
      listeners.forEach((l) => l("active"));
    });
    await waitFor(() => expect(meCalls()).toBe(2));

    // A 401 on return signs the learner out.
    replies = [{ status: 401, body: {} }];
    await act(async () => {
      listeners.forEach((l) => l("background"));
      listeners.forEach((l) => l("active"));
    });
    expect(await screen.findByText("guest")).toBeTruthy();
    expect(secure.deleteItemAsync).toHaveBeenCalled();
  });

  it("given no saved token, then /auth/me is never called", async () => {
    secure.getItemAsync.mockImplementation(async () => null);
    await show();
    expect(await screen.findByText("ready")).toBeTruthy();
    expect(meCalls()).toBe(0);
  });
});

describe("register", () => {
  it("given a successful registration, then the token is stored and the user is signed in", async () => {
    secure.getItemAsync.mockImplementation(async () => null);
    const setItem = SecureStore as unknown as {
      setItemAsync: jest.Mock<(k: string, v: string) => Promise<void>>;
    };
    setItem.setItemAsync.mockClear();
    replies = [
      {
        status: 200,
        body: {
          token: "new-token",
          user: { ...learner, approvalStatus: "approved" },
        },
      },
    ];
    let signUp: ReturnType<typeof useSession>["register"] | undefined;
    function Grab() {
      signUp = useSession().register;
      return null;
    }
    await render(
      <QueryClientProvider client={new QueryClient()}>
        <SessionProvider>
          <Probe />
          <Grab />
        </SessionProvider>
      </QueryClientProvider>,
    );
    expect(await screen.findByText("guest")).toBeTruthy();
    await act(async () => {
      await signUp!({
        name: "An",
        email: "an@example.test",
        password: "test-only-password",
        targetScore: 750,
      });
    });
    expect(await screen.findByText("user:An")).toBeTruthy();
    expect(calls.some((u) => u.endsWith("/auth/register"))).toBe(true);
    expect(setItem.setItemAsync).toHaveBeenCalledWith(
      expect.any(String),
      "new-token",
    );
  });
});
