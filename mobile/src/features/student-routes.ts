// Only destinations implemented by the student app may be opened from server links.
export type StudentDestination = {
  pathname: string;
  params?: Record<string, string>;
};
const routes: Record<string, string> = {
  "/": "/(tabs)",
  "/dashboard": "/(tabs)",
  "/practice-by-level": "/practice-levels",
  "/mock-test": "/(tabs)/tests",
  "/vocabulary": "/vocabulary-library",
  "/profile": "/account",
  "/grammar": "/grammar",
  "/grammar-tutor": "/assistant",
  "/listening": "/listening",
  "/ranking": "/ranking",
  "/arena": "/arena",
  "/assistant": "/assistant",
  "/voice": "/assistant",
  "/speaking": "/assistant",
  "/ai-practice": "/assistant",
  "/ai-flashcards": "/ai-flashcards",
  "/schedule": "/schedule",
  "/history": "/history",
  "/feedback": "/feedback",
  "/settings": "/settings",
  "/notifications": "/notifications",
  "/saved": "/saved",
  "/progress": "/progress",
  "/community": "/community",
  "/mistake-notebook": "/wrong-questions",
  "/wrong-questions": "/wrong-questions",
  "/register": "/register",
};
const safeDecode = (value: string) => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};
export function studentDestination(path: string): StudentDestination | null {
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\"))
    return null;
  let url: URL;
  try {
    url = new URL(path, "http://student.local");
  } catch {
    return null;
  }
  const params: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    params[key] = value;
  });
  if (routes[url.pathname]) return { pathname: routes[url.pathname], params };
  const lesson = url.pathname.match(/^\/listening\/([^/]+)$/);
  if (lesson)
    return {
      pathname: "/listening-lesson",
      params: { ...params, id: safeDecode(lesson[1]) },
    };
  const exam = url.pathname.match(/^\/mock-test\/exam\/([^/]+)$/);
  if (exam)
    return {
      pathname: "/exam",
      params: { ...params, testId: safeDecode(exam[1]) },
    };
  const vocabulary = url.pathname.match(
    /^\/vocabulary\/set\/([^/]+)(?:\/([^/]+))?$/,
  );
  if (vocabulary)
    return {
      pathname: "/vocabulary-library",
      params: {
        setId: safeDecode(vocabulary[1]),
        ...(vocabulary[2] ? { topicId: safeDecode(vocabulary[2]) } : {}),
      },
    };
  // Web `/vocabulary/:topicId` (a topic's flashcards); `/vocabulary/all` is the library.
  const topic = url.pathname.match(/^\/vocabulary\/([^/]+)$/);
  if (topic)
    return {
      pathname: "/vocabulary-library",
      params:
        topic[1] === "all"
          ? params
          : { ...params, topicId: safeDecode(topic[1]) },
    };
  if (url.pathname === "/practice/runner")
    return { pathname: "/practice-runner", params };
  if (url.pathname === "/results" && params.attemptId)
    return { pathname: "/attempt-review", params: { id: params.attemptId } };
  return null;
}
