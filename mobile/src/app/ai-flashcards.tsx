import React, { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Detail, LoadState, json } from "../components/detail";
import { Text, View } from "react-native";
import { ActionButton, ActionRow } from "../components/actions";
import { Card, Title, Copy, Button } from "../components/ui";
import { PickRow } from "../components/sheet-ui";
import { api, errorMessage } from "../core/api";
import { useSession } from "../core/session";
import { colors, fonts } from "../core/theme";
type CardType = {
  id: string;
  point: string;
  rule: string;
  exampleEn: string;
  exampleVi: string;
  question?: { text: string; correct: string; options: Record<string, string> };
};
export default function AiFlashcards() {
  const { user } = useSession();
  const [reveal, setReveal] = useState(false);
  const q = useQuery({
    queryKey: ["ai-flashcards", user?.id],
    queryFn: () => api<{ cards: CardType[] }>("/ai/flashcards/due?limit=30"),
    enabled: !!user,
  });
  const summary = useQuery({
    queryKey: ["ai-flashcards-summary", user?.id],
    queryFn: () =>
      api<{ total: number; due: number; available: number }>(
        "/ai/flashcards/summary",
      ),
    enabled: !!user,
  });
  const generate = useMutation({
    mutationFn: () =>
      api("/ai/flashcards/generate", json("POST", { limit: 5 })),
    onSuccess: () => {
      void q.refetch();
      void summary.refetch();
    },
  });
  const review = useMutation({
    mutationFn: ({ id, grade }: { id: string; grade: string }) =>
      api(
        `/ai/flashcards/${encodeURIComponent(id)}/review`,
        json("POST", { grade }),
      ),
    onSuccess: () => {
      setReveal(false);
      void q.refetch();
      void summary.refetch();
    },
  });
  const card = q.data?.cards[0];
  return (
    <Detail title="Ôn từ câu sai" auth>
      <View style={{ flexDirection: "row", gap: 12 }}>
        {[
          ["Cần ôn", summary.data?.due || 0],
          ["Trong sổ", summary.data?.total || 0],
        ].map(([label, n]) => (
          <View
            key={label}
            style={{
              flex: 1,
              gap: 4,
              padding: 16,
              borderRadius: 18,
              borderCurve: "continuous",
              backgroundColor: colors.canvas,
            }}
          >
            <Copy small muted>
              {label}
            </Copy>
            <Text
              style={{
                fontFamily: fonts.bold,
                fontSize: 28,
                color: colors.navy,
              }}
            >
              {n}
            </Text>
          </View>
        ))}
      </View>
      <ActionButton
        title={generate.isPending ? "Đang tạo thẻ…" : "Tạo thẻ từ câu sai"}
        variant="primary"
        disabled={generate.isPending || summary.data?.available === 0}
        onPress={() => generate.mutate()}
        style={{ alignSelf: "stretch" }}
      />
      {generate.error && <Copy>{errorMessage(generate.error)}</Copy>}
      <LoadState
        query={q}
        empty={!card}
        emptyText="Bạn đã ôn hết thẻ đến hạn. Hẹn gặp lại ở lần ôn tiếp theo."
      >
        {card && (
          <Card style={{ gap: 16 }}>
            <Title small>{card.point}</Title>
            {card.question && (
              <>
                <Copy>{card.question.text}</Copy>
                {Object.entries(card.question.options)
                  .filter(([, value]) => !!value)
                  .map(([key, value]) => {
                    const correct =
                      reveal &&
                      key.toUpperCase() ===
                        String(card.question?.correct || "").toUpperCase();
                    return (
                      <PickRow
                        key={key}
                        lead={key}
                        title={value}
                        selected={correct}
                        note={correct ? "Đáp án đúng" : undefined}
                      />
                    );
                  })}
              </>
            )}
            {!reveal ? (
              <Button title="Lật thẻ" onPress={() => setReveal(true)} />
            ) : (
              <>
                <Copy>{card.rule}</Copy>
                <Copy>{card.exampleEn}</Copy>
                <Copy muted>{card.exampleVi}</Copy>
                {review.error && <Copy>{errorMessage(review.error)}</Copy>}
                <ActionRow>
                  {[
                    { grade: "again", label: "Chưa nhớ" },
                    { grade: "hard", label: "Hơi khó" },
                    { grade: "good", label: "Đã nhớ" },
                    { grade: "easy", label: "Rất dễ" },
                  ].map((item) => (
                    <ActionButton
                      key={item.grade}
                      title={item.label}
                      style={{ flexGrow: 1, flexBasis: "45%" }}
                      disabled={review.isPending}
                      onPress={() =>
                        review.mutate({ id: card.id, grade: item.grade })
                      }
                    />
                  ))}
                </ActionRow>
              </>
            )}
          </Card>
        )}
      </LoadState>
    </Detail>
  );
}
