import { describe, it, expect } from "@jest/globals";
import {
  ApiError,
  createApiClient,
  parseResponse,
} from "../../packages/shared/src/http";
import {
  parseSavedQuestions,
  toggleSavedQuestion,
} from "../../packages/shared/src/bookmarks";

describe("shared API contract for web and mobile", () => {
  it("uses injected session and preserves explicit headers", async () => {
    let received: RequestInit | undefined;
    let url = "";
    const fetcher: typeof fetch = async (input, init) => {
      url = String(input);
      received = init;
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    };
    const request = createApiClient(
      "http://localhost:8000/api/v1/",
      async () => "test-token",
      fetcher,
    );
    expect(
      await request("/example", {
        method: "POST",
        body: "{}",
        headers: { "X-Example": "yes" },
      }),
    ).toEqual({ ok: true });
    expect(url).toBe("http://localhost:8000/api/v1/example");
    const headers = new Headers(received?.headers);
    expect(headers.get("Authorization")).toBe("Bearer test-token");
    expect(headers.get("Content-Type")).toBe("application/json");
    expect(headers.get("X-Example")).toBe("yes");
  });
  it("retains structured API errors and field validation messages", async () => {
    const response = new Response(
      JSON.stringify({
        detail: [{ loc: ["body", "email"], msg: "invalid email" }],
      }),
      { status: 422 },
    );
    await expect(parseResponse(response)).rejects.toMatchObject({
      status: 422,
      message: "email: invalid email",
    });
  });
  it("provides a recovery message for a non-JSON server error", async () => {
    await expect(
      parseResponse(new Response("bad gateway", { status: 502 })),
    ).rejects.toBeInstanceOf(ApiError);
  });
});
describe("bookmarks", () => {
  it.each(["broken", "null", "[]", '{"q":"true"}'])(
    "never overwrites invalid data: %s",
    (raw) => {
      let writes = 0;
      expect(() =>
        toggleSavedQuestion(
          {
            getItem: () => raw,
            setItem: () => {
              writes++;
            },
          },
          "key",
          "q",
        ),
      ).toThrow();
      expect(writes).toBe(0);
    },
  );
  it("handles prototype-like ids as question identifiers", () => {
    const result = parseSavedQuestions('{"__proto__":true,"constructor":true}');
    expect(Object.getPrototypeOf(result)).toBeNull();
    expect(result.__proto__).toBe(true);
  });
});

import {
  isLocalUrl,
  resolveLocalPath,
} from "../../packages/shared/src/local-development";
describe("local server boundary", () => {
  it.each([
    "https://ilovetoeic.com",
    "https://192.168.evil.example",
    "https://10.evil.example",
    "http://user:password@localhost:8000",
    "file:///tmp/example",
    "http://my-mac.tailnet.ts.net:8443",
    "https://ts.net",
    "https://evilts.net",
  ])("rejects non-local or credential-bearing origin %s", (url) =>
    expect(isLocalUrl(url)).toBe(false),
  );
  it.each([
    "http://127.0.0.1:8000",
    "http://10.0.2.2:8000",
    "http://192.168.1.20:8000",
    "http://172.16.0.2:8000",
    "https://my-mac.tailnet.ts.net:8443",
  ])("permits local origin %s", (url) => expect(isLocalUrl(url)).toBe(true));
  it("rejects a path that changes the configured origin", () => {
    expect(() =>
      resolveLocalPath("http://localhost:5173", "//example.com"),
    ).toThrow();
    expect(() =>
      resolveLocalPath("http://localhost:5173", "/\\example.com"),
    ).toThrow();
    expect(resolveLocalPath("http://localhost:5173", "/mock-test")).toBe(
      "http://localhost:5173/mock-test",
    );
  });
});

describe("media addresses (web formatAudioUrl / formatGDriveDirectLink)", () => {
  const { API_URL, mediaUrl } =
    require("../src/core/api") as typeof import("../src/core/api");
  const id = "1AbCdEfGhIjKlMnOp_q-r";
  it.each([
    `https://drive.google.com/uc?export=download&id=${id}`,
    `https://drive.google.com/open?id=${id}`,
    `https://drive.google.com/file/d/${id}/view?usp=sharing`,
  ])("plays Drive audio through the local proxy: %s", (url) => {
    expect(mediaUrl(url)).toBe(`${API_URL}/audio?id=${id}`);
    expect(mediaUrl(url, "audio")).toBe(`${API_URL}/audio?id=${id}`);
  });
  it("shows Drive images from the direct image host", () => {
    expect(
      mediaUrl(`https://drive.google.com/file/d/${id}/view`, "image"),
    ).toBe(`https://lh3.googleusercontent.com/d/${id}`);
    expect(mediaUrl(`https://drive.google.com/uc?id=${id}`, "image")).toBe(
      `https://lh3.googleusercontent.com/d/${id}`,
    );
  });
  it("keeps other absolute addresses and resolves local paths", () => {
    expect(mediaUrl("https://cdn.example.test/a.mp3")).toBe(
      "https://cdn.example.test/a.mp3",
    );
    expect(mediaUrl("/media/audio/a.mp3")).toBe(
      `${API_URL.replace(/\/api\/v1$/, "")}/media/audio/a.mp3`,
    );
    expect(mediaUrl("")).toBeUndefined();
    expect(mediaUrl(null)).toBeUndefined();
  });
});

describe("student links from web paths", () => {
  const { studentDestination } =
    require("../src/features/student-routes") as typeof import("../src/features/student-routes");
  const { featureForPath } =
    require("../src/core/features") as typeof import("../src/core/features");
  it("maps web results to the attempt review, gated like web /results", () => {
    expect(studentDestination("/results?attemptId=a-1")).toEqual({
      pathname: "/attempt-review",
      params: { id: "a-1" },
    });
    expect(featureForPath("/attempt-review")).toBe("mock_test");
  });
  it("maps a web vocabulary topic to the library", () => {
    expect(studentDestination("/vocabulary/t%2042")).toEqual({
      pathname: "/vocabulary-library",
      params: { topicId: "t 42" },
    });
    expect(studentDestination("/vocabulary/all")).toEqual({
      pathname: "/vocabulary-library",
      params: {},
    });
    expect(studentDestination("/vocabulary/set/s1/t2")).toEqual({
      pathname: "/vocabulary-library",
      params: { setId: "s1", topicId: "t2" },
    });
  });
  it("ignores malformed or foreign links", () => {
    expect(studentDestination("//evil.test/x")).toBeNull();
    expect(studentDestination("/vocabulary/%E0%A4%A")).toEqual({
      pathname: "/vocabulary-library",
      params: { topicId: "%E0%A4%A" },
    });
    expect(studentDestination("/admin")).toBeNull();
  });
});
