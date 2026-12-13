import React, { useState } from "react";
import { Text, View, type TextStyle } from "react-native";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen } from "lucide-react-native";
import { ActionButton, ActionRow } from "../actions";
import { Button, Card, Copy, Title } from "../ui";
import { Field } from "../detail";
import { errorMessage } from "../../core/api";
import { colors, fonts } from "../../core/theme";
import { listeningNative as service } from "../../services/listening-native";

/** Vocabulary notes of the set: list (GET /sets/{id}/notes) and add form. */
export function NotesPanel({
  setId,
  sentenceId,
}: {
  setId: string;
  sentenceId?: string;
}) {
  const client = useQueryClient();
  const [word, setWord] = useState("");
  const [note, setNote] = useState("");
  const list = useQuery({
    queryKey: ["listening-notes", setId],
    queryFn: () => service.notes(setId),
  });
  const save = useMutation({
    mutationFn: () =>
      service.addNote(setId, {
        sentence_id: sentenceId,
        word: word.trim(),
        note: note.trim(),
      }),
    onSuccess: () => {
      setWord("");
      setNote("");
      void client.invalidateQueries({ queryKey: ["listening-notes", setId] });
    },
  });
  const notes = list.data?.notes || [];
  return (
    <View style={{ gap: 12 }}>
      <Title small>Từ vựng & ghi chú</Title>
      {list.isPending ? (
        <Copy muted>Đang tải ghi chú…</Copy>
      ) : list.error ? (
        <Copy muted>Chưa tải được ghi chú. Hãy kiểm tra kết nối.</Copy>
      ) : notes.length === 0 ? (
        <Copy muted>Bạn chưa có ghi chú nào cho bài này.</Copy>
      ) : (
        notes.map((n) => (
          <Card key={n.id} style={{ gap: 4, padding: 14 }}>
            <Copy>
              <Copy>{n.word}</Copy>
              {sentenceId && n.sentenceId === sentenceId ? " · câu này" : ""}
            </Copy>
            <Copy muted>{n.note}</Copy>
          </Card>
        ))
      )}
      <Field label="Từ hoặc cụm từ" value={word} onChangeText={setWord} />
      <Field
        label="Ghi chú của bạn"
        value={note}
        onChangeText={setNote}
        multiline
      />
      {save.error && <Copy>{errorMessage(save.error)}</Copy>}
      {save.isSuccess && <Copy muted>Đã lưu ghi chú.</Copy>}
      <Button
        title="Lưu ghi chú"
        disabled={!word.trim() || !note.trim() || save.isPending}
        onPress={() => save.mutate()}
      />
    </View>
  );
}

/** AI vocabulary of one sentence (1-3 words/phrases), cached by the server. */
export function SentenceVocab({ sentenceId }: { sentenceId: string }) {
  const q = useMutation({
    mutationFn: () => service.sentenceVocab(sentenceId),
  });
  return (
    <View style={{ gap: 10 }}>
      {!q.data && (
        <ActionRow>
          <ActionButton
            title={q.isPending ? "Đang tìm từ vựng…" : "Từ vựng trong câu"}
            icon={BookOpen}
            disabled={q.isPending}
            onPress={() => q.mutate()}
          />
        </ActionRow>
      )}
      {q.error && <Copy>{errorMessage(q.error)}</Copy>}
      {q.data?.items.map((item) => (
        <Card
          key={item.term}
          color={colors.blue}
          style={{ gap: 4, padding: 14 }}
        >
          <Copy>
            {item.term}
            {item.ipa ? ` /${item.ipa.replace(/^\/|\/$/g, "")}/` : ""}
            {item.pos ? ` (${item.pos})` : ""}
          </Copy>
          <Copy muted>{item.meaningVi}</Copy>
        </Card>
      ))}
    </View>
  );
}

/** Sentence text: a long press opens the dictionary with the sentence as context. */
export function LookupText({
  sentence,
  style,
  enabled = true,
  children,
}: {
  sentence: string;
  /** False while the text is hidden on purpose (the dictionary would reveal it). */
  enabled?: boolean;
  style?: TextStyle | TextStyle[];
  children?: React.ReactNode;
}) {
  return (
    <Text
      accessibilityHint={enabled ? "Nhấn giữ để tra từ trong câu" : undefined}
      onLongPress={
        enabled
          ? () =>
              router.push({
                pathname: "/dictionary",
                params: { context: sentence },
              })
          : undefined
      }
      style={[
        {
          fontFamily: fonts.regular,
          fontSize: 14,
          lineHeight: 23,
          color: colors.navy,
        },
        style,
      ]}
    >
      {children ?? sentence}
    </Text>
  );
}
