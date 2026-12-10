import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useRef, useState } from "react";
import { parseSavedQuestions } from "../../../packages/shared/src/bookmarks";
import { useSession } from "./session";
const listeners = new Set<() => void>();
let queue = Promise.resolve();
export function useBookmarks() {
  const { user } = useSession();
  const key = `toeic_saved_questions:v1:${user?.id || "guest"}:toeic`;
  const [snapshot, setSnapshot] = useState<{
    key: string;
    values: Record<string, boolean>;
  }>({ key, values: {} });
  const [error, setError] = useState("");
  const requestVersion = useRef({ value: 0 });
  const saved = snapshot.key === key ? snapshot.values : {};
  const refresh = useCallback(() => {
    const version = ++requestVersion.current.value;
    AsyncStorage.getItem(key)
      .then((raw) => {
        const values = parseSavedQuestions(raw);
        if (version === requestVersion.current.value) {
          setSnapshot({ key, values });
          setError("");
        }
      })
      .catch(() => {
        if (version === requestVersion.current.value)
          setError("Chưa đọc được câu đã lưu. Dữ liệu cũ vẫn được giữ.");
      });
  }, [key]);
  useEffect(() => {
    const tracker = requestVersion.current;
    refresh();
    listeners.add(refresh);
    return () => {
      tracker.value++;
      listeners.delete(refresh);
    };
  }, [refresh]);
  const toggle = (id: string) => {
    queue = queue
      .then(async () => {
        const values = parseSavedQuestions(await AsyncStorage.getItem(key));
        if (values[id]) delete values[id];
        else values[id] = true;
        await AsyncStorage.setItem(key, JSON.stringify(values));
        listeners.forEach((fn) => fn());
      })
      .catch(() =>
        setError("Chưa lưu được câu hỏi. Danh sách cũ được giữ nguyên."),
      );
    return queue;
  };
  return { saved, error, toggle };
}
