import React, { useState } from "react";
import { View } from "react-native";
import { uuid } from "expo";
import { router, useLocalSearchParams } from "expo-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Detail, Field, LoadState } from "../components/detail";
import { SearchBox } from "../components/actions";
import { Chip } from "../components/sheet-ui";
import { PrimaryButton } from "../components/figma-ui";
import { Copy } from "../components/ui";
import { getWords, type SavedWord } from "../services/vocabulary";
import {
  getTopics,
  saveTopic,
  topicWords,
  type PersonalTopic,
} from "../services/vocabulary-topics";
import { useSession } from "../core/session";
import { errorMessage } from "../core/api";
export default function TopicEditor() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { user } = useSession();
  const q = useQuery({
    queryKey: ["vocabulary", user?.id],
    queryFn: getWords,
    enabled: !!user,
  });
  const topics = useQuery({
    queryKey: ["vocabulary-topics", user?.id],
    queryFn: getTopics,
    enabled: !!user,
  });
  return (
    <Detail title={id ? "Sửa chủ đề" : "Tạo chủ đề"} auth>
      <LoadState query={q}>
        <LoadState
          query={topics}
          empty={!!id && !topics.data?.some((t) => t.id === id)}
        >
          {q.data && topics.data && (
            <TopicForm
              key={`${user?.id}-${id || "new"}`}
              words={q.data}
              initial={topics.data.find((t) => t.id === id)}
            />
          )}
        </LoadState>
      </LoadState>
    </Detail>
  );
}
export function TopicForm({
  words,
  initial,
}: {
  words: SavedWord[];
  initial?: PersonalTopic;
}) {
  const { user } = useSession();
  const cache = useQueryClient();
  const [id] = useState(() => initial?.id || `custom-${uuid.v4()}`);
  const [name, setName] = useState(initial?.name || "");
  const [description, setDescription] = useState(initial?.description || "");
  const [selected, setSelected] = useState(
    () =>
      new Set(
        initial
          ? [...initial.wordIds, ...topicWords(initial, words).map((w) => w.id)]
          : [],
      ),
  );
  const [search, setSearch] = useState("");
  const save = useMutation({
    mutationFn: () =>
      saveTopic({
        id,
        name: name.trim(),
        description: description.trim(),
        icon: initial?.icon || "briefcase",
        wordIds: [...selected],
        createdAt: initial?.createdAt,
      }),
    onSuccess: async () => {
      await cache.invalidateQueries({
        queryKey: ["vocabulary-topics", user?.id],
      });
      router.back();
    },
  });
  return (
    <>
      <Field
        compact
        label="Tên chủ đề"
        value={name}
        onChangeText={setName}
        maxLength={80}
        placeholder="Ví dụ: Từ vựng công sở"
      />
      <Field
        compact
        lines={2}
        label="Mô tả"
        value={description}
        onChangeText={setDescription}
        maxLength={180}
        multiline
      />
      <Copy small muted>
        Chọn từ trong Sổ tay · {selected.size} từ đã chọn
      </Copy>
      <SearchBox
        accessibilityLabel="Chọn từ trong Sổ tay"
        value={search}
        onChangeText={setSearch}
        placeholder="Tìm từ tiếng Anh"
      />
      <View>
        {words
          .filter((w) => w.word.toLowerCase().includes(search.toLowerCase()))
          .slice(0, 50)
          .map((item) => (
            <View key={item.id} style={{ marginBottom: 8 }}>
              <Chip
                label={`${item.word} · ${item.meaningVi}${item.topicId === id ? " · Từ gốc" : ""}`}
                selected={selected.has(item.id)}
                onPress={() =>
                  setSelected((prev) => {
                    const next = new Set(prev);
                    if (next.has(item.id) && item.topicId !== id)
                      next.delete(item.id);
                    else next.add(item.id);
                    return next;
                  })
                }
              />
            </View>
          ))}
      </View>
      <Copy small muted>
        Tìm tên từ để chọn thêm. Mỗi lần hiển thị tối đa 50 kết quả. Từ gốc của
        chủ đề được giữ lại.
      </Copy>
      {save.error && <Copy>{errorMessage(save.error)}</Copy>}
      <PrimaryButton
        title={initial ? "Lưu chủ đề" : "Tạo chủ đề"}
        loading={save.isPending}
        disabled={!name.trim()}
        onPress={() => save.mutate()}
      />
    </>
  );
}
