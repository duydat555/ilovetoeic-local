import React from "react";
import { describe, expect, it, jest } from "@jest/globals";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import {
  ActionButton,
  ActionMenu,
  SearchBox,
  SelectField,
} from "../src/components/actions";

describe("ActionButton", () => {
  it("uses the title as its accessible name and respects disabled", async () => {
    const onPress = jest.fn();
    const view = await render(
      <ActionButton title="Ôn tập" onPress={onPress} />,
    );
    await fireEvent.press(screen.getByRole("button", { name: "Ôn tập" }));
    expect(onPress).toHaveBeenCalledTimes(1);
    await view.rerender(
      <ActionButton title="Ôn tập" disabled onPress={onPress} />,
    );
    await fireEvent.press(screen.getByRole("button", { name: "Ôn tập" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});

describe("ActionMenu", () => {
  it("opens a list, runs the chosen action once and closes", async () => {
    jest.useFakeTimers();
    const first = jest.fn();
    const second = jest.fn();
    await render(
      <ActionMenu
        accessibilityLabel="Thao tác khác"
        items={[
          { label: "Chọn nhiều từ", onPress: first },
          { label: "Xóa chủ đề", destructive: true, onPress: second },
        ]}
      />,
    );
    expect(screen.queryByRole("button", { name: "Chọn nhiều từ" })).toBeNull();
    await fireEvent.press(
      screen.getByRole("button", { name: "Thao tác khác" }),
    );
    await fireEvent.press(screen.getByRole("button", { name: "Xóa chủ đề" }));
    await act(async () => {
      jest.runAllTimers();
    });
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
    jest.useRealTimers();
  });

  it("is disabled when it has no items", async () => {
    await render(
      <ActionMenu accessibilityLabel="Thêm từ" kind="add" items={[]} />,
    );
    expect(
      screen.getByRole("button", { name: "Thêm từ" }).props.accessibilityState,
    ).toMatchObject({ disabled: true });
  });
});

describe("SelectField", () => {
  it("shows the current option and changes value from the list", async () => {
    const onChange = jest.fn();
    await render(
      <SelectField
        label="Lọc từ"
        value="all"
        onChange={onChange}
        options={[
          { value: "all", label: "Tất cả" },
          { value: "known", label: "Đã nhớ" },
        ]}
      />,
    );
    await fireEvent.press(
      screen.getByRole("button", { name: "Lọc từ: Tất cả" }),
    );
    await fireEvent.press(screen.getByRole("button", { name: "Đã nhớ" }));
    expect(onChange).toHaveBeenCalledWith("known");
  });

  it("does not fire onChange when the same option is picked", async () => {
    const onChange = jest.fn();
    await render(
      <SelectField
        label="Lọc từ"
        value="all"
        onChange={onChange}
        options={[
          { value: "all", label: "Tất cả" },
          { value: "known", label: "Đã nhớ" },
        ]}
      />,
    );
    await fireEvent.press(
      screen.getByRole("button", { name: "Lọc từ: Tất cả" }),
    );
    await fireEvent.press(screen.getByRole("button", { name: "Tất cả" }));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("SearchBox", () => {
  it("types and clears", async () => {
    const onChange = jest.fn();
    await render(
      <SearchBox
        value="abc"
        onChangeText={onChange}
        placeholder="Tìm"
        accessibilityLabel="Tìm trong sổ tay"
      />,
    );
    await fireEvent.changeText(screen.getByLabelText("Tìm trong sổ tay"), "x");
    expect(onChange).toHaveBeenCalledWith("x");
    await fireEvent.press(
      screen.getByRole("button", { name: "Xóa nội dung tìm kiếm" }),
    );
    expect(onChange).toHaveBeenLastCalledWith("");
  });
});
