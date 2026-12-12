import React, { useEffect, useMemo, useRef, useState } from "react";
import { Alert, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { uuid } from "expo";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Volume2 } from "lucide-react-native";
import { Detail, Field, json } from "../components/detail";
import { ActionButton } from "../components/actions";
import { Copy, Title, Card } from "../components/ui";
import { Chip, Segmented } from "../components/sheet-ui";
import { PressableScale as Pressable } from "../components/motion";
import { api, errorMessage } from "../core/api";
import { useSession } from "../core/session";
import { colors } from "../core/theme";
import {
  fromTranslation,
  getWords,
  lookupError,
  saveWord,
  translateWord,
  unsavableReason,
} from "../services/vocabulary";
import {
  SPEECH_ERROR,
  playPronunciation,
  stopPronunciation,
  useAccent,
} from "../services/pronunciation";
import {
  joinParts,
  lookupCandidates,
  sentenceFor,
} from "../features/vocabulary-study";
import type {
  DictionaryDetailResult,
  DictionaryDetailSection,
  DictionarySynonym,
  WordTranslation,
} from "../../../packages/shared/src/types";

const SECTIONS: { section: DictionaryDetailSection; label: string }[] = [
  { section: "collocations", label: "Cụm từ" },
  { section: "examples", label: "Ví dụ thêm" },
  { section: "synonyms", label: "Đồng nghĩa" },
  { section: "wordFamily", label: "Họ từ" },
];
export default function Dictionary() {
  const params = useLocalSearchParams<{ text?: string; context?: string }>();
  const { user } = useSession();
  const cache = useQueryClient();
  const [text, setText] = useState(params.text || "");
  const [context, setContext] = useState(params.context || "");
  const [accent, setAccent] = useAccent();
  const passage = params.context || "";
  const candidates = useMemo(() => lookupCandidates(passage), [passage]);
  const translate = useMutation({
    mutationFn: (input: { text: string; context: string }) =>
      translateWord(input.text, input.context),
  });
  const detail = useMutation({
    mutationFn: (input: { text: string; section: DictionaryDetailSection }) =>
      api<DictionaryDetailResult>(
        "/translate/details",
        json("POST", {
          text: input.text,
          section: input.section,
          context: context.trim() || "TOEIC",
          source_lang: "en",
          target_lang: "vi",
        }),
      ),
  });
  const save = useMutation({
    mutationFn: async (translation: WordTranslation) => {
      // Always read the current notebook first: saving under a new ID would
      // replace an existing word's progress, note and topic on the server.
      const notebook = await cache.fetchQuery({
        queryKey: ["vocabulary", user?.id],
        queryFn: getWords,
        staleTime: 15_000,
      });
      return saveWord(fromTranslation(translation, uuid.v4()), notebook);
    },
    onSuccess: () =>
      cache.invalidateQueries({ queryKey: ["vocabulary", user?.id] }),
  });
  const lookup = (value: string, ctx = context) => {
    const clean = value.trim();
    if (!clean) return;
    detail.reset();
    save.reset();
    translate.mutate({ text: clean, context: ctx });
  };
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !params.text?.trim()) return;
    started.current = true;
    translate.mutate({
      text: params.text.trim(),
      context: params.context || "",
    });
  }, [params.text, params.context, translate]);
  useEffect(() => () => stopPronunciation(), []);
  const word = translate.data;
  const blocked = word ? unsavableReason(word) : null;
  const headword = word?.sourceText || text.trim();
  const meta = word
    ? joinParts(
        accent === "UK"
          ? word.phoneticUk || word.phonetic
          : word.phoneticUs || word.phonetic,
        blocked ? "" : word.partOfSpeech,
      )
    : "";
  return (
    <Detail title="Từ điển ngữ cảnh">
      <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
        <Field
          compact
          containerStyle={{ flex: 1 }}
          label="Từ hoặc cụm từ"
          value={text}
          onChangeText={setText}
          maxLength={100}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          onSubmitEditing={() => lookup(text)}
        />
        <ActionButton
          title={translate.isPending ? "Đang tra từ…" : "Tra nghĩa"}
          variant="primary"
          style={{ minHeight: 46 }}
          disabled={translate.isPending || !text.trim()}
          onPress={() => lookup(text)}
        />
      </View>
      {!candidates.length && (
        <Field
          compact
          lines={2}
          label="Ngữ cảnh (tùy chọn)"
          value={context}
          onChangeText={setContext}
          placeholder="Câu chứa từ, giúp chọn nghĩa đúng hơn"
          multiline
        />
      )}
      {!!candidates.length && (
        <View style={{ gap: 10 }}>
          <Copy small muted>
            CHẠM VÀO TỪ BẠN MUỐN TRA
          </Copy>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {candidates.map((c) => (
              <Chip
                key={c}
                label={c}
                selected={
                  text.trim().toLocaleLowerCase("en") ===
                  c.toLocaleLowerCase("en")
                }
                onPress={() => {
                  const sentence = sentenceFor(passage, c);
                  setText(c);
                  setContext(sentence);
                  lookup(c, sentence);
                }}
              />
            ))}
          </View>
        </View>
      )}
      {translate.error && (
        <Copy>{lookupError(translate.error, errorMessage)}</Copy>
      )}
      {word && (
        <Card style={{ gap: 14 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Title small>{headword}</Title>
            </View>
            {!blocked && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Nghe phát âm giọng ${accent === "UK" ? "Anh" : "Mỹ"}`}
                style={{
                  width: 48,
                  height: 48,
                  alignItems: "center",
                  justifyContent: "center",
                }}
                onPress={() =>
                  playPronunciation(
                    {
                      word: headword,
                      audioUs: word.audioUs,
                      audioUk: word.audioUk,
                    },
                    accent,
                    () => Alert.alert(SPEECH_ERROR.title, SPEECH_ERROR.message),
                  )
                }
              >
                <Volume2 color={colors.navy} size={26} />
              </Pressable>
            )}
          </View>
          {!blocked && (
            <Segmented
              compact
              options={[
                { key: "US", label: "Giọng Mỹ" },
                { key: "UK", label: "Giọng Anh" },
              ]}
              value={accent}
              onChange={setAccent}
            />
          )}
          {!!meta && <Copy muted>{meta}</Copy>}
          <Copy>{word.translatedText}</Copy>
          {blocked ? (
            <Copy muted>{blocked}</Copy>
          ) : (
            <>
              {!!word.definitionEn && <Copy muted>{word.definitionEn}</Copy>}
              {word.examples.map((e, i) => (
                <Copy key={i}>
                  {e.en}
                  {e.vi ? `\n${e.vi}` : ""}
                </Copy>
              ))}
              {!!word.synonyms.length && (
                <Copy muted>Đồng nghĩa: {word.synonyms.join(", ")}</Copy>
              )}
              {save.data ? (
                <>
                  <Copy>
                    {save.data.isDuplicate
                      ? "Từ này đã có trong sổ tay. Nội dung mới đã được cập nhật, tiến độ và ghi chú của bạn vẫn giữ nguyên."
                      : "Đã lưu vào sổ tay."}
                  </Copy>
                  <ActionButton
                    title="Mở trong sổ tay"
                    onPress={() =>
                      router.push({
                        pathname: "/word",
                        params: { id: save.data.word.id },
                      })
                    }
                  />
                </>
              ) : user ? (
                <>
                  {save.error && <Copy>{errorMessage(save.error)}</Copy>}
                  <ActionButton
                    title={save.isPending ? "Đang lưu…" : "Lưu vào sổ tay"}
                    variant="primary"
                    disabled={save.isPending || !word.translatedText.trim()}
                    onPress={() => save.mutate(word)}
                  />
                </>
              ) : (
                <ActionButton
                  title="Đăng nhập để lưu từ"
                  onPress={() => router.push("/login")}
                />
              )}
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {SECTIONS.map((s) => (
                  <Chip
                    key={s.section}
                    label={s.label}
                    selected={detail.variables?.section === s.section}
                    onPress={() => {
                      if (!detail.isPending)
                        detail.mutate({ text: headword, section: s.section });
                    }}
                  />
                ))}
              </View>
            </>
          )}
        </Card>
      )}
      {detail.isPending && <Copy muted>Đang tải thêm…</Copy>}
      {detail.error && <Copy>{lookupError(detail.error, errorMessage)}</Copy>}
      {detail.data && <DetailItems result={detail.data} />}
    </Detail>
  );
}

function DetailItems({ result }: { result: DictionaryDetailResult }) {
  const translated: DictionarySynonym[] | undefined =
    result.translated_items ?? result.translatedItems;
  if (result.section === "synonyms" && translated?.length)
    return (
      <>
        {translated.map((item, i) => (
          <Card key={i}>
            <Copy>{joinParts(item.word, item.meaningVi)}</Copy>
          </Card>
        ))}
      </>
    );
  if (!result.items?.length)
    return (
      <Card>
        <Copy muted>Chưa có thêm thông tin cho mục này.</Copy>
      </Card>
    );
  return (
    <>
      {result.items.map((item, i) => (
        <Card key={i}>
          {typeof item === "string" ? (
            <Copy>{item}</Copy>
          ) : "phrase" in item ? (
            <Copy>{joinParts(item.phrase, item.meaningVi)}</Copy>
          ) : "en" in item ? (
            <Copy>
              {item.en}
              {item.vi ? `\n${item.vi}` : ""}
            </Copy>
          ) : (
            <Copy>
              {joinParts(
                item.word,
                item.partOfSpeech,
                item.phonetic,
                item.meaningVi,
              )}
            </Copy>
          )}
        </Card>
      ))}
    </>
  );
}
