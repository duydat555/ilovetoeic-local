import React, { useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, View } from "react-native";
import { uuid } from "expo";
import { router, useLocalSearchParams } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Detail, Field, LoadState } from "../components/detail";
import { ActionButton, ActionRow, SelectField } from "../components/actions";
import { PrimaryButton, TextButton } from "../components/figma-ui";
import { Card, Copy, Title } from "../components/ui";
import { useSession } from "../core/session";
import { errorMessage } from "../core/api";
import {
  DEFAULT_TOPIC,
  findExisting,
  fromTranslation,
  getWords,
  lookupError,
  saveWordsBatch,
  translateWord,
  unsavableReason,
  wordKey,
  BATCH_SAVE_LIMIT,
  type SavedWord,
} from "../services/vocabulary";
import { getTopics, type PersonalTopic } from "../services/vocabulary-topics";
import {
  BULK_MAX_LINES,
  chunk,
  parseBulkLines,
} from "../features/vocabulary-games";

type Draft = {
  id: string;
  text: string;
  status: "loading" | "ok" | "failed" | "skipped";
  /** Why a line failed or was left out. */
  note?: string;
  word?: SavedWord;
  include: boolean;
};

/** Add up to 20 words at once: paste, translate each line, review, save. */
export default function VocabularyBulkAdd() {
  const { topicId } = useLocalSearchParams<{ topicId?: string }>();
  const { user } = useSession();
  const words = useQuery({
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
    <Detail title="Thêm nhiều từ" auth>
      <LoadState query={words}>
        <LoadState query={topics}>
          {words.data && topics.data && (
            <BulkAddForm
              key={user?.id}
              notebook={words.data}
              topics={topics.data}
              initialTopicId={topicId}
            />
          )}
        </LoadState>
      </LoadState>
    </Detail>
  );
}

export function BulkAddForm({
  notebook,
  topics,
  initialTopicId,
}: {
  notebook: SavedWord[];
  topics: PersonalTopic[];
  initialTopicId?: string;
}) {
  const { user } = useSession();
  const cache = useQueryClient();
  const [text, setText] = useState("");
  const [topicId, setTopicId] = useState(
    topics.some((t) => t.id === initialTopicId)
      ? (initialTopicId as string)
      : DEFAULT_TOPIC.id,
  );
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [savedCount, setSavedCount] = useState<number | null>(null);
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );
  const parsed = parseBulkLines(text);
  const topic = topics.find((t) => t.id === topicId);
  const target = topic
    ? { id: topic.id, name: topic.name }
    : { id: DEFAULT_TOPIC.id, name: DEFAULT_TOPIC.name };

  const patch = (id: string, change: Partial<Draft>) =>
    setDrafts((prev) =>
      prev ? prev.map((d) => (d.id === id ? { ...d, ...change } : d)) : prev,
    );

  /** Translates one line; failures stay on the line so it can be edited and retried. */
  const translateLine = async (id: string, line: string) => {
    patch(id, { status: "loading", note: undefined });
    try {
      const translation = await translateWord(line);
      if (!alive.current) return;
      const blocked = unsavableReason(translation);
      if (blocked) {
        patch(id, { status: "failed", note: blocked, include: false });
        return;
      }
      const word = {
        ...fromTranslation(translation, uuid.v4()),
        topicId: target.id,
        topicName: target.name,
      };
      if (!word.word || !word.meaningVi.trim()) {
        patch(id, {
          status: "failed",
          note: "Chưa dịch được từ này. Hãy sửa lại rồi thử dịch lại.",
          include: false,
        });
        return;
      }
      const have = findExisting(notebook, word.word);
      patch(id, {
        status: have ? "skipped" : "ok",
        word,
        include: !have,
        note: have
          ? "Từ này đã có trong sổ tay nên sẽ không thêm lại."
          : undefined,
      });
    } catch (e) {
      if (alive.current)
        patch(id, {
          status: "failed",
          note: lookupError(e, errorMessage),
          include: false,
        });
    }
  };

  const start = async () => {
    const lines = parsed.lines;
    if (!lines.length) return;
    const initial: Draft[] = lines.map((line) => ({
      id: uuid.v4(),
      text: line,
      status: "loading",
      include: false,
    }));
    setDrafts(initial);
    setSavedCount(null);
    setSaveError("");
    // One by one: a burst of lookups would hit the dictionary's rate limit.
    for (const d of initial) {
      if (!alive.current) return;
      await translateLine(d.id, d.text);
    }
  };

  const translating = !!drafts?.some((d) => d.status === "loading");
  const chosen = (drafts ?? []).filter(
    (d) => d.include && d.status === "ok" && d.word,
  );
  // Two lines can translate to the same word: keep the first.
  const toSave = chosen.filter(
    (d, i) =>
      chosen.findIndex(
        (o) => wordKey(o.word!.word) === wordKey(d.word!.word),
      ) === i,
  );

  const save = async () => {
    if (saving || !toSave.length) return;
    setSaving(true);
    setSaveError("");
    let saved = 0;
    try {
      for (const group of chunk(toSave, BATCH_SAVE_LIMIT)) {
        await saveWordsBatch(group.map((d) => d.word!));
        saved += group.length;
        const done = new Set(group.map((d) => d.id));
        // Words already stored leave the list, so a retry only sends the rest.
        if (alive.current)
          setDrafts((prev) => prev && prev.filter((d) => !done.has(d.id)));
      }
      if (alive.current) setSavedCount(saved);
    } catch (e) {
      if (alive.current) {
        setSavedCount(saved || null);
        setSaveError(
          `${errorMessage(e)} Các từ chưa lưu vẫn được giữ lại, bạn có thể thử lại.`,
        );
      }
    } finally {
      if (saved)
        void cache.invalidateQueries({ queryKey: ["vocabulary", user?.id] });
      if (alive.current) setSaving(false);
    }
  };

  const content = (
    <>
      <Field
        compact
        lines={5}
        label="Danh sách từ"
        value={text}
        onChangeText={setText}
        multiline
        editable={!drafts || (savedCount !== null && !saveError)}
        autoCapitalize="none"
        autoCorrect={false}
        placeholder={"invoice\nschedule\nquarterly report"}
      />
      <Copy small muted>
        Mỗi dòng một từ hoặc cụm từ, tối đa {BULK_MAX_LINES} dòng.{" "}
        {parsed.lines.length} dòng hợp lệ
        {parsed.truncated ? `. Chỉ ${BULK_MAX_LINES} dòng đầu được dùng.` : "."}
      </Copy>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Copy small muted>
          Lưu vào chủ đề
        </Copy>
        <SelectField
          label="Chủ đề"
          value={topicId}
          options={[
            { value: DEFAULT_TOPIC.id, label: DEFAULT_TOPIC.name },
            ...topics.map((t) => ({ value: t.id, label: t.name })),
          ]}
          onChange={setTopicId}
          style={{ flex: 1 }}
        />
      </View>
      {!drafts || (savedCount !== null && !saveError) ? (
        <PrimaryButton
          title="Dịch các từ"
          disabled={!parsed.lines.length}
          onPress={() => void start()}
        />
      ) : null}
      {savedCount !== null && !saveError && (
        <Card color="#E4F4EC" style={{ gap: 8 }}>
          <Title small>Đã lưu {savedCount} từ vào sổ tay</Title>
          <TextButton title="Xong" onPress={() => router.back()} />
        </Card>
      )}
      {!!drafts?.length && (
        <>
          <Title small>Kiểm tra trước khi lưu</Title>
          {translating && (
            <Copy muted>
              Đang dịch {drafts.filter((d) => d.status !== "loading").length}/
              {drafts.length} từ…
            </Copy>
          )}
          {drafts.map((d) => (
            <DraftRow
              key={d.id}
              draft={d}
              onToggle={() => patch(d.id, { include: !d.include })}
              onEdit={(value) => patch(d.id, { text: value })}
              onRetry={() => void translateLine(d.id, d.text.trim())}
              onRemove={() =>
                setDrafts((prev) => prev && prev.filter((o) => o.id !== d.id))
              }
            />
          ))}
          {!!saveError && <Copy>{saveError}</Copy>}
          <PrimaryButton
            title={`Lưu ${toSave.length} từ vào sổ tay`}
            loading={saving}
            disabled={!toSave.length || translating}
            onPress={() => void save()}
          />
        </>
      )}
    </>
  );
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      style={{ gap: 20 }}
    >
      {content}
    </KeyboardAvoidingView>
  );
}

