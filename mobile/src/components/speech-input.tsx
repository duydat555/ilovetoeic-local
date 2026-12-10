import React, { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { Button, Copy } from "./ui";
import { useNativeMic } from "../audio/use-native-mic";
import { joinPcm } from "../audio/pcm";
import { api, errorMessage } from "../core/api";
export function SpeechInput({ onText }: { onText: (text: string) => void }) {
  const chunks = useRef<ArrayBuffer[]>([]);
  const size = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pending, setPending] = useState(false);
  const [available, setAvailable] = useState(false);
  const [error, setError] = useState("");
  const mic = useNativeMic((pcm) => {
    if (size.current + pcm.byteLength <= 60 * 32000) {
      chunks.current.push(pcm);
      size.current += pcm.byteLength;
    }
  });
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active" && timer.current) clearTimeout(timer.current);
    });
    return () => {
      sub.remove();
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);
  const transcribe = async () => {
    mic.stop();
    if (timer.current) clearTimeout(timer.current);
    setPending(true);
    setError("");
    try {
      if (size.current < 16000)
        throw new Error("Bản ghi quá ngắn. Hãy nói rõ một câu rồi thử lại.");
      const result = await api<{ text: string }>(
        "/ai/assistant/transcribe?language=auto",
        {
          method: "POST",
          headers: { "Content-Type": "application/octet-stream" },
          body: joinPcm(chunks.current),
        },
      );
      onText(result.text);
      chunks.current = [];
      size.current = 0;
      setAvailable(false);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPending(false);
    }
  };
  return (
    <>
      <Button
        title={
          pending
            ? "Đang chuyển lời nói…"
            : mic.isStreaming
              ? "Dừng & chuyển thành chữ"
              : "Nhập bằng giọng nói"
        }
        secondary
        disabled={pending}
        onPress={() => {
          if (mic.isStreaming) void transcribe();
          else {
            chunks.current = [];
            size.current = 0;
            setError("");
            void mic
              .start()
              .then((started) => {
                if (started) {
                  setAvailable(true);
                  timer.current = setTimeout(() => void transcribe(), 60000);
                }
              })
              .catch((e) => setError(errorMessage(e)));
          }
        }}
      />
      {available && !mic.isStreaming && !pending && (
        <Button
          title="Chuyển bản ghi vừa rồi thành chữ"
          secondary
          onPress={() => void transcribe()}
        />
      )}
      {error && <Copy>{error}</Copy>}
    </>
  );
}
