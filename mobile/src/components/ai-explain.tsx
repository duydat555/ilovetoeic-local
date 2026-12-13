import React, { useState } from "react";
import { Text, View } from "react-native";
import { Bot, Lightbulb } from "lucide-react-native";
import { ActionButton, ActionRow } from "./actions";
import { Copy } from "./ui";
import { errorMessage } from "../core/api";
import { useFeatureFlags } from "../core/features";
import { colors, fonts } from "../core/theme";
import { aiLearning, type AiExplanation } from "../services/ai-learning";

const body = {
  fontFamily: fonts.regular,
  fontSize: 15,
  lineHeight: 22,
  color: colors.navy,
} as const;

/** "Nhờ AI giải thích" for one answered question. Hidden unless `ai_voice` is on. */
export function AiExplain({
  questionId,
  selected,
}: {
  questionId: string;
  selected?: string;
}) {
  const flags = useFeatureFlags();
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [result, setResult] = useState<AiExplanation | null>(null);
  const [error, setError] = useState("");
  if (!flags.allowed("ai_voice")) return null;
  const ask = async () => {
    if (state === "loading") return;
    setState("loading");
    setError("");
    try {
      setResult(await aiLearning.explain(questionId, selected || ""));
      setState("idle");
    } catch (e) {
      setError(errorMessage(e) || "AI chưa trả lời được, hãy thử lại.");
      setState("error");
    }
  };
  return (
    <View style={{ gap: 10 }}>
      {!result && (
        <ActionRow>
          <ActionButton
            title={
              state === "loading"
                ? "AI đang giải thích…"
                : state === "error"
                  ? "Thử lại"
                  : "Nhờ AI giải thích"
            }
            icon={Lightbulb}
            disabled={state === "loading"}
            onPress={() => void ask()}
          />
        </ActionRow>
      )}
      {state === "error" && (
        <Text accessibilityRole="alert" style={{ ...body, color: colors.red }}>
          {error}
        </Text>
      )}
      {!!result && (
        <View
          style={{
            backgroundColor: colors.white,
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: 16,
            padding: 14,
            gap: 8,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Bot color={colors.navy} size={20} />
            <Text style={{ ...body, fontFamily: fonts.medium }}>
              AI giải thích
            </Text>
          </View>
          <Text style={body}>{result.explanation}</Text>
          {(result.why_wrong ?? []).map((line, i) => (
            <Text key={`${i}-${line}`} style={body}>
              {"• "}
              {line}
            </Text>
          ))}
          {!!result.tip && (
            <Text style={{ ...body, fontFamily: fonts.medium }}>
              Mẹo: {result.tip}
            </Text>
          )}
          <Copy small muted>
            Do AI chạy cục bộ tạo ra, có thể sai. Hãy đối chiếu với đáp án của
            đề.
          </Copy>
        </View>
      )}
    </View>
  );
}