function DraftRow({
  draft,
  onToggle,
  onEdit,
  onRetry,
  onRemove,
}: {
  draft: Draft;
  onToggle: () => void;
  onEdit: (value: string) => void;
  onRetry: () => void;
  onRemove: () => void;
}) {
  if (draft.status === "loading")
    return (
      <Card>
        <Copy muted>{draft.text} · đang dịch…</Copy>
      </Card>
    );
  if (draft.status === "failed")
    return (
      <Card style={{ gap: 8 }}>
        <Field
          label={`Sửa từ "${draft.text}"`}
          value={draft.text}
          onChangeText={onEdit}
          autoCapitalize="none"
          autoCorrect={false}
        />
        {!!draft.note && <Copy small>{draft.note}</Copy>}
        <ActionRow>
          <ActionButton
            title="Dịch lại"
            variant="primary"
            disabled={!draft.text.trim()}
            onPress={onRetry}
          />
          <ActionButton title="Bỏ dòng này" onPress={onRemove} />
        </ActionRow>
      </Card>
    );
  const word = draft.word;
  return (
    <Card style={{ gap: 6 }}>
      <Title small>{word?.word}</Title>
      <Copy>{word?.meaningVi}</Copy>
      {!!word?.exampleEn && (
        <Copy small muted>
          {word.exampleEn}
        </Copy>
      )}
      {!!draft.note && (
        <Copy small muted>
          {draft.note}
        </Copy>
      )}
      {draft.status === "ok" ? (
        <ActionRow>
          <ActionButton
            title={draft.include ? "Bỏ chọn từ này" : "Chọn lại từ này"}
            onPress={onToggle}
          />
        </ActionRow>
      ) : (
        <ActionRow>
          <ActionButton title="Bỏ dòng này" onPress={onRemove} />
        </ActionRow>
      )}
    </Card>
  );
}
