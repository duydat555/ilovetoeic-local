import React from "react";
import { beforeEach, describe, expect, it, jest } from "@jest/globals";
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Assistant from "../src/app/assistant";
import { createNdjsonParser } from "../src/services/ndjson";
import { ChatHttpError, type ChatEvent } from "../src/services/assistant";

const mockApi =
  jest.fn<
    (
      path: string,
      init?: { method?: string; body?: string },
    ) => Promise<unknown>
  >();
const mockStream =
  jest.fn<
    (args: {
      onEvent: (e: ChatEvent) => void;
      message: string;
    }) => Promise<void>
  >();
jest.mock("../src/core/api", () => ({
  api: (path: string, init?: object) => mockApi(path, init),
  errorMessage: (e: Error) => e.message,
  API_URL: "http://127.0.0.1:8000/api/v1",
  getApiToken: () => "t",
}));
jest.mock("../src/services/assistant", () => {
  const actual = jest.requireActual<typeof import("../src/services/assistant")>(
    "../src/services/assistant",
  );
  return {
    ...actual,
    assistantService: {
      ...actual.assistantService,
      streamChat: (args: never) => mockStream(args),
    },
  };
});
jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: { id: "u1", name: "An" }, ready: true }),
}));
jest.mock("../src/core/features", () => ({
  useFeatureFlags: () => ({ allowed: () => true, loading: false }),
  featureForPath: () => "ai_voice",
}));
jest.mock("expo-router", () => {
  const Noop = ({ children }: { children?: React.ReactNode }) => (
    <>{children}</>
  );
  return {
    router: { push: jest.fn(), back: jest.fn() },
    Stack: Object.assign(Noop, { Screen: Noop }),
    usePathname: () => "/assistant",
  };
});

const view = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <Assistant />
    </QueryClientProvider>,
  );

const plan = {
  title: "Kế hoạch 700",
  summary: "Bốn tuần",
  weeks: 1,
  startDate: "2026-12-07",
  endDate: "2026-12-13",
  sessions: [
    {
      date: "2026-12-07",
      weekday: 1,
      startTime: "19:00",
      minutes: 30,
      activity: "practice_level",
      part: 5,
      level: 2,
      title: "Luyện Part 5",
      note: "",
    },
  ],
  warnings: ["Đã bỏ một buổi vì trùng giờ."],
};

beforeEach(() => {
  mockApi.mockReset();
  mockStream.mockReset();
  mockApi.mockResolvedValue({ success: true, data: [] });
});

