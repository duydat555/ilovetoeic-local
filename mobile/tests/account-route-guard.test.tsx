import { beforeEach, expect, it, jest } from "@jest/globals";
import React from "react";
import { render } from "@testing-library/react-native";
import { router } from "expo-router";
import { AccountRouteGuard } from "../src/core/account-route-guard";

let mockUser: Record<string, unknown> | null = null;
let mockPath = "/(tabs)";
jest.mock("../src/core/session", () => ({
  useSession: () => ({ user: mockUser, ready: true }),
}));
jest.mock("expo-router", () => ({
  router: { replace: jest.fn() },
  usePathname: () => mockPath,
}));
beforeEach(() => {
  (router.replace as jest.Mock).mockClear();
  mockPath = "/(tabs)";
});

it.each([
  ["frozen", { isFrozen: true }],
  ["expired", { accessExpiresAt: "2020-01-01T00:00:00" }],
])("sends a %s account to account-status", async (_n, extra) => {
  mockUser = { id: "u1", ...extra };
  await render(<AccountRouteGuard />);
  expect(router.replace).toHaveBeenCalledWith("/account-status");
});

it.each([
  ["no approvalStatus", {}],
  ["approved", { approvalStatus: "approved" }],
])("does not redirect a user with %s", async (_n, extra) => {
  mockUser = { id: "u1", ...extra };
  await render(<AccountRouteGuard />);
  expect(router.replace).not.toHaveBeenCalled();
});

it("brings an open account away from account-status", async () => {
  mockUser = { id: "u1", approvalStatus: "approved" };
  mockPath = "/account-status";
  await render(<AccountRouteGuard />);
  expect(router.replace).toHaveBeenCalledWith("/(tabs)");
});
