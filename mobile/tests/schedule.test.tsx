import React from "react";
import { beforeEach, expect, it, jest } from "@jest/globals";
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Schedule from "../src/app/schedule";

type Init = { method?: string; body?: string };
const mockApi = jest.fn<(path: string, init?: Init) => Promise<unknown>>();
const mockExport = jest.fn(async (..._a: string[]) => undefined);
jest.mock("../src/core/api", () => ({
  api: (path: string, init?: Init) => mockApi(path, init),
  errorMessage: (e: Error) => e.message,
}));
jest.mock("../src/services/files", () => ({
  exportFile: (...a: string[]) => mockExport(...a),
}));
jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: { id: "u1" }, ready: true }),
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
    router: { push: jest.fn() },
    Stack: Object.assign(Noop, { Screen: Noop }),
    usePathname: () => "/schedule",
  };
});
jest.mock("../src/features/navigation", () => ({ openScreen: jest.fn() }));

const session = {
  id: "8d1f-uuid",
  planId: "plan-1",
  date: "2026-12-07",
  startTime: "19:00",
  minutes: 30,
  activity: "practice_level",
  activityLabel: "Luyện theo Level",
  part: 5,
  level: 2,
  title: "Luyện Part 5",
  note: "",
  status: "planned",
  autoCompleted: false,
  link: "/practice-runner?part=5&level=2",
};
const week = {
  start: "2026-12-07",
  end: "2026-12-13",
  sessions: [session],
  completion: { done: 0, total: 1, rate: 0 },
  activePlan: {
    id: "plan-1",
    title: "Kế hoạch 700",
    goal: "",
    summary: "",
    startDate: "2026-12-07",
    endDate: "2026-12-27",
    source: "ai",
  },
  suggestAdjust: true,
};
const preview = {
  weekStart: "2026-12-07",
  summary: "Giảm tải tuần này.",
  changes: [
    {
      action: "shorten",
      sessionId: "8d1f-uuid",
      before: { ...session, activity: "practice_level" },
      after: { ...session, minutes: 20 },
      reason: "Tuần trước học ít.",
    },
    {
      action: "remove",
      sessionId: "other",
      before: { ...session, title: "Thi thử" },
      after: null,
      reason: "",
    },
  ],
};
beforeEach(() => {
  mockApi.mockReset();
  mockApi.mockImplementation(async (path, init) => {
    if (path.startsWith("/schedule/week")) return week;
    if (path === "/schedule/adjust") return preview;
    if (path === "/schedule/adjust/apply") return { applied: 1 };
    if (init?.method === "PATCH") return { ...session, status: "skipped" };
    return { ok: true };
  });
});
const view = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <Schedule />
    </QueryClientProvider>,
  );

it("exports the timetable as an .ics file", async () => {
  await view();
  await fireEvent.press(await screen.findByLabelText("Thao tác với kế hoạch"));
  await fireEvent.press(await screen.findByLabelText("Xuất lịch (.ics)"));
  await waitFor(() =>
    expect(mockExport).toHaveBeenCalledWith(
      "/schedule/export.ics",
      "ilovetoeic-lich-hoc.ics",
      "text/calendar",
    ),
  );
});

it("skips a session by its string id", async () => {
  await view();
  await fireEvent.press(
    await screen.findByLabelText("Thao tác khác cho Luyện Part 5"),
  );
  await fireEvent.press(await screen.findByLabelText("Bỏ qua buổi này"));
  await waitFor(() =>
    expect(mockApi).toHaveBeenCalledWith(
      "/schedule/sessions/8d1f-uuid",
      expect.objectContaining({ method: "PATCH" }),
    ),
  );
  const init = mockApi.mock.calls.find((c) => c[1]?.method === "PATCH")![1]!;
  expect(JSON.parse(init.body!)).toEqual({ status: "skipped" });
});

