import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState } from "react-native";
import { Mic, Square } from "lucide-react-native";
import { Copy } from "./ui";
import { ActionButton, ActionRow } from "./actions";
import { PressableScale } from "./motion";
import { colors } from "../core/theme";
import { useNativeMic } from "../audio/use-native-mic";
import { joinPcm } from "../audio/pcm";
import { api, errorMessage } from "../core/api";
export function SpeechInput({
  onText,
  compact = false,
  onError,
  disabled = false,
}: {
  onText: (text: string) => void;
  /** Round 44pt microphone button for a chat composer; errors go to onError. */
  compact?: boolean;
  onError?: (message: string) => void;
  disabled?: boolean;
}) {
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
      onError?.(errorMessage(e));
    } finally {
      setPending(false);
    }
  };
  const toggle = () => {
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
        .catch((e) => {
          setError(errorMessage(e));
          onError?.(errorMessage(e));
        });
    }
  };
  if (compact)
    return (
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={
          pending
            ? "Đang chuyển lời nói…"
            : mic.isStreaming
              ? "Dừng & chuyển thành chữ"
              : "Nhập bằng giọng nói"
        }
        disabled={pending || disabled}
        onPress={toggle}
        style={{
          width: 44,
          height: 44,
          borderRadius: 22,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: mic.isStreaming ? colors.yellow : colors.canvas,
          borderWidth: 1,
          borderColor: colors.border,
          opacity: disabled ? 0.45 : 1,
        }}
      >
        {pending ? (
          <ActivityIndicator color={colors.navy} />
        ) : mic.isStreaming ? (
          <Square color={colors.navy} size={18} fill={colors.navy} />
        ) : (
          <Mic color={colors.navy} size={20} />
        )}
      </PressableScale>
    );
  return (
    <>
      <ActionRow>
        <ActionButton
          title={
            pending
              ? "Đang chuyển lời nói…"
              : mic.isStreaming
                ? "Dừng & chuyển thành chữ"
                : "Nhập bằng giọng nói"
          }
          icon={mic.isStreaming ? Square : Mic}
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
          <ActionButton
            title="Chuyển bản ghi vừa rồi thành chữ"
            onPress={() => void transcribe()}
          />
        )}
      </ActionRow>
      {error && <Copy>{error}</Copy>}
    </>
  );
}
