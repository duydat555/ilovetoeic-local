import React, { useState } from "react";
import { View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Detail, LoadState } from "../components/detail";
import { Segmented, PickRow, Chip } from "../components/sheet-ui";
import { PrimaryButton, TextButton } from "../components/figma-ui";
import { Copy } from "../components/ui";
import { useSession } from "../core/session";
import { getWords, wordKey } from "../services/vocabulary";
import { getTopics, topicWords } from "../services/vocabulary-topics";
import {
  systemDeck,
  systemVocabularyService,
} from "../services/systemVocabulary";
import type { StudyMode } from "../features/vocabulary-study";
import { eligibleForMode, MATCH_MIN_WORDS } from "../features/vocabulary-games";
export default function StudySetup() {
  const { topicId, systemTopicId } = useLocalSearchParams<{
    topicId?: string;
    systemTopicId?: string;
  }>();
  const { user } = useSession();
  const [mode, setMode] = useState<StudyMode>("flashcards");
  const [count, setCount] = useState("10");
  const [scope, setScope] = useState("review");
  const q = useQuery({
    queryKey: ["vocabulary", user?.id],
    queryFn: getWords,
    enabled: !!user,
  });
  const topics = useQuery({
    queryKey: ["vocabulary-topics", user?.id],
    queryFn: getTopics,
    enabled: !!user && !!topicId && !systemTopicId,
  });
  const system = useQuery({
    queryKey: ["topic-words", systemTopicId],
    queryFn: () => systemVocabularyService.getTopicWords(systemTopicId!),
    enabled: !!user && !!systemTopicId,
  });
  const topic = topics.data?.find((t) => t.id === topicId);
  const words = systemTopicId
    ? systemDeck(system.data?.words ?? [])
    : topicId
      ? topic
        ? topicWords(topic, q.data ?? [])
        : []
      : (q.data ?? []);
  const inScope = words.filter((w) => scope === "all" || !w.remembered);
  const eligible =
    mode === "cloze"
      ? inScope.filter((w) => eligibleForMode(mode, w))
      : inScope;
  // Choice games need other words to build wrong options from.
  const distinctWords = new Set(words.map((w) => wordKey(w.word))).size;
  const enough =
    eligible.length >= (mode === "meaning" ? 2 : 1) &&
    (mode !== "meaning" ||
      new Set(eligible.map((w) => w.meaningVi.trim())).size >= 2) &&
    (mode !== "recall" && mode !== "cloze" ? true : distinctWords >= 2);
  const matchable = new Set(
    words.filter((w) => w.word.trim() && w.meaningVi.trim()).map((w) => w.id),
  ).size;
  const content = (
    <>
      <Copy muted>
        {system.data?.topicName || topic?.name || "Sổ tay"} · {eligible.length}{" "}
        từ khả dụng
      </Copy>
      <Segmented
        options={[
          { key: "review", label: "Cần ôn" },
          { key: "all", label: "Tất cả" },
        ]}
        value={scope}
        onChange={setScope}
      />
      {(
        [
          {
            key: "flashcards",
            title: "Thẻ ghi nhớ",
            note: "Lật thẻ và tự đánh giá",
          },
          {
            key: "meaning",
            title: "Chọn nghĩa",
            note: "Từ tiếng Anh → nghĩa tiếng Việt",
          },
          {
            key: "typing",
            title: "Nhớ mặt chữ",
            note: "Nghĩa tiếng Việt → gõ từ",
          },
          {
            key: "listening",
            title: "Nghe – viết",
            note: "Nghe phát âm rồi gõ lại từ",
          },
          {
            key: "recall",
            title: "Chọn từ tiếng Anh",
            note: "Nghĩa tiếng Việt → chọn từ đúng",
          },
          {
            key: "scramble",
            title: "Sắp xếp chữ cái",
            note: "Ghép các chữ cái thành từ",
          },
          {
            key: "fill",
            title: "Điền khuyết",
            note: "Điền những chữ còn thiếu",
          },
          {
            key: "cloze",
            title: "Điền vào câu",
            note: "Chọn từ cho chỗ trống trong câu ví dụ",
          },
          {
            key: "guess",
            title: "Đoán từ",
            note: "Gõ từ, có thể xin thêm gợi ý",
          },
        ] as const
      ).map((item) => (
        <PickRow
          key={item.key}
          title={item.title}
          note={item.note}
          selected={mode === item.key}
          onPress={() => setMode(item.key)}
        />
      ))}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {["10", "15", "20", "0"].map((n) => (
          <Chip
            key={n}
            label={n === "0" ? "Tất cả" : `${n} từ`}
            selected={count === n}
            onPress={() => setCount(n)}
          />
        ))}
      </View>
      {!enough && (
        <Copy muted>
          {mode === "meaning"
            ? "Cần ít nhất hai từ có nghĩa khác nhau. Chọn Tất cả hoặc thêm từ để luyện."
            : mode === "cloze"
              ? "Cần từ có câu ví dụ chứa chính từ đó, và ít nhất hai từ trong sổ tay. Chọn Tất cả hoặc thêm câu ví dụ cho từ."
              : mode === "recall"
                ? "Cần ít nhất hai từ khác nhau để tạo lựa chọn."
                : "Chưa có từ phù hợp. Chọn Tất cả hoặc thêm từ vào sổ tay."}
        </Copy>
      )}
      <PrimaryButton
        title="Bắt đầu"
        disabled={!enough}
        onPress={() =>
          router.push({
            pathname:
              mode === "flashcards" ? "/flashcards" : "/vocabulary-quiz",
            params: {
              topicId: topicId || "",
              systemTopicId: systemTopicId || "",
              mode,
              count,
              reviewOnly: scope === "review" ? "1" : "0",
            },
          })
        }
      />
      <TextButton
        title="Chơi Ghép từ"
        disabled={matchable < MATCH_MIN_WORDS}
        onPress={() =>
          router.push({
            pathname: "/vocabulary-match",
            params: {
              topicId: topicId || "",
              systemTopicId: systemTopicId || "",
            },
          })
        }
      />
      {matchable < MATCH_MIN_WORDS && (
        <Copy small muted>
          Ghép từ cần ít nhất 3 từ.
        </Copy>
      )}
    </>
  );
  return (
    <Detail title="Luyện tập từ vựng" auth>
      <LoadState query={q}>
        {systemTopicId ? (
          <LoadState query={system} empty={!system.data?.words.length}>
            {content}
          </LoadState>
        ) : topicId ? (
          <LoadState query={topics} empty={topics.isSuccess && !topic}>
            {content}
          </LoadState>
        ) : (
          content
        )}
      </LoadState>
    </Detail>
  );
}