it("shows the adjust banner and applies only the kept changes", async () => {
  await view();
  await fireEvent.press(await screen.findByText("Gợi ý điều chỉnh"));
  expect(await screen.findByText("Giảm tải tuần này.")).toBeTruthy();
  expect(screen.getByText("Áp dụng 2 thay đổi")).toBeTruthy();
  await fireEvent.press(screen.getAllByRole("checkbox")[1]);
  await fireEvent.press(screen.getByText("Áp dụng 1 thay đổi"));
  await waitFor(() =>
    expect(mockApi).toHaveBeenCalledWith(
      "/schedule/adjust/apply",
      expect.objectContaining({ method: "POST" }),
    ),
  );
  const init = mockApi.mock.calls.find(
    (c) => c[0] === "/schedule/adjust/apply",
  )![1]!;
  const body = JSON.parse(init.body!);
  expect(body.changes).toHaveLength(1);
  expect(body.changes[0]).toMatchObject({
    action: "shorten",
    sessionId: "8d1f-uuid",
    after: { minutes: 20 },
  });
});

it("disables 'Tuần này' only while the current week is shown", async () => {
  await view();
  const now = await screen.findByRole("button", { name: "Tuần này" });
  expect(now.props.accessibilityState).toMatchObject({ disabled: true });
  await fireEvent.press(screen.getByRole("button", { name: "Tuần sau" }));
  expect(
    screen.getByRole("button", { name: "Tuần này" }).props.accessibilityState,
  ).toMatchObject({ disabled: false });
  await fireEvent.press(screen.getByRole("button", { name: "Tuần này" }));
  expect(
    screen.getByRole("button", { name: "Tuần này" }).props.accessibilityState,
  ).toMatchObject({ disabled: true });
});

it("edits a session with PATCH and jumps to the new week when the date moves", async () => {
  await view();
  await fireEvent.press(
    await screen.findByLabelText("Thao tác khác cho Luyện Part 5"),
  );
  await fireEvent.press(await screen.findByLabelText("Sửa buổi học"));
  await screen.findByText("Lưu thay đổi");
  expect(screen.getByDisplayValue("Luyện Part 5")).toBeTruthy();
  await fireEvent.changeText(
    screen.getByLabelText("Ngày (năm-tháng-ngày)"),
    "2026-12-15",
  );
  await fireEvent.changeText(
    screen.getByLabelText("Tên buổi học"),
    "Luyện Part 6",
  );
  await fireEvent.press(screen.getByText("Lưu thay đổi"));
  await waitFor(() =>
    expect(mockApi).toHaveBeenCalledWith(
      "/schedule/sessions/8d1f-uuid",
      expect.objectContaining({ method: "PATCH" }),
    ),
  );
  const init = mockApi.mock.calls.find(
    (c) => c[0] === "/schedule/sessions/8d1f-uuid",
  )![1]!;
  expect(JSON.parse(init.body!)).toMatchObject({
    date: "2026-12-15",
    startTime: "19:00",
    minutes: 30,
    activity: "practice_level",
    part: 5,
    level: 2,
    title: "Luyện Part 6",
  });
  await waitFor(() =>
    expect(mockApi).toHaveBeenCalledWith(
      "/schedule/week?start=2026-12-14",
      undefined,
    ),
  );
  expect(screen.queryByText("Lưu thay đổi")).toBeNull();
});

it("keeps the edit form open and shows the server message on a rejected edit", async () => {
  mockApi.mockImplementation(async (path, init) => {
    if (path.startsWith("/schedule/week")) return week;
    if (init?.method === "PATCH") throw new Error("Giờ học không hợp lệ.");
    return { ok: true };
  });
  await view();
  await fireEvent.press(
    await screen.findByLabelText("Thao tác khác cho Luyện Part 5"),
  );
  await fireEvent.press(await screen.findByLabelText("Sửa buổi học"));
  await screen.findByText("Lưu thay đổi");
  await fireEvent.press(screen.getByText("Lưu thay đổi"));
  expect(await screen.findByText("Giờ học không hợp lệ.")).toBeTruthy();
  expect(screen.getByText("Lưu thay đổi")).toBeTruthy();
});
