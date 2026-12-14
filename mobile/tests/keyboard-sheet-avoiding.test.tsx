import React from "react";
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { Keyboard, Text, View } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import {
  KeyboardSheetAvoiding,
  keyboardOverlap,
} from "../src/components/keyboard-sheet-avoiding";

describe("keyboardOverlap", () => {
  it("is how far the keyboard covers the bottom of the box, in window coordinates", () => {
    // Full-screen box (0..844), keyboard top at 520: 324 covered.
    expect(keyboardOverlap(0, 844, 520)).toBe(324);
    // A sheet starting 127 down and ending at the screen bottom: the same 324, NOT 197.
    expect(keyboardOverlap(127, 717, 520)).toBe(324);
    // Keyboard hidden (its top is the screen bottom) or below the box: nothing to avoid.
    expect(keyboardOverlap(127, 717, 844)).toBe(0);
    expect(keyboardOverlap(0, 400, 520)).toBe(0);
  });
});

describe("KeyboardSheetAvoiding (iOS)", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("pads the bottom by the real overlap measured in the window, not inside the sheet", async () => {
    jest.useFakeTimers();
    try {
      let change: ((e: unknown) => void) | undefined;
      jest.spyOn(Keyboard, "addListener").mockImplementation(((
        name: string,
        fn: (e: unknown) => void,
      ) => {
        if (name === "keyboardWillChangeFrame") change = fn;
        return { remove: jest.fn() };
      }) as never);
      await render(
        <KeyboardSheetAvoiding testID="box" style={{ flex: 1 }}>
          <Text>content</Text>
        </KeyboardSheetAvoiding>,
      );
      // A 0.85-detent sheet: its top is 127 below the top of the window.
      const proto = (View as unknown as { prototype: Record<string, unknown> })
        .prototype;
      proto.measureInWindow = (cb: (...n: number[]) => void) =>
        cb(0, 127, 390, 717);
      await act(async () => {
        change?.({
          endCoordinates: { screenY: 520, height: 324 },
          duration: 250,
        });
        jest.advanceTimersByTime(400);
      });
      const pad = screen.getByTestId("box-inner").props.style;
      const flat = Array.isArray(pad) ? Object.assign({}, ...pad) : pad;
      expect(Number(flat.paddingBottom)).toBe(324);
    } finally {
      jest.useRealTimers();
    }
  });

  it("measures again when the sheet changes height while the keyboard is up", async () => {
    jest.useFakeTimers();
    try {
      let change: ((e: unknown) => void) | undefined;
      jest.spyOn(Keyboard, "addListener").mockImplementation(((
        name: string,
        fn: (e: unknown) => void,
      ) => {
        if (name === "keyboardWillChangeFrame") change = fn;
        return { remove: jest.fn() };
      }) as never);
      await render(
        <KeyboardSheetAvoiding testID="box" style={{ flex: 1 }}>
          <Text>content</Text>
        </KeyboardSheetAvoiding>,
      );
      const proto = (View as unknown as { prototype: Record<string, unknown> })
        .prototype;
      let bottom = 700; // the sheet is still short when the keyboard starts
      proto.measureInWindow = (cb: (...n: number[]) => void) =>
        cb(0, 127, 390, bottom - 127);
      await act(async () => {
        change?.({
          endCoordinates: { screenY: 520, height: 324 },
          duration: 250,
        });
        jest.advanceTimersByTime(400);
      });
      const read = () => {
        const pad = screen.getByTestId("box-inner").props.style;
        const flat = Array.isArray(pad) ? Object.assign({}, ...pad) : pad;
        return Number(flat.paddingBottom);
      };
      expect(read()).toBe(180);
      bottom = 844; // the sheet has grown to its tallest detent
      await fireEvent(screen.getByTestId("box"), "layout", {
        nativeEvent: { layout: { x: 0, y: 127, width: 390, height: 717 } },
      });
      await act(async () => {
        jest.advanceTimersByTime(400);
      });
      expect(read()).toBe(324);
    } finally {
      jest.useRealTimers();
    }
  });
});
