import React from "react";
import { Text } from "react-native";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import { fireEvent, render, screen } from "@testing-library/react-native";

jest.mock("expo-router", () => ({
  router: {
    back: jest.fn(),
    replace: jest.fn(),
    push: jest.fn(),
    navigate: jest.fn(),
    canGoBack: jest.fn(() => true),
  },
  Stack: { Screen: () => null },
  usePathname: () => "/",
  useFocusEffect: () => undefined,
}));
jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: null, ready: true }),
}));

import { HeaderBack } from "../src/components/dash";
import { PageScreen } from "../src/components/sheet-ui";
import { BackLink } from "../src/components/detail";

const mockRouter = (
  jest.requireMock("expo-router") as {
    router: Record<"back" | "replace" | "canGoBack", jest.Mock>;
  }
).router;

beforeEach(() => {
  mockRouter.back.mockClear();
  mockRouter.replace.mockClear();
  mockRouter.canGoBack.mockReturnValue(true);
});

describe("header back control", () => {
  it("goes back when there is history", async () => {
    await render(<HeaderBack label="Luyện tập" />);
    await fireEvent.press(
      screen.getByRole("button", { name: "Quay lại Luyện tập" }),
    );
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("falls back to the tabs on a cold start", async () => {
    mockRouter.canGoBack.mockReturnValue(false);
    await render(<HeaderBack label="Luyện tập" />);
    await fireEvent.press(
      screen.getByRole("button", { name: "Quay lại Luyện tập" }),
    );
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(mockRouter.replace).toHaveBeenCalledWith("/(tabs)");
  });

  it("PageScreen puts the back pill in the header, before the title", async () => {
    await render(
      <PageScreen
        title="Dự đoán điểm thi"
        subtitle="Tính từ kết quả"
        back="Tổng quan"
      >
        <Text>nội dung</Text>
      </PageScreen>,
    );
    expect(
      screen.getByRole("button", { name: "Quay lại Tổng quan" }),
    ).toBeTruthy();
    expect(screen.getByText("Dự đoán điểm thi")).toBeTruthy();
    expect(screen.getByText("nội dung")).toBeTruthy();
    // The old centred "link" role must be gone.
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("BackLink calls its handler", async () => {
    const onPress = jest.fn();
    await render(<BackLink label="Tất cả chuyên đề" onPress={onPress} />);
    await fireEvent.press(
      screen.getByRole("button", { name: "Quay lại Tất cả chuyên đề" }),
    );
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
