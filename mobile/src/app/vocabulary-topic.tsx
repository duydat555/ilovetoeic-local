import React, { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  View,
} from "react-native";
import { uuid } from "expo";
import { Check } from "lucide-react-native";
import { router, Stack, useLocalSearchParams, usePathname } from "expo-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Detail, Field, LoadState } from "../components/detail";
import { ActionButton, SearchBox } from "../components/actions";
import { PressableScale as Pressable } from "../components/motion";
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
import { useFeatureFlags, featureForPath } from "../core/features";
import { colors, fonts, radius } from "../core/theme";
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
  const path = usePathname();
  const feature = featureForPath(path);
  const flags = useFeatureFlags();
  const { ready } = useSession();
  const title = id ? "Sửa chủ đề" : "Tạo chủ đề";
  const open =
    ready &&
    !!user &&
    !(feature && (flags.loading || !!flags.error || !flags.allowed(feature)));
  // Not signed in / feature closed: the shared gate explains it.
  if (!open) return <Detail title={title} auth />;
  return (
    <>
      <Stack.Screen options={{ title }} />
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
    </>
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
  const [onlySelected, setOnlySelected] = useState(false);
  const needle = search.trim().toLowerCase();
  const matches = words.filter(
    (w) =>
      (!onlySelected || selected.has(w.id)) &&
      (!needle ||
        w.word.toLowerCase().includes(needle) ||
        w.meaningVi.toLowerCase().includes(needle)),
  );
  const shown = matches.slice(0, 50);
  const toggle = (item: SavedWord) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(item.id) && item.topicId !== id) next.delete(item.id);
      else next.add(item.id);
      return next;
    });
  return (
    <AndroidAvoiding>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{ padding: 20, paddingBottom: 24, gap: 16 }}
      >
        <View
          style={{
            gap: 12,
            padding: 16,
            borderRadius: radius.lg,
            borderCurve: "continuous",
            backgroundColor: colors.canvas,
          }}
        >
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
        </View>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Text
            style={{
              fontFamily: fonts.bold,
              fontSize: 18,
              lineHeight: 26,
              color: colors.navy,
            }}
          >
            Từ trong chủ đề
          </Text>
          <View
            style={{
              minHeight: 28,
              paddingHorizontal: 12,
              borderRadius: 14,
              justifyContent: "center",
              backgroundColor: selected.size ? colors.yellow : colors.canvas,
            }}
          >
            <Text
              accessibilityLabel={`${selected.size} từ đã chọn`}
              style={{
                fontFamily: fonts.bold,
                fontSize: 13,
                color: colors.navy,
                fontVariant: ["tabular-nums"],
              }}
            >
              {selected.size} từ
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <SearchBox
            style={{ flex: 1 }}
            accessibilityLabel="Chọn từ trong Sổ tay"
            value={search}
            onChangeText={setSearch}
            placeholder="Tìm trong Sổ tay"
          />
          <ActionButton
            title={`Đã chọn`}
            icon={Check}
            variant={onlySelected ? "primary" : "secondary"}
            accessibilityLabel="Chỉ hiện từ đã chọn"
            onPress={() => setOnlySelected((v) => !v)}
          />
        </View>
        <View style={{ gap: 8 }}>
          {shown.map((item) => (
            <WordPick
              key={item.id}
              word={item.word}
              meaning={item.meaningVi}
              original={item.topicId === id}
              selected={selected.has(item.id)}
              onPress={() => toggle(item)}
            />
          ))}
          {words.length === 0 && (
            <Copy muted>
              Sổ tay chưa có từ nào. Hãy lưu từ vào Sổ tay trước, rồi quay lại
              đây để gom thành chủ đề.
            </Copy>
          )}
          {words.length > 0 && matches.length === 0 && (
            <Copy muted>Không có từ phù hợp.</Copy>
          )}
          {matches.length > shown.length && (
            <Copy small muted>
              Đang hiện {shown.length}/{matches.length} từ. Tìm theo tên để thu
              hẹp. Từ gốc của chủ đề luôn được giữ lại.
            </Copy>
          )}
        </View>
        {save.error && <Copy>{errorMessage(save.error)}</Copy>}
      </ScrollView>
      <View
        style={{
          paddingHorizontal: 20,
          paddingTop: 10,
          paddingBottom: 24,
          borderTopWidth: 1,
          borderTopColor: colors.line,
          backgroundColor: "white",
        }}
      >
        <PrimaryButton
          title={initial ? "Lưu chủ đề" : "Tạo chủ đề"}
          loading={save.isPending}
          disabled={!name.trim()}
          onPress={() => save.mutate()}
        />
      </View>
    </AndroidAvoiding>
  );
}

/** iOS uses the scroll view keyboard insets; Android shrinks the screen. */
function AndroidAvoiding({ children }: React.PropsWithChildren) {
  return Platform.OS === "android" ? (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="height">
      {children}
    </KeyboardAvoidingView>
  ) : (
    <View style={{ flex: 1 }}>{children}</View>
  );
}

/** One selectable word: round check, word, meaning. The whole row is the tap target. */
function WordPick({
  word,
  meaning,
  original,
  selected,
  onPress,
}: {
  word: string;
  meaning: string;
  original: boolean;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={`${word}${original ? ", từ gốc" : ""}`}
      accessibilityState={{ checked: selected }}
      onPress={onPress}
      style={{
        minHeight: 60,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: 16,
        borderCurve: "continuous",
        borderWidth: 2,
        borderColor: selected ? colors.navy : "transparent",
        backgroundColor: selected ? colors.softYellow : colors.canvas,
      }}
    >
      <View
        style={{
          width: 26,
          height: 26,
          borderRadius: 13,
          borderWidth: 2,
          borderColor: selected ? colors.navy : colors.trackOff,
          backgroundColor: selected ? colors.navy : colors.white,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {selected && <Check color="white" size={16} />}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text
          numberOfLines={1}
          style={{ fontFamily: fonts.bold, fontSize: 16, color: colors.navy }}
        >
          {word}
        </Text>
        <Text
          numberOfLines={1}
          style={{
            fontFamily: fonts.regular,
            fontSize: 13,
            color: colors.textSecondary,
          }}
        >
          {meaning}
        </Text>
      </View>
      {original && (
        <View
          style={{
            minHeight: 24,
            paddingHorizontal: 8,
            borderRadius: 12,
            justifyContent: "center",
            backgroundColor: colors.white,
          }}
        >
          <Text
            style={{
              fontFamily: fonts.medium,
              fontSize: 12,
              color: colors.navy,
            }}
          >
            Từ gốc
          </Text>
        </View>
      )}
    </Pressable>
  );
}
