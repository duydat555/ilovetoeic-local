import React from "react";
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { Dimensions, Keyboard, Text, View } from "react-native";
import { act, render, screen } from "@testing-library/react-native";
import {
  KeyboardSheetAvoiding,
  keyboardOverlap,
} from "../src/components/keyboard-sheet-avoiding";

describe("keyboardOverlap", () => {
  it("is the part of the screen under the keyboard", () => {
    expect(keyboardOverlap(844, 508)).toBe(336);
    // Keyboard hidden: its top is the screen bottom.
    expect(keyboardOverlap(844, 844)).toBe(0);
    expect(keyboardOverlap(844, 900)).toBe(0);
  });
});

describe("KeyboardSheetAvoiding (iOS)", () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  const setup = async () => {
    jest.useFakeTimers();
    const handlers: Record<string, (e: unknown) => void> = {};
    jest.spyOn(Keyboard, "addListener").mockImplementation(((
      name: string,
      fn: (e: unknown) => void,
    ) => {
      handlers[name] = fn;
      return { remove: jest.fn() };
    }) as never);
    jest.spyOn(Dimensions, "get").mockReturnValue({
      width: 390,
      height: 844,
      scale: 3,
      fontScale: 1,
    });
    await render(
      <KeyboardSheetAvoiding testID="box" style={{ flex: 1 }}>
        <Text>content</Text>
      </KeyboardSheetAvoiding>,
    );
    const read = () => {
      const pad = screen.getByTestId("box-inner").props.style;
      const flat = Array.isArray(pad) ? Object.assign({}, ...pad) : pad;
      return Number(flat.paddingBottom);
    };
    return { handlers, read };
  };

  it("inside a formSheet lifts the content by the full keyboard height, whatever the sheet reports", async () => {
    // Measured on the iOS Simulator (New Architecture): a 0.85 formSheet that starts 161 pt down
    // reports measureInWindow(0, 0, 390, 683), i.e. sheet coordinates. Using that left the input
    // 161 pt under the keyboard.
    const proto = (View as unknown as { prototype: Record<string, unknown> })
      .prototype;
    proto.measureInWindow = (cb: (...n: number[]) => void) =>
      cb(0, 0, 390, 683);
    const { handlers, read } = await setup();
    await act(async () => {
      handlers.keyboardWillChangeFrame({
        endCoordinates: { screenY: 508, height: 336 },
        duration: 250,
      });
      jest.advanceTimersByTime(400);
    });
    expect(read()).toBe(336);
  });

  it("drops back to zero when the keyboard hides", async () => {
    const { handlers, read } = await setup();
    await act(async () => {
      handlers.keyboardWillChangeFrame({
        endCoordinates: { screenY: 508, height: 336 },
        duration: 250,
      });
      jest.advanceTimersByTime(400);
    });
    await act(async () => {
      handlers.keyboardWillHide({ duration: 250 });
      jest.advanceTimersByTime(400);
    });
    expect(read()).toBe(0);
  });
});
