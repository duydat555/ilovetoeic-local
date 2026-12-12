import React from "react";
import { describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { ToggleRow } from "../src/components/toggle";

describe("ToggleRow", () => {
  it("exposes a named switch with its checked state and flips it on press", async () => {
    const onChange = jest.fn();
    await render(
      <ToggleRow
        label="Đã nhớ từ này"
        value={false}
        onValueChange={onChange}
      />,
    );
    const row = screen.getByRole("switch", { name: "Đã nhớ từ này" });
    expect(row.props.accessibilityState).toMatchObject({ checked: false });
    await fireEvent.press(row);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it("reports the on state and toggles back off", async () => {
    const onChange = jest.fn();
    await render(
      <ToggleRow label="Nhắc lịch học" value onValueChange={onChange} />,
    );
    const row = screen.getByRole("switch", { name: "Nhắc lịch học" });
    expect(row.props.accessibilityState).toMatchObject({ checked: true });
    await fireEvent.press(row);
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it("does nothing while disabled", async () => {
    const onChange = jest.fn();
    await render(
      <ToggleRow
        label="Khóa"
        value={false}
        disabled
        onValueChange={onChange}
      />,
    );
    await fireEvent.press(screen.getByRole("switch", { name: "Khóa" }));
    expect(onChange).not.toHaveBeenCalled();
  });
});
