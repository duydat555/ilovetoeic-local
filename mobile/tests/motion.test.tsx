import React from "react";
import { describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import * as Haptics from "expo-haptics";
import { PressableScale } from "../src/components/motion";

describe("PressableScale", () => {
  it("fires the press handler with a light haptic", async () => {
    const onPress = jest.fn();
    await render(
      <PressableScale accessibilityRole="button" onPress={onPress}>
        <Text>Bắt đầu</Text>
      </PressableScale>,
    );
    await fireEvent.press(screen.getByRole("button", { name: "Bắt đầu" }));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
  });

  it("skips the haptic when asked and keeps the pressed style form", async () => {
    const onPress = jest.fn();
    await render(
      <PressableScale
        haptic={false}
        accessibilityRole="button"
        onPress={onPress}
        style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}
      >
        <Text>Lưu</Text>
      </PressableScale>,
    );
    const button = screen.getByRole("button", { name: "Lưu" });
    await fireEvent(button, "pressIn");
    expect(screen.getByRole("button", { name: "Lưu" }).props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ opacity: 0.5 })]),
    );
    await fireEvent(button, "pressOut");
    await fireEvent.press(button);
    expect(onPress).toHaveBeenCalled();
    expect(Haptics.selectionAsync).not.toHaveBeenCalled();
  });

  it("does not fire when disabled", async () => {
    const onPress = jest.fn();
    await render(
      <PressableScale disabled accessibilityRole="button" onPress={onPress}>
        <Text>Khóa</Text>
      </PressableScale>,
    );
    await fireEvent.press(screen.getByRole("button", { name: "Khóa" }));
    expect(onPress).not.toHaveBeenCalled();
  });
});