describe("assistant chat", () => {
  it("sends a suggested question straight away", async () => {
    mockStream.mockResolvedValue(undefined);
    await view();
    await fireEvent.press(
      screen.getByRole("button", { name: "Mẹo làm Part 5 nhanh hơn" }),
    );
    await waitFor(() =>
      expect(mockStream).toHaveBeenCalledWith(
        expect.objectContaining({ message: "Mẹo làm Part 5 nhanh hơn" }),
      ),
    );
  });

  it("shows the Vietnamese 429 message, restores the draft and drops the empty bubble", async () => {
    mockStream.mockRejectedValue(new ChatHttpError("", 429));
    await view();
    await fireEvent.changeText(
      screen.getByLabelText("Lời nhắn của bạn"),
      "Giải thích thì hiện tại",
    );
    await fireEvent.press(screen.getByRole("button", { name: "Gửi lời nhắn" }));
    expect(
      await screen.findByText(
        "Bạn đang có một câu trả lời đang chạy, hãy đợi một chút.",
      ),
    ).toBeTruthy();
    expect(screen.getByLabelText("Lời nhắn của bạn").props.value).toBe(
      "Giải thích thì hiện tại",
    );
    expect(screen.queryByText("Trợ lý")).toBeNull();
    expect(screen.queryByText("Bạn")).toBeNull();
  });

  it("formats the AI reply (headings, bold, arrows) instead of showing raw markdown", async () => {
    mockStream.mockImplementation(async ({ onEvent }) => {
      onEvent({
        type: "meta",
        conversationId: "c2",
        title: "Since",
        sources: [],
      });
      onEvent({
        type: "delta",
        text: "### Cách dùng\n\n* **Since** + mốc $\\rightarrow$ chọn Since",
      });
      onEvent({ type: "done" });
    });
    mockApi.mockImplementation(async () => ({ success: true, data: [] }));
    await view();
    await fireEvent.changeText(
      screen.getByLabelText("Lời nhắn của bạn"),
      "since",
    );
    await fireEvent.press(screen.getByRole("button", { name: "Gửi lời nhắn" }));
    expect(await screen.findByText("Cách dùng")).toBeTruthy();
    const all = JSON.stringify(screen.toJSON());
    expect(all).not.toMatch(/###|\*\*|rightarrow/);
    expect(all).toContain("→");
  });

  it("saves a suggested plan with replaceActive true and links to the timetable", async () => {
    mockStream.mockImplementation(async ({ onEvent }) => {
      onEvent({
        type: "meta",
        conversationId: "c1",
        title: "Lịch",
        sources: [],
      });
      onEvent({ type: "delta", text: "Đây là kế hoạch." });
      onEvent({ type: "plan", plan });
      onEvent({ type: "done" });
    });
    mockApi.mockImplementation(async (path) =>
      path === "/schedule/plans"
        ? { planId: "p1", sessions: 1, warnings: [] }
        : { success: true, data: [] },
    );
    await view();
    await fireEvent.changeText(
      screen.getByLabelText("Lời nhắn của bạn"),
      "Lập lịch giúp mình",
    );
    await fireEvent.press(screen.getByRole("button", { name: "Gửi lời nhắn" }));
    expect(await screen.findByText("Kế hoạch 700")).toBeTruthy();
    expect(screen.getByText("• Đã bỏ một buổi vì trùng giờ.")).toBeTruthy();
    expect(
      screen.getByRole("checkbox", { name: "Thay thế kế hoạch đang dùng" })
        .props.accessibilityState,
    ).toEqual({ checked: true });
    await fireEvent.press(screen.getByText("Thêm vào thời khóa biểu"));
    await waitFor(() =>
      expect(mockApi).toHaveBeenCalledWith(
        "/schedule/plans",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    const init = mockApi.mock.calls.find(
      (c) => c[0] === "/schedule/plans",
    )![1]!;
    const body = JSON.parse(init.body!);
    expect(body.replaceActive).toBe(true);
    expect(body.plan.sessions).toHaveLength(1);
    expect(
      await screen.findByText("Đã thêm 1 buổi học vào thời khóa biểu của bạn."),
    ).toBeTruthy();
    const { router } = jest.requireMock<{ router: { push: jest.Mock } }>(
      "expo-router",
    );
    await fireEvent.press(screen.getByText("Mở thời khóa biểu"));
    expect(router.push).toHaveBeenCalledWith("/schedule");
  });

  it("caps the message at 2000 characters", async () => {
    await view();
    await fireEvent.changeText(
      screen.getByLabelText("Lời nhắn của bạn"),
      "a".repeat(2100),
    );
    expect(screen.getByLabelText("Lời nhắn của bạn").props.value).toHaveLength(
      2000,
    );
    expect(screen.getByText("2000/2000 ký tự")).toBeTruthy();
  });
});

describe("NDJSON parser", () => {
  it("joins objects split across chunks and skips broken lines", () => {
    const out: unknown[] = [];
    const parser = createNdjsonParser((v) => out.push(v));
    parser.push('{"type":"del');
    parser.push('ta","text":"Xin "}\n{"type":"delta",');
    parser.push('"text":"chào"}\r\nnot json\n');
    parser.push('{"type":"done"}');
    parser.flush();
    expect(out).toEqual([
      { type: "delta", text: "Xin " },
      { type: "delta", text: "chào" },
      { type: "done" },
    ]);
  });
});
