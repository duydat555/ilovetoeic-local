import React from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { useQueries, useQuery } from "@tanstack/react-query";
import { Detail, LoadState } from "../components/detail";
import { Card, Copy, Title } from "../components/ui";
import { PressableScale as Pressable } from "../components/motion";
import { useSession } from "../core/session";
import { colors } from "../core/theme";
import { listeningNative as service } from "../services/listening-native";
import {
  NOTES_SET_LIMIT,
  noteCountOf,
  setsWithNotes,
} from "../features/listening-library";
import type {
  ListeningNote,
  ListeningSet,
} from "../../../packages/shared/src/types";

const PAGE_SIZE = 100;
const MAX_PAGES = 3;

/** Lessons the learner took notes in: most recently studied first, stop at 20 or after 3 pages. */
async function loadNoteSets(): Promise<ListeningSet[]> {
  const found: ListeningSet[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const res = await service.sets({
      page,
      pageSize: PAGE_SIZE,
      sort: "recent",
    });
    found.push(...(res.sets || []));
    if (
      page >= (res.totalPages || 1) ||
      setsWithNotes(found).length >= NOTES_SET_LIMIT
    )
      break;
  }
  return setsWithNotes(found);
}

const openNote = (set: ListeningSet, note?: ListeningNote) =>
  router.push({
    pathname: "/listening-lesson",
    params: {
      id: set.id,
      mode: "watch",
      ...(note?.sentenceId ? { sentenceId: note.sentenceId } : {}),
    },
  });

function NoteRow({ set, note }: { set: ListeningSet; note: ListeningNote }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${note.word}: ${note.note}`}
      onPress={() => openNote(set, note)}
      style={({ pressed }) => ({
        minHeight: 48,
        paddingVertical: 10,
        borderTopWidth: 1,
        borderColor: colors.line,
        gap: 2,
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Copy>{note.word}</Copy>
      <Copy muted>{note.note}</Copy>
    </Pressable>
  );
}

function NoteSet({
  set,
  notes,
}: {
  set: ListeningSet;
  notes: { isPending: boolean; error: unknown; data?: ListeningNote[] };
}) {
  return (
    <Card style={{ gap: 6 }}>
      <Title small>{set.title}</Title>
      <Copy muted>{noteCountOf(set)} ghi chú</Copy>
      {notes.isPending ? (
        <Copy muted>Đang tải ghi chú…</Copy>
      ) : notes.error ? (
        <Copy muted>Chưa tải được ghi chú của bài này.</Copy>
      ) : (
        (notes.data || []).map((n) => <NoteRow key={n.id} set={set} note={n} />)
      )}
    </Card>
  );
}

export default function ListeningNotes() {
  const { user } = useSession();
  const sets = useQuery({
    queryKey: ["listening", "note-sets", user?.id],
    queryFn: loadNoteSets,
    enabled: !!user,
  });
  const list = sets.data || [];
  const notes = useQueries({
    queries: list.map((s) => ({
      queryKey: ["listening-notes", s.id],
      queryFn: () => service.notes(s.id),
    })),
  });
  return (
    <Detail title="Ghi chú của tôi" auth>
      <LoadState
        query={sets}
        empty={list.length === 0}
        emptyText="Bạn chưa có ghi chú nào. Khi nghe bài, hãy lưu từ mới để xem lại ở đây."
      >
        <View style={{ gap: 14 }}>
          <Copy muted>Chạm vào một ghi chú để mở đúng câu trong bài nghe.</Copy>
          {list.map((s, i) => (
            <NoteSet
              key={s.id}
              set={s}
              notes={{
                isPending: notes[i]?.isPending ?? true,
                error: notes[i]?.error,
                data: notes[i]?.data?.notes,
              }}
            />
          ))}
        </View>
      </LoadState>
    </Detail>
  );
}
