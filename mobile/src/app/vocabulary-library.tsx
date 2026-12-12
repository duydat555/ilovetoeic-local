import React, { useEffect, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Alert, View } from "react-native";
import { Detail, LoadState, Row } from "../components/detail";
import { Volume2 } from "lucide-react-native";
import {
  ActionButton,
  ActionRow,
  SearchBox,
  SelectField,
} from "../components/actions";
import { Card, Copy, Title } from "../components/ui";
import { systemVocabularyService as service } from "../services/systemVocabulary";
import {
  SPEECH_ERROR,
  playPronunciation,
  stopPronunciation,
  useAccent,
} from "../services/pronunciation";
import { joinParts } from "../features/vocabulary-study";
import { useSession } from "../core/session";
import { errorMessage } from "../core/api";
export default function VocabularyLibrary() {
  const params = useLocalSearchParams<{
    setId?: string;
    topicId?: string;
    category?: string;
  }>();
  const { setId, topicId } = params;
  const { user } = useSession();
  const cache = useQueryClient();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState(
    service.categories.some((c) => c.key === params.category)
      ? params.category!
      : "all",
  );
  const [accent, setAccent] = useAccent();
  useEffect(() => () => stopPronunciation(), []);
  const sets = useQuery({
    queryKey: ["vocabulary-sets", category],
    queryFn: () => service.getSets(category),
    enabled: !setId && !topicId,
  });
  const set = useQuery({
    queryKey: ["vocabulary-set", setId],
    queryFn: () => service.getSetDetail(setId!),
    enabled: !!setId && !topicId,
  });
  const words = useQuery({
    queryKey: ["topic-words", topicId],
    queryFn: () => service.getTopicWords(topicId!),
    enabled: !!topicId,
  });
  const bookmark = useMutation({
    mutationFn: (id: string) => service.bookmarkWord(id),
    onSuccess: async () => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["topic-words", topicId] }),
        cache.invalidateQueries({ queryKey: ["vocabulary", user?.id] }),
      ]);
    },
    onError: (e) => Alert.alert("Chưa lưu được từ", errorMessage(e)),
  });
  const term = search.trim().toLocaleLowerCase("vi");
  return (
    <Detail
      title={words.data?.topicName || set.data?.name || "Thư viện từ vựng"}
    >
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        <SearchBox
          accessibilityLabel="Tìm kiếm"
          value={search}
          onChangeText={setSearch}
          placeholder="Tìm từ hoặc chủ đề…"
          style={{ flex: 1 }}
        />
        {!topicId && !setId && (
          <SelectField
            label="Nhóm bộ từ"
            value={category}
            options={service.categories.map((c) => ({
              value: c.key as string,
              label: c.label,
            }))}
            onChange={setCategory}
            style={{ minWidth: 110 }}
          />
        )}
      </View>
      {topicId ? (
        <LoadState query={words} empty={!words.data?.words.length}>
          <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
            <ActionButton
              title={user ? "Học chủ đề này" : "Đăng nhập để học chủ đề này"}
              variant="primary"
              style={{ flex: 1 }}
              onPress={() =>
                user
                  ? router.push({
                      pathname: "/vocabulary-study",
                      params: { systemTopicId: topicId },
                    })
                  : router.push("/login")
              }
            />
            <SelectField
              label="Giọng đọc"
              value={accent}
              options={[
                { value: "US", label: "Giọng Mỹ" },
                { value: "UK", label: "Giọng Anh" },
              ]}
              onChange={setAccent}
            />
          </View>
          {words.data?.words
            .filter((w) =>
              `${w.word} ${w.meaningVi}`.toLocaleLowerCase("vi").includes(term),
            )
            .map((w) => (
              <Card key={w.id} style={{ gap: 12 }}>
                <Title small>{w.word}</Title>
                {!!joinParts(w.phonetic, w.partOfSpeech) && (
                  <Copy muted>{joinParts(w.phonetic, w.partOfSpeech)}</Copy>
                )}
                <Copy>{w.meaningVi}</Copy>
                {!!w.exampleEn && <Copy muted>{w.exampleEn}</Copy>}
                <ActionRow>
                  <ActionButton
                    title="Nghe phát âm"
                    icon={Volume2}
                    onPress={() =>
                      playPronunciation(w, accent, () =>
                        Alert.alert(SPEECH_ERROR.title, SPEECH_ERROR.message),
                      )
                    }
                  />
                  {user ? (
                    <ActionButton
                      title={w.bookmarked ? "Bỏ lưu từ" : "Lưu vào sổ tay"}
                      variant="primary"
                      disabled={bookmark.isPending}
                      onPress={() => bookmark.mutate(w.id)}
                    />
                  ) : null}
                </ActionRow>
              </Card>
            ))}
        </LoadState>
      ) : setId ? (
        <LoadState query={set} empty={!set.data?.topics?.length}>
          {set.data?.topics
            ?.filter((t) => t.name.toLocaleLowerCase("vi").includes(term))
            .map((t) => (
              <Row
                key={t.id}
                title={t.name}
                right={`${t.total_words} từ`}
                onPress={() =>
                  router.push({
                    pathname: "/vocabulary-library",
                    params: { setId, topicId: t.id },
                  })
                }
              />
            ))}
        </LoadState>
      ) : (
        <>
          <LoadState
            query={sets}
            empty={!sets.data?.length}
            emptyText="Chưa có bộ từ trong mục này."
          >
            {sets.data
              ?.filter((s) =>
                `${s.name} ${s.description || ""}`
                  .toLocaleLowerCase("vi")
                  .includes(term),
              )
              .map((s) => (
                <Row
                  key={s.id}
                  title={s.name}
                  subtitle={s.description}
                  right={`${s.total_words} từ`}
                  onPress={() =>
                    router.push({
                      pathname: "/vocabulary-library",
                      params: { setId: s.id },
                    })
                  }
                />
              ))}
          </LoadState>
        </>
      )}
    </Detail>
  );
}
