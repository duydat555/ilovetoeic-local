import React, { useEffect, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  View,
} from "react-native";
import { router, Stack, useLocalSearchParams, usePathname } from "expo-router";
import {
  BookSearch,
  ChevronDown,
  ChevronUp,
  Info,
  Trash2,
  Volume2,
} from "lucide-react-native";
import { uuid } from "expo";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Detail, LoadState, Field } from "../components/detail";
import { HeaderBack, tint } from "../components/dash";
import { PressableScale as Pressable } from "../components/motion";
import { Segmented } from "../components/sheet-ui";
import { ActionButton, ActionRow } from "../components/actions";
import { Copy } from "../components/ui";
import { ToggleRow } from "../components/toggle";
import { colors, fonts, radius } from "../core/theme";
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
import { useFeatureFlags, featureForPath } from "../core/features";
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
  const { ready } = useSession();
  const flags = useFeatureFlags();
  const feature = featureForPath(usePathname());
  const title = id ? "Chi tiết từ vựng" : "Thêm từ mới";
  const open =
    ready &&
    !!user &&
    !(feature && (flags.loading || !!flags.error || !flags.allowed(feature)));
  // Not signed in / feature closed: the shared gate explains it.
  if (!open) return <Detail title={title} auth />;
  return (
    <View style={{ flex: 1, backgroundColor: "white" }}>
      <Stack.Screen options={{ headerShown: false, statusBarStyle: "light" }} />
      <View
        style={{
          height: 192,
          paddingHorizontal: 20,
          paddingTop: 56,
          experimental_backgroundImage: `linear-gradient(to right, ${colors.hero}, ${tint.heroEnd})`,
          backgroundColor: colors.hero,
        }}
      >
        <HeaderBack label="Từ vựng" fallback="/(tabs)/vocabulary" />
        <Text
          accessibilityRole="header"
          style={{
            marginTop: 4,
            fontFamily: fonts.bold,
            fontSize: 26,
            lineHeight: 34,
            color: "white",
          }}
        >
          {title}
        </Text>
        <Text
          style={{
            fontFamily: fonts.regular,
            fontSize: 14,
            color: "#DDE5F2",
          }}
        >
          {id ? "Sửa nghĩa, ví dụ và ghi chú" : "Lưu vào Sổ tay của bạn"}
        </Text>
      </View>
      <View
        style={{
          flex: 1,
          marginTop: -32,
          backgroundColor: "white",
          borderTopLeftRadius: radius.sheet,
          borderTopRightRadius: radius.sheet,
          borderCurve: "continuous",
          overflow: "hidden",
        }}
      >
        {id ? (
          <LoadState query={q} empty={!q.data?.some((w) => w.id === id)}>
            {q.data?.find((w) => w.id === id) && (
              <WordForm initial={q.data.find((w) => w.id === id)!} />
            )}
          </LoadState>
        ) : (
          <NewWord word={word} meaning={meaning} />
        )}
      </View>
    </View>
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
  const hasExample = !!(value.exampleEn || value.exampleVi);
  const canSave =
    !save.isPending &&
    !!value.word.trim() &&
    !!value.meaningVi.trim() &&
    !(isNew && !!user && notebook.isPending);
  return (
    <AndroidAvoiding>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{
          padding: 20,
          paddingTop: 24,
          paddingBottom: 24,
          gap: 16,
        }}
      >
        <View
          style={{
            gap: 12,
            padding: 16,
            borderRadius: radius.lg,
            borderCurve: "continuous",
            backgroundColor: colors.blue,
          }}
        >
          <Field
            label="Từ tiếng Anh"
            value={value.word}
            maxLength={100}
            autoCapitalize="none"
            autoCorrect={false}
            editable={isNew}
            placeholder="Ví dụ: negotiate"
            style={{
              fontFamily: fonts.bold,
              fontSize: 22,
              minHeight: 56,
              backgroundColor: colors.white,
            }}
            onChangeText={(word) => {
              setNotice("");
              setValue({ ...value, word });
            }}
          />
          <ActionRow>
            {isNew && (
              <ActionButton
                title={autofill.isPending ? "Đang tra…" : "Tự điền"}
                icon={BookSearch}
                variant="primary"
                disabled={autofill.isPending || !value.word.trim()}
                onPress={() => {
                  setNotice("");
                  autofill.mutate();
                }}
              />
            )}
            <ActionButton
              title="Nghe phát âm"
              icon={Volume2}
              disabled={!value.word.trim()}
              onPress={() =>
                playPronunciation(value, accent, () =>
                  Alert.alert(SPEECH_ERROR.title, SPEECH_ERROR.message),
                )
              }
            />
          </ActionRow>
          <Segmented
            compact
            options={[
              { key: "US", label: "Giọng Mỹ" },
              { key: "UK", label: "Giọng Anh" },
            ]}
            value={accent}
            onChange={setAccent}
          />
          {!isNew && (
            <Notice>Muốn đổi cách viết, hãy thêm từ mới rồi xóa từ này.</Notice>
          )}
          {!!duplicate && (
            <Notice>
              Từ này đã có trong sổ tay. Khi lưu, nội dung mới được cập nhật vào
              từ có sẵn; trạng thái đã nhớ, ghi chú và chủ đề của bạn vẫn giữ
              nguyên.
            </Notice>
          )}
          {autofill.error && (
            <Notice tone="error">
              {lookupError(autofill.error, errorMessage)}
            </Notice>
          )}
          {!!notice && <Notice>{notice}</Notice>}
        </View>

        <Group title="Nghĩa và cách dùng">
          <Field
            compact
            style={onCard}
            label="Nghĩa tiếng Việt"
            multiline
            lines={2}
            value={value.meaningVi}
            placeholder="Bắt buộc"
            onChangeText={(meaningVi) => setValue({ ...value, meaningVi })}
          />
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Field
              compact
              style={onCard}
              containerStyle={{ flex: 1 }}
              label="Phiên âm"
              value={value.phonetic}
              onChangeText={(phonetic) => setValue({ ...value, phonetic })}
            />
            <Field
              compact
              style={onCard}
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
            style={onCard}
            lines={2}
            label="Định nghĩa tiếng Anh"
            value={value.definitionEn || ""}
            onChangeText={(definitionEn) =>
              setValue({ ...value, definitionEn })
            }
            multiline
          />
        </Group>

        <Fold
          title="Ví dụ"
          summary={hasExample ? "Đã có" : "Chưa có"}
          startOpen={hasExample}
        >
          <Field
            compact
            style={onCard}
            lines={2}
            label="Ví dụ tiếng Anh"
            value={value.exampleEn}
            onChangeText={(exampleEn) => setValue({ ...value, exampleEn })}
            multiline
          />
          <Field
            compact
            style={onCard}
            lines={2}
            label="Dịch ví dụ"
            value={value.exampleVi}
            onChangeText={(exampleVi) => setValue({ ...value, exampleVi })}
            multiline
          />
        </Fold>

        <Fold
          title="Của riêng bạn"
          summary={value.remembered ? "Đã nhớ" : "Ghi chú, độ khó"}
          startOpen={!!value.personalNote}
        >
          <Field
            compact
            style={onCard}
            lines={2}
            label="Ghi chú"
            value={value.personalNote || ""}
            onChangeText={(personalNote) =>
              setValue({ ...value, personalNote })
            }
            multiline
          />
          <View style={{ gap: 6 }}>
            <Text style={labelStyle}>Độ khó</Text>
            <Segmented
              compact
              options={[
                { key: "easy", label: "Dễ" },
                { key: "medium", label: "Vừa" },
                { key: "hard", label: "Khó" },
              ]}
              value={
                (value.difficulty || "medium") as "easy" | "medium" | "hard"
              }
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
        </Fold>

        {(save.error || remove.error) && (
          <Copy>{errorMessage(save.error || remove.error)}</Copy>
        )}
      </ScrollView>
      <View
        style={{
          paddingHorizontal: 20,
          paddingTop: 10,
          paddingBottom: 24,
          gap: 8,
          borderTopWidth: 1,
          borderTopColor: colors.line,
          backgroundColor: "white",
        }}
      >
        {!canSave && !!value.word.trim() && !value.meaningVi.trim() && (
          <Text
            style={{
              fontFamily: fonts.regular,
              fontSize: 13,
              color: colors.muted,
            }}
          >
            Nhập nghĩa tiếng Việt để lưu từ này.
          </Text>
        )}
        <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
          {!isNew && (
            <ActionButton
              title="Xóa khỏi sổ tay"
              accessibilityLabel="Xóa khỏi sổ tay"
              icon={Trash2}
              iconOnly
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
          <ActionButton
            title={save.isPending ? "Đang lưu…" : "Lưu từ vựng"}
            accessibilityLabel="Lưu từ vựng"
            variant="primary"
            style={{ flex: 1, minHeight: 52 }}
            disabled={!canSave}
            onPress={() => save.mutate()}
          />
        </View>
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
/** Short info or error line inside a card. */
function Notice({
  tone = "info",
  children,
}: React.PropsWithChildren<{ tone?: "info" | "error" }>) {
  return (
    <View
      accessibilityRole={tone === "error" ? "alert" : undefined}
      style={{
        flexDirection: "row",
        gap: 8,
        padding: 12,
        borderRadius: 14,
        backgroundColor: tone === "error" ? colors.softRed : colors.white,
      }}
    >
      <Info
        size={18}
        color={tone === "error" ? colors.red : colors.textSecondary}
        style={{ marginTop: 1 }}
      />
      <Text
        style={{
          flex: 1,
          fontFamily: fonts.regular,
          fontSize: 13,
          lineHeight: 19,
          color: colors.navy,
        }}
      >
        {children}
      </Text>
    </View>
  );
}
/** Collapsible group: a header row with a one-line summary. */
function Fold({
  title,
  summary,
  startOpen = false,
  children,
}: React.PropsWithChildren<{
  title: string;
  summary: string;
  startOpen?: boolean;
}>) {
  const [open, setOpen] = useState(startOpen);
  return (
    <View
      style={{
        borderRadius: radius.lg,
        borderCurve: "continuous",
        backgroundColor: colors.canvas,
        overflow: "hidden",
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((v) => !v)}
        style={{
          minHeight: 56,
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          paddingHorizontal: 16,
        }}
      >
        <Text
          style={{
            flex: 1,
            fontFamily: fonts.bold,
            fontSize: 16,
            color: colors.navy,
          }}
        >
          {title}
        </Text>
        <Text
          style={{
            fontFamily: fonts.regular,
            fontSize: 13,
            color: colors.textSecondary,
          }}
        >
          {summary}
        </Text>
        {open ? (
          <ChevronUp color={colors.navy} size={20} />
        ) : (
          <ChevronDown color={colors.navy} size={20} />
        )}
      </Pressable>
      {open && (
        <View style={{ gap: 12, padding: 16, paddingTop: 0 }}>{children}</View>
      )}
    </View>
  );
}
const onCard = { backgroundColor: colors.white } as const;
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
        backgroundColor: colors.canvas,
        borderRadius: radius.lg,
        borderCurve: "continuous",
        padding: 16,
        gap: 12,
      }}
    >
      <Text
        accessibilityRole="header"
        style={{ fontFamily: fonts.bold, fontSize: 16, color: colors.navy }}
      >
        {title}
      </Text>
      {children}
    </View>
  );
}
