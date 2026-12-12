import React from "react";
import fs from "node:fs";
import path from "node:path";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from "@jest/globals";
import { render, screen, cleanup } from "@testing-library/react-native";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { auditTree } from "./helpers/ui-audit";

let mockUser: Record<string, unknown> | null = null;
jest.mock("../src/core/session", () => ({
  useSession: () => ({
    user: mockUser,
    ready: true,
    login: jest.fn(),
    register: jest.fn(),
    logout: jest.fn(),
    refresh: jest.fn(),
  }),
}));
jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }),
  SafeAreaProvider: ({ children }: { children: React.ReactNode }) => children,
  SafeAreaView: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock("expo-router", () => {
  const Noop = ({ children }: { children?: React.ReactNode }) => (
    <>{children}</>
  );
  return {
    router: {
      back: jest.fn(),
      canGoBack: () => true,
      navigate: jest.fn(),
      push: jest.fn(),
      replace: jest.fn(),
      setParams: jest.fn(),
    },
    Stack: Object.assign(Noop, { Screen: Noop }),
    Link: Noop,
    Redirect: Noop,
    useRouter: () => ({
      back: jest.fn(),
      push: jest.fn(),
      replace: jest.fn(),
      navigate: jest.fn(),
    }),
    useLocalSearchParams: () => ({}),
    useFocusEffect: () => undefined,
    usePreventRemove: () => undefined,
    useNavigation: () => ({ setOptions: jest.fn(), goBack: jest.fn() }),
    usePathname: () => "/",
  };
});

const appDir = path.join(__dirname, "../src/app");
// Layouts and the tab navigator are not screens.
const screens = fs
  .readdirSync(appDir)
  .filter((f: string) => f.endsWith(".tsx") && !f.startsWith("_"))
  .map((f: string) => f.replace(/\.tsx$/, ""));
const tabs = ["index", "practice", "tests", "vocabulary", "profile"];
const targets: [string, string][] = [
  ...screens.map((n: string): [string, string] => [n, `../src/app/${n}`]),
  ...tabs.map((n: string): [string, string] => [
    `(tabs)/${n}`,
    `../src/app/(tabs)/${n}`,
  ]),
];

const USERS = {
  guest: null,
  learner: {
    id: "u1",
    name: "An",
    email: "an@example.test",
    role: "student",
    targetScore: 700,
    currentScore: 500,
    accuracyRate: 0.5,
  },
} as const;
// Network conditions every screen must survive: still loading, and failed.
const NETWORK = {
  loading: () => new Promise(() => undefined),
  failed: () => Promise.reject(new TypeError("Network request failed")),
} as const;
// Known cosmetic findings that cannot be changed without leaving the Figma geometry.
const ALLOWED = new Set<string>(["gradient"]);

let errors: string[] = [];
beforeEach(() => {
  errors = [];
  jest
    .spyOn(console, "error")
    .mockImplementation((...a) => void errors.push(a.map(String).join(" ")));
  jest.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  jest.restoreAllMocks();
});

describe.each(Object.entries(USERS))("screen audit — %s", (_u, user) => {
  describe.each(Object.entries(NETWORK))("network %s", (_n, respond) => {
    it.each(targets)("%s renders cleanly", async (name, mod) => {
      mockUser = user as Record<string, unknown> | null;
      (globalThis as { fetch: unknown }).fetch = jest.fn(respond);
      const Screen = (require(mod) as { default: React.ComponentType }).default;
      const client = new QueryClient({
        defaultOptions: { queries: { retry: false } },
      });
      await render(
        <QueryClientProvider client={client}>
          <Screen />
        </QueryClientProvider>,
      );
      const findings = auditTree(screen.toJSON() as never).filter(
        (f) => !ALLOWED.has(f.rule),
      );
      const unique = [
        ...new Set(findings.map((f) => `${f.rule}: ${f.detail}`)),
      ];
      expect({ name, errors: errors.slice(0, 3), unique }).toEqual({
        name,
        errors: [],
        unique: [],
      });
    });
  });
});
