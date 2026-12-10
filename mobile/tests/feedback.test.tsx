import React from "react";
import { Alert } from "react-native";
import { beforeEach, expect, it, jest } from "@jest/globals";
import {
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Feedback from "../src/app/feedback";

type Init = { method?: string; body?: string };
const mockApi = jest.fn<(path: string, init?: Init) => Promise<unknown>>();
const mockPick = jest.fn<(o: Record<string, unknown>) => Promise<unknown>>();
jest.mock("expo-image-picker", () => ({
  launchImageLibraryAsync: (o: Record<string, unknown>) => mockPick(o),
}));
jest.mock("../src/core/api", () => ({
  api: (path: string, init?: Init) => mockApi(path, init),
  errorMessage: (e: Error) => e.message,
}));
jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: { id: "u1" }, ready: true }),
}));
jest.mock("../src/core/features", () => ({
  useFeatureFlags: () => ({ allowed: () => true, loading: false }),
  featureForPath: () => "feedback",
}));
jest.mock("expo-router", () => {
  const Noop = ({ children }: { children?: React.ReactNode }) => (
    <>{children}</>
  );
  return {
    router: { push: jest.fn() },
    Stack: Object.assign(Noop, { Screen: Noop }),
    usePathname: () => "/feedback",
  };
});

const asset = (n: number) => ({
  uri: `file:///${n}.jpg`,
  base64: `IMG${n}`,
  mimeType: "image/jpeg",
});
beforeEach(() => {
  jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
  mockApi.mockReset();
  mockApi.mockImplementation(async (path, init) =>
    init?.method === "POST"
      ? { data: {} }
      : {
          data: [
            {
              id: "f1",
              title: "Ảnh cũ",
              description: "Mô tả",
              status: "pending",
              images: ["data:image/jpeg;base64,OLD"],
            },
          ],
        },
  );
  mockPick.mockResolvedValue({
    canceled: false,
    assets: [1, 2, 3, 4, 5].map(asset),
  });
});
const view = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <Feedback />
    </QueryClientProvider>,
  );

it("attaches at most four compressed images and sends them as data URLs", async () => {
  await view();
  await fireEvent.press(screen.getByText("Thêm ảnh"));
  expect(mockPick).toHaveBeenCalledWith(
    expect.objectContaining({ base64: true, selectionLimit: 4, quality: 0.6 }),
  );
  expect(await screen.findByLabelText("Ảnh đính kèm 4")).toBeTruthy();
  expect(screen.queryByText("Thêm ảnh")).toBeNull();
  await fireEvent.press(screen.getByLabelText("Bỏ ảnh 1"));
  expect(screen.getByText("Thêm ảnh")).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText("Tiêu đề"), "Lỗi nghe");
  await fireEvent.changeText(screen.getByLabelText("Nội dung"), "Âm thanh nhỏ");
  await fireEvent.press(screen.getByText("Gửi góp ý"));
  await waitFor(() =>
    expect(mockApi).toHaveBeenCalledWith(
      "/feedback",
      expect.objectContaining({ method: "POST" }),
    ),
  );
  const body = JSON.parse(
    mockApi.mock.calls.find((c) => c[0] === "/feedback")![1]!.body!,
  );
  expect(body.images).toEqual([
    "data:image/jpeg;base64,IMG2",
    "data:image/jpeg;base64,IMG3",
    "data:image/jpeg;base64,IMG4",
  ]);
  expect(body.title).toBe("Lỗi nghe");
});

it("shows images on past feedback", async () => {
  await view();
  expect(await screen.findByText("Ảnh cũ")).toBeTruthy();
  expect(screen.getAllByLabelText("Ảnh đính kèm 1").length).toBeGreaterThan(0);
});
