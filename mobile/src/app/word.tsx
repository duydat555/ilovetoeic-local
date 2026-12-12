import React, { useEffect, useState } from "react";
import { Alert, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { uuid } from "expo";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Detail, LoadState, Field, Chips } from "../components/detail";
import { Segmented } from "../components/sheet-ui";
import { ActionButton } from "../components/actions";
import { Copy, Button } from "../components/ui";
import { ToggleRow } from "../components/toggle";
import { colors, fonts } from "../core/theme";
import {
  DEFAULT_TOPIC,
  findExisting,
  getWords,
  lookupError,
  saveWord,
  translateWord,
  unsavableReason,
  type SavedWord,
} from "../services/vocabulary";
import {
  SPEECH_ERROR,
  playPronunciation,
  stopPronunciation,
  useAccent,
} from "../services/pronunciation";
import { api, errorMessage } from "../core/api";
import { useSession } from "../core/session";
export default function Word() {
  const { id, word, meaning } = useLocalSearchParams<{
    id?: string;
    word?: string;
    meaning?: string;
  }>();
  const { user } = useSession();
  const q = useQuery({
    queryKey: ["vocabulary", user?.id],
    queryFn: getWords,
    enabled: !!user,
  });
  return (
    <Detail title={id ? "Chi tiết từ vựng" : "Thêm từ mới"} auth>
      {id ? (
        <LoadState query={q} empty={!q.data?.some((w) => w.id === id)}>
          {q.data?.find((w) => w.id === id) && (
            <WordForm initial={q.data.find((w) => w.id === id)!} />
          )}
        </LoadState>
      ) : (
        <NewWord word={word} meaning={meaning} />
      )}
    </Detail>
  );
}
function NewWord({
  word = "",
  meaning = "",
}: {
  word?: string;
  meaning?: string;
}) {
  const [initial] = useState<SavedWord>(() => ({
    id: uuid.v4(),
    word,
    meaningVi: meaning,
    phonetic: "",
    partOfSpeech: "",
    topicId: DEFAULT_TOPIC.id,
    topicName: DEFAULT_TOPIC.name,
    exampleEn: "",
    exampleVi: "",
    remembered: false,
    bookmarked: true,
    aiSource: "local",
    difficulty: "medium",
    createdAt: new Date().toISOString(),
  }));
  return <WordForm initial={initial} isNew />;
}
export function WordForm({
  initial,
  isNew = false,
}: {
  initial: SavedWord;
  isNew?: boolean;
}) {
  const { user } = useSession();
  const cache = useQueryClient();
  const [value, setValue] = useState(initial);
  const [accent, setAccent] = useAccent();
  const [notice, setNotice] = useState("");
  const notebook = useQuery({
    queryKey: ["vocabulary", user?.id],
    queryFn: getWords,
    enabled: !!user && isNew,
  });
  const duplicate = isNew ? findExisting(notebook.data, value.word) : undefined;
  useEffect(() => () => stopPronunciation(), []);
  const autofill = useMutation({
    mutationFn: () => translateWord(value.word),
    onSuccess: (t) => {
      const blocked = unsavableReason(t);
      if (blocked) {
        setNotice(blocked);
        return;
      }
      setNotice("Đã điền các ô còn trống. Bạn có thể sửa lại trước khi lưu.");
      setValue((v) => ({
        ...v,
        phonetic: v.phonetic || t.phonetic,
        partOfSpeech: v.partOfSpeech || t.partOfSpeech,
        meaningVi: v.meaningVi || t.translatedText,
        definitionEn: v.definitionEn || t.definitionEn,
        exampleEn: v.exampleEn || t.examples[0]?.en || "",
        exampleVi: v.exampleVi || t.examples[0]?.vi || "",
        synonyms: v.synonyms?.length ? v.synonyms : t.synonyms,
        audioUrl: v.audioUrl || t.audioUs,
        audioUk: v.audioUk || t.audioUk,
        aiSource: "gemini",
      }));
    },
  });
  const save = useMutation({
    mutationFn: async () => {
      if (!isNew) return saveWord(value, []);
      // A new entry with a spelling already in the notebook updates that word
      // (same ID, progress, note and topic) instead of replacing it.
      const words = await cache.fetchQuery({
        queryKey: ["vocabulary", user?.id],
        queryFn: getWords,
        staleTime: 15_000,
      });
      return saveWord(value, words);
    },
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ["vocabulary", user?.id] });
      router.back();
    },
  });
  const remove = useMutation({
    mutationFn: () =>
      api("/vocabulary/" + encodeURIComponent(value.id), { method: "DELETE" }),
    onSuccess: () => {
      void cache.invalidateQueries({ queryKey: ["vocabulary", user?.id] });
      router.back();
    },
  });
  return (
    <View style={{ gap: 14 }}>
      <Group title="Từ vựng">
        <Field
          compact
          label="Từ tiếng Anh"
          value={value.word}
          maxLength={100}
          autoCapitalize="none"
          autoCorrect={false}
          editable={isNew}
          onChangeText={(word) => {
            setNotice("");
            setValue({ ...value, word });
          }}
        />
        {!isNew && (
          <Copy small muted>
            Muốn đổi cách viết, hãy thêm từ mới rồi xóa từ này.
          </Copy>
        )}
        {!!duplicate && (
          <Copy small muted>
            Từ này đã có trong sổ tay. Khi lưu, nội dung mới được cập nhật vào
            từ có sẵn; trạng thái đã nhớ, ghi chú và chủ đề của bạn vẫn giữ
            nguyên.
          </Copy>
        )}
        <View style={{ flexDirection: "row", gap: 10 }}>
          {isNew && (
            <View style={{ flex: 1 }}>
              <Button
                title={autofill.isPending ? "Đang tra…" : "Tự điền"}
                secondary
                disabled={autofill.isPending || !value.word.trim()}
                onPress={() => {
                  setNotice("");
                  autofill.mutate();
                }}
              />
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Button
              title="Nghe phát âm"
              secondary
              disabled={!value.word.trim()}
              onPress={() =>
                playPronunciation(value, accent, () =>
                  Alert.alert(SPEECH_ERROR.title, SPEECH_ERROR.message),
                )
              }
            />
          </View>
        </View>
        {autofill.error && (
          <Copy small>{lookupError(autofill.error, errorMessage)}</Copy>
        )}
        {!!notice && (
          <Copy small muted>
            {notice}
          </Copy>
        )}
        <Segmented
          compact
          options={[
            { key: "US", label: "Giọng Mỹ" },
            { key: "UK", label: "Giọng Anh" },
          ]}
          value={accent}
          onChange={setAccent}
        />
      </Group>

      <Group title="Nghĩa và cách dùng">
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Field
            compact
            containerStyle={{ flex: 1 }}
            label="Phiên âm"
            value={value.phonetic}
            onChangeText={(phonetic) => setValue({ ...value, phonetic })}
          />
          <Field
            compact
            containerStyle={{ flex: 1 }}
            label="Từ loại"
            value={value.partOfSpeech}
            onChangeText={(partOfSpeech) =>
              setValue({ ...value, partOfSpeech })
            }
          />
        </View>
        <Field
          compact
          label="Nghĩa tiếng Việt"
          value={value.meaningVi}
          onChangeText={(meaningVi) => setValue({ ...value, meaningVi })}
        />
        <Field
          compact
          lines={2}
          label="Định nghĩa tiếng Anh"
          value={value.definitionEn || ""}
          onChangeText={(definitionEn) => setValue({ ...value, definitionEn })}
          multiline
        />
      </Group>

      <Group title="Ví dụ">
        <Field
          compact
          lines={2}
          label="Ví dụ tiếng Anh"
          value={value.exampleEn}
          onChangeText={(exampleEn) => setValue({ ...value, exampleEn })}
          multiline
        />
        <Field
          compact
          lines={2}
          label="Dịch ví dụ"
          value={value.exampleVi}
          onChangeText={(exampleVi) => setValue({ ...value, exampleVi })}
          multiline
        />
      </Group>

      <Group title="Của riêng bạn">
        <Field
          compact
          lines={2}
          label="Ghi chú"
          value={value.personalNote || ""}
          onChangeText={(personalNote) => setValue({ ...value, personalNote })}
          multiline
        />
        <View style={{ gap: 6 }}>
          <Text style={labelStyle}>Độ khó</Text>
          <Chips
            items={[
              { value: "easy", label: "Dễ" },
              { value: "medium", label: "Vừa" },
              { value: "hard", label: "Khó" },
            ]}
            value={value.difficulty || "medium"}
            onChange={(difficulty) => setValue({ ...value, difficulty })}
          />
        </View>
        <View style={{ borderTopWidth: 1, borderColor: colors.line }}>
          <ToggleRow
            label="Đã nhớ từ này"
            value={value.remembered}
            onValueChange={(remembered) => setValue({ ...value, remembered })}
          />
          <View style={{ height: 1, backgroundColor: colors.line }} />
          <ToggleRow
            label="Đánh dấu từ quan trọng"
            value={!!value.bookmarked}
            onValueChange={(bookmarked) => setValue({ ...value, bookmarked })}
          />
        </View>
      </Group>

      {(save.error || remove.error) && (
        <Copy>{errorMessage(save.error || remove.error)}</Copy>
      )}
      <View style={{ flexDirection: "row", gap: 10 }}>
        <ActionButton
          title="Lưu từ vựng"
          variant="primary"
          style={{ flex: 1 }}
          disabled={
            save.isPending ||
            !value.word.trim() ||
            !value.meaningVi.trim() ||
            (isNew && !!user && notebook.isPending)
          }
          onPress={() => save.mutate()}
        />
        {!isNew && (
          <ActionButton
            title="Xóa khỏi sổ tay"
            variant="danger"
            disabled={remove.isPending}
            onPress={() =>
              Alert.alert("Xóa từ vựng?", value.word, [
                { text: "Giữ lại", style: "cancel" },
                {
                  text: "Xóa từ",
                  style: "destructive",
                  onPress: () => remove.mutate(),
                },
              ])
            }
          />
        )}
      </View>
    </View>
  );
}
const labelStyle = {
  fontFamily: fonts.medium,
  fontSize: 13,
  color: colors.navy,
} as const;
function Group({
  title,
  children,
}: React.PropsWithChildren<{ title: string }>) {
  return (
    <View
      style={{
        backgroundColor: colors.white,
        borderWidth: 1,
        borderColor: colors.border,
        borderRadius: 20,
        padding: 16,
        gap: 12,
      }}
    >
      <Text
        accessibilityRole="header"
        style={{
          fontFamily: fonts.bold,
          fontSize: 15,
          color: colors.navy,
        }}
      >
        {title}
      </Text>
      {children}
    </View>
  );
}
