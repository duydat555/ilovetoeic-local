import React, { useEffect, useState } from "react";
import { Alert, View } from "react-native";
import { PressableScale as Pressable } from "../components/motion";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Volume2 } from "lucide-react-native";
import { router, useLocalSearchParams } from "expo-router";
import { Detail, LoadState } from "../components/detail";
import { getTopics, topicWords } from "../services/vocabulary-topics";
import { prepareDeck } from "../features/vocabulary-study";
import type { SavedWord } from "../services/vocabulary";
import { Card, Title, Copy, Button, ui } from "../components/ui";
import {
  getWords,
  markWord,
  updateNotebookCache,
} from "../services/vocabulary";
import {
  systemDeck,
  systemVocabularyService,
} from "../services/systemVocabulary";
import {
  SPEECH_ERROR,
  playPronunciation,
  stopPronunciation,
  useAccent,
} from "../services/pronunciation";
import { Segmented } from "../components/sheet-ui";
import { useSession } from "../core/session";
import { colors } from "../core/theme";
import { errorMessage } from "../core/api";
export default function Flashcards() {
  const { user } = useSession();
  const p = useLocalSearchParams<{
    topicId?: string;
    systemTopicId?: string;
    count?: string;
    reviewOnly?: string;
  }>();
  const query = useQuery({
    queryKey: ["vocabulary", user?.id],
    queryFn: getWords,
    enabled: !!user,
  });
  const topics = useQuery({
    queryKey: ["vocabulary-topics", user?.id],
    queryFn: getTopics,
    enabled: !!user && !!p.topicId && !p.systemTopicId,
  });
  const system = useQuery({
    queryKey: ["topic-words", p.systemTopicId],
    queryFn: () => systemVocabularyService.getTopicWords(p.systemTopicId!),
    enabled: !!user && !!p.systemTopicId,
  });
  const topic = topics.data?.find((t) => t.id === p.topicId);
  const pool = p.systemTopicId
    ? systemDeck(system.data?.words ?? [])
    : p.topicId
      ? topic
        ? topicWords(topic, query.data ?? [])
        : []
      : (query.data ?? []);
  const content = query.data &&
    (p.systemTopicId ? system.data : !p.topicId || topic) && (
      <Deck
        key={`${user?.id}-${p.systemTopicId || p.topicId || "all"}`}
        pool={pool}
        notebook={query.data}
        count={Number(p.count) || 0}
        reviewOnly={p.reviewOnly === "1"}
      />
    );
  return (
    <Detail title="Ôn từ vựng" auth>
      <LoadState
        query={{
          isPending: query.isPending,
          error: query.data ? null : query.error,
          refetch: query.refetch,
        }}
      >
        {p.systemTopicId ? (
          <LoadState query={system}>{content}</LoadState>
        ) : p.topicId ? (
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
export function Deck({
  pool,
  notebook,
  count,
  reviewOnly,
}: {
  pool: SavedWord[];
  /** Learner's notebook, so a system card updates the existing word. */
  notebook?: SavedWord[];
  count: number;
  reviewOnly: boolean;
}) {
  const { user } = useSession();
  const cache = useQueryClient();
  const [words] = useState(() => prepareDeck(pool, count, reviewOnly));
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [accent, setAccent] = useAccent();
  useEffect(() => () => stopPronunciation(), []);
  const rate = async (known: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      const saved = await markWord(words[index], known, notebook);
      setIndex((i) => i + 1);
      setRevealed(false);
      updateNotebookCache(cache, user?.id, saved);
    } catch (e) {
      Alert.alert("Chưa lưu được lượt ôn", errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 20 }}>
      {!user ? (
        <Button
          title="Đăng nhập để ôn từ"
          onPress={() => router.push("/login")}
        />
      ) : index >= words.length ? (
        <Card style={{ gap: 16 }}>
          <Title small>
            {words.length ? "Bạn đã ôn hết lượt này!" : "Chưa có từ để ôn"}
          </Title>
          <Copy muted>
            {words.length
              ? "Một chút đều đặn giúp bạn nhớ lâu hơn."
              : "Thêm từ vào sổ tay rồi quay lại nhé."}
          </Copy>
          {!!words.length && (
            <Button
              title="Ôn thêm lần nữa"
              onPress={() => {
                setIndex(0);
                setRevealed(false);
              }}
            />
          )}
        </Card>
      ) : (
        <>
          <Copy muted>
            Từ {index + 1} / {words.length}
          </Copy>
          <Segmented
            options={[
              { key: "US", label: "Giọng Mỹ" },
              { key: "UK", label: "Giọng Anh" },
            ]}
            value={accent}
            onChange={setAccent}
          />
          <Card
            color={colors.blue}
            onPress={() => setRevealed((v) => !v)}
            style={{
              minHeight: 330,
              justifyContent: "center",
              alignItems: "center",
              gap: 18,
            }}
          >
            <Copy small muted>
              CHẠM ĐỂ LẬT THẺ
            </Copy>
            <Title>{words[index].word}</Title>
            <Copy muted>{words[index].phonetic}</Copy>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Nghe phát âm"
              style={{
                width: 52,
                height: 52,
                alignItems: "center",
                justifyContent: "center",
              }}
              onPress={() =>
                playPronunciation(words[index], accent, () =>
                  Alert.alert(SPEECH_ERROR.title, SPEECH_ERROR.message),
                )
              }
            >
              <Volume2 color={colors.navy} size={28} />
            </Pressable>
            {revealed && (
              <>
                <Title small>{words[index].meaningVi}</Title>
                <Copy>{words[index].exampleEn}</Copy>
              </>
            )}
          </Card>
          {revealed ? (
            <View style={ui.row}>
              <View style={{ flex: 1 }}>
                <Button
                  secondary
                  title="Cần ôn lại"
                  disabled={busy}
                  onPress={() => rate(false)}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  title="Đã nhớ"
                  disabled={busy}
                  onPress={() => rate(true)}
                />
              </View>
            </View>
          ) : (
            <Button title="Xem nghĩa" onPress={() => setRevealed(true)} />
          )}
        </>
      )}
    </View>
  );
}
