import fs from "node:fs";
import path from "node:path";
import React from "react";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import {
  guardedBackOptions,
  GuardedBack,
} from "../src/components/guarded-back";

let mockCanGoBack = true;
jest.mock("expo-router", () => ({
  router: {
    back: jest.fn(),
    replace: jest.fn(),
    canGoBack: () => mockCanGoBack,
  },
}));
const router = () =>
  (jest.requireMock("expo-router") as { router: Record<string, jest.Mock> })
    .router;

beforeEach(() => {
  mockCanGoBack = true;
  router().back.mockClear();
  router().replace.mockClear();
});

describe("nút Quay lại của màn có hộp thoại xác nhận", () => {
  it("goes back from JS, or to the tabs when there is no history", async () => {
    await render(<GuardedBack />);
    await fireEvent.press(screen.getByRole("button", { name: "Quay lại" }));
    expect(router().back).toHaveBeenCalledTimes(1);
    mockCanGoBack = false;
    await fireEvent.press(screen.getByRole("button", { name: "Quay lại" }));
    expect(router().replace).toHaveBeenCalledWith("/(tabs)");
  });
  it("hides the native back button and turns the swipe off only while guarded", () => {
    const on = guardedBackOptions(true);
    expect(on.headerBackVisible).toBe(false);
    expect(on.gestureEnabled).toBe(false);
    expect(typeof on.headerLeft).toBe("function");
    expect(guardedBackOptions(false).gestureEnabled).toBe(true);
  });
});

/**
 * A native iOS back button that JS refuses ("Học tiếp") leaves the navigation
 * bar blank. Every screen that blocks leaving must use the JS back button
 * (or hide the native header altogether).
 */
describe("mọi màn chặn thoát đều dùng nút Quay lại an toàn", () => {
  const dir = path.join(__dirname, "../src/app");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".tsx"));
  const guarded = files.filter((f) =>
    fs.readFileSync(path.join(dir, f), "utf8").includes("usePreventRemove("),
  );
  it("finds the screens that block leaving", () => {
    expect(guarded).toEqual(
      expect.arrayContaining(["practice-runner.tsx", "exam.tsx"]),
    );
  });
  it.each(guarded)("%s", (file) => {
    const src = fs.readFileSync(path.join(dir, file), "utf8");
    expect(
      src.includes("guardedBackOptions(") || src.includes("headerShown: false"),
    ).toBe(true);
  });
});
