import React, { useState } from "react";
import { Text, View } from "react-native";
import { uuid } from "expo";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, ChevronDown, ChevronUp } from "lucide-react-native";
import { PressableScale as Pressable } from "./motion";
import { Copy } from "./ui";
import { errorMessage } from "../core/api";
import { useSession } from "../core/session";
import { colors, fonts } from "../core/theme";
import {
  lookupWord,
  parseKeyVocabulary,
  splitCitationTranslation,
  splitParaphrase,
  cleanLaTeXSymbols,
  type QuestionEvidence,
} from "../features/question-extras";
import {
  findExisting,
  fromTranslation,
  getWords,
  lookupError,
  saveWord,
  translateWord,
  unsavableReason,
} from "../services/vocabulary";

const body = {
  fontFamily: fonts.regular,
  fontSize: 15,
  lineHeight: 22,
  color: colors.navy,
} as const;
const label = {
  fontFamily: fonts.bold,
  fontSize: 12,
  color: colors.textSecondary,
} as const;

/** Collapsible "Giải thích" with evidence quotes and the paraphrase pair. */
export function EvidencePanel({
  evidence,
  title = "Giải thích đáp án",
}: {
  evidence: QuestionEvidence;
  title?: string;
}) {
  const [open, setOpen] = useState(true);
  const pair = evidence.paraphrase
    ? splitParaphrase(evidence.paraphrase)
    : null;
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <View
      style={{
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 16,
        backgroundColor: colors.white,
        overflow: "hidden",
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={title}
        scaleTo={0.99}
        onPress={() => setOpen((v) => !v)}
        style={{
          minHeight: 48,
          paddingHorizontal: 14,
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
        }}
      >
        <BookOpen color={colors.navy} size={20} />
        <View style={{ flex: 1 }}>
          <Text style={{ ...body, fontFamily: fonts.medium }}>{title}</Text>
          <Text style={{ ...label, fontFamily: fonts.regular }}>
            Dẫn chứng và cách diễn đạt tương đương
          </Text>
        </View>
        <Chevron color={colors.muted} size={20} />
      </Pressable>
      {open && (
        <View
          style={{
            padding: 14,
            gap: 14,
            borderTopWidth: 1,
            borderTopColor: colors.border,
          }}
        >
          {evidence.citations.map((citation, i) => {
            const content = splitCitationTranslation(
              cleanLaTeXSymbols(citation.text),
            );
            return (
              <View key={`${citation.label}-${i}`} style={{ gap: 6 }}>
                <Text style={label}>{citation.label}</Text>
                <View
                  style={{
                    borderLeftWidth: 3,
                    borderLeftColor: colors.yellow,
                    paddingLeft: 10,
                  }}
                >
                  <Text style={{ ...body, fontFamily: fonts.medium }}>
                    {content.quote}
                  </Text>
                </View>
                {!!content.translation && (
                  <Text style={{ ...body, color: colors.textSecondary }}>
                    Bản dịch: {content.translation}
                  </Text>
                )}
              </View>
            );
          })}
          {!!evidence.paraphrase && (
            <View
              style={{
                backgroundColor: colors.softYellow,
                borderRadius: 12,
                padding: 12,
                gap: 8,
              }}
            >
              <Text style={label}>Paraphrase</Text>
              {pair ? (
                <>
                  <Text style={body}>{pair.source}</Text>
                  <Text
                    accessibilityLabel="tương đương"
                    style={{ ...body, fontFamily: fonts.bold }}
                  >
                    {pair.separatorSymbol}
                  </Text>
                  <Text style={body}>{pair.equivalent}</Text>
                </>
              ) : (
                <Text style={body}>
                  {cleanLaTeXSymbols(evidence.paraphrase)}
                </Text>
              )}
            </View>
          )}
        </View>
      )}
    </View>
  );
}

type WordState = { status: "saving" | "saved" | "error"; message?: string };

/** "Từ vựng trong câu" from `tu_vung`, with a Lưu button per word. */
export function KeyVocabulary({ tuVung }: { tuVung?: string | null }) {
  const words = parseKeyVocabulary(tuVung);
  const { user } = useSession();
  const cache = useQueryClient();
  const [states, setStates] = useState<Record<string, WordState>>({});
  const notebook = useQuery({
    queryKey: ["vocabulary", user?.id],
    queryFn: getWords,
    enabled: !!user && words.length > 0,
  });
  if (!words.length) return null;
  const save = async (word: string) => {
    const key = lookupWord(word);
    setStates((old) => ({ ...old, [word]: { status: "saving" } }));
    try {
      const translation = await translateWord(key);
      const blocked = unsavableReason(translation);
      if (blocked || !translation.translatedText.trim()) {
        setStates((old) => ({
          ...old,
          [word]: {
            status: "error",
            message: blocked || "Chưa tra được nghĩa của từ này.",
          },
        }));
        return;
      }
      const current = notebook.data ?? (await getWords());
      await saveWord(fromTranslation(translation, uuid.v4()), current);
      await cache.invalidateQueries({ queryKey: ["vocabulary", user?.id] });
      setStates((old) => ({ ...old, [word]: { status: "saved" } }));
    } catch (e) {
      setStates((old) => ({
        ...old,
        [word]: { status: "error", message: lookupError(e, errorMessage) },
      }));
    }
  };
  return (
    <View
      style={{
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 16,
        backgroundColor: colors.white,
        padding: 14,
        gap: 4,
      }}
    >
      <Text style={{ ...body, fontFamily: fonts.medium }}>
        Từ vựng trong câu
      </Text>
      {words.map((item, i) => {
        const state = states[item.word];
        const saved =
          state?.status === "saved" ||
          !!findExisting(notebook.data, lookupWord(item.word));
        return (
          <View
            key={`${item.word}-${i}`}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              minHeight: 48,
            }}
          >
            <View style={{ flex: 1, paddingVertical: 6 }}>
              <Text style={{ ...body, fontFamily: fonts.medium }}>
                {item.word}
              </Text>
              {!!item.meaning && (
                <Text style={{ ...body, color: colors.textSecondary }}>
                  {item.meaning}
                </Text>
              )}
              {state?.status === "error" && (
                <Text style={{ ...label, color: colors.red }}>
                  {state.message}
                </Text>
              )}
            </View>
            {user &&
              (saved ? (
                <Text style={{ ...label, color: colors.green }}>Đã lưu</Text>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Lưu từ ${item.word}`}
                  disabled={state?.status === "saving"}
                  onPress={() => void save(item.word)}
                  style={{
                    minWidth: 64,
                    minHeight: 44,
                    alignItems: "center",
                    justifyContent: "center",
                    paddingHorizontal: 12,
                    borderRadius: 12,
                    backgroundColor: colors.blue,
                  }}
                >
                  <Text style={{ ...body, fontFamily: fonts.medium }}>
                    {state?.status === "saving"
                      ? "Đang lưu…"
                      : state?.status === "error"
                        ? "Thử lại"
                        : "Lưu"}
                  </Text>
                </Pressable>
              ))}
          </View>
        );
      })}
      {!user && (
        <Copy small muted>
          Đăng nhập để lưu từ vào sổ tay.
        </Copy>
      )}
    </View>
  );
}
