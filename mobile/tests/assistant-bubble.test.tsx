import React from "react";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { Animated } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";

const state = {
  user: { id: "u1" } as { id: string } | null,
  allowed: true,
  loading: false,
  path: "/",
};
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), back: jest.fn() },
  usePathname: () => state.path,
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }),
}));
jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: state.user, ready: true }),
}));
jest.mock("../src/core/features", () => ({
  useFeatureFlags: () => ({
    allowed: () => state.allowed,
    loading: state.loading,
  }),
}));

import {
  AssistantBubble,
  bubbleHidden,
} from "../src/components/assistant-bubble";

const push = (
  jest.requireMock("expo-router") as { router: { push: jest.Mock } }
).router.push;

beforeEach(() => {
  state.user = { id: "u1" };
  state.allowed = true;
  state.loading = false;
  state.path = "/";
  push.mockClear();
});

const bubble = () =>
  screen.queryByRole("button", { name: "Mở trợ lý tiếng Anh" });

describe("AssistantBubble", () => {
  it("opens the assistant with one tap", async () => {
    await render(<AssistantBubble />);
    await fireEvent.press(bubble()!);
    expect(push).toHaveBeenCalledWith("/assistant");
  });

  it("is hidden for guests, without the feature, and while flags load", async () => {
    state.user = null;
    const view = await render(<AssistantBubble />);
    expect(bubble()).toBeNull();
    state.user = { id: "u1" };
    state.allowed = false;
    await view.rerender(<AssistantBubble />);
    expect(bubble()).toBeNull();
    state.allowed = true;
    state.loading = true;
    await view.rerender(<AssistantBubble />);
    expect(bubble()).toBeNull();
  });

  it.each([
    "/assistant",
    "/exam",
    "/practice-runner",
    "/arena-match",
    "/voice-conversation",
    "/listening-lesson",
    "/word",
    "/login",
    "/welcome",
  ])("stays out of the way on %s", async (path) => {
    state.path = path;
    await render(<AssistantBubble />);
    expect(bubble()).toBeNull();
    expect(bubbleHidden(path)).toBe(true);
  });

  it.each(["/", "/practice", "/vocabulary-notebook", "/grammar"])(
    "shows on %s",
    async (path) => {
      state.path = path;
      await render(<AssistantBubble />);
      expect(bubble()).not.toBeNull();
    },
  );
});

describe("AssistantBubble motion", () => {
  const timings = () =>
    (
      jest.spyOn(Animated, "timing") as unknown as jest.Mock<
        (v: unknown, c: { toValue: number; duration: number }) => unknown
      >
    ).mockImplementation(
      () => ({ start: jest.fn(), stop: jest.fn() }) as never,
    );

  it("glides off the tab-bar lift (animated, not a jump) when the route changes", async () => {
    state.path = "/";
    const view = await render(<AssistantBubble />);
    const spy = timings();
    spy.mockClear();
    state.path = "/history";
    await view.rerender(<AssistantBubble />);
    const calls = spy.mock.calls.map(([, c]) => c);
    expect(calls).toContainEqual(
      expect.objectContaining({ toValue: -0, duration: 240 }),
    );
    // Still the very same bubble, never unmounted and remounted.
    expect(screen.getByTestId("assistant-bubble")).toBeTruthy();
  });

  it("fades out, rather than vanishing, on a screen that hides it", async () => {
    state.path = "/";
    const view = await render(<AssistantBubble />);
    const spy = timings();
    spy.mockClear();
    state.path = "/exam";
    await view.rerender(<AssistantBubble />);
    const el = screen.getByTestId("assistant-bubble", { hidden: true });
    expect(el).toBeTruthy(); // still mounted so it can fade
    expect(el.props.pointerEvents).toBe("none");
    expect(spy.mock.calls.map(([, c]) => c)).toContainEqual(
      expect.objectContaining({ toValue: 0, duration: 240 }),
    );
  });
});
