import React, { useState } from "react";
import { router } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Detail, LoadState, json } from "../components/detail";
import { Copy, Title, Button, Card } from "../components/ui";
import { HtmlContent } from "../components/html-content";
import { OptionButton } from "../components/option-button";
import { api } from "../core/api";
import { colors } from "../core/theme";
import { useSession } from "../core/session";
type Step = {
  done: boolean;
  question?: { id: string; text: string; options: Record<string, string> };
  index: number;
  total: number;
  recommended_level?: number;
  correct?: number;
  /** Feedback for the answer just sent, checked by the server. */
  last?: { correct: boolean; correct_answer: string } | null;
};
function Feedback({ last }: { last?: Step["last"] }) {
  if (!last) return null;
  return (
    <Card color={last.correct ? colors.softGreen : colors.softRed}>
      <Copy>
        {last.correct
          ? "Chính xác!"
          : `Chưa đúng, đáp án là ${last.correct_answer}`}
      </Copy>
    </Card>
  );
}
export default function Placement() {
  const { user } = useSession();
  const cache = useQueryClient();
  const [history, setHistory] = useState<
    { question_id: string; selected: string }[]
  >([]);
  const [selected, setSelected] = useState("");
  const q = useQuery({
    queryKey: ["placement", user?.id, history],
    queryFn: () =>
      api<Step>("/placement/next", json("POST", { part: 5, history })),
    enabled: !!user,
    staleTime: Infinity,
  });
  return (
    <Detail title="Tìm Level phù hợp" auth>
      <Copy muted>
        8 câu hỏi ngắn giúp chọn điểm bắt đầu Part 5. Kết quả này không thay đổi
        cấp độ học tập thực tế.
      </Copy>
      <LoadState query={q}>
        {q.data?.done ? (
          <>
            <Feedback last={q.data.last} />
            <Title small>Điểm bắt đầu: Level {q.data.recommended_level}</Title>
            <Copy>
              {q.data.correct}/{q.data.total} câu đúng
            </Copy>
            <Button
              title="Bắt đầu luyện tập"
              onPress={() =>
                router.replace({
                  pathname: "/practice-runner",
                  params: { part: 5, level: q.data?.recommended_level || 1 },
                })
              }
            />
            <Button
              title="Làm lại"
              secondary
              onPress={() => {
                cache.removeQueries({ queryKey: ["placement"] });
                setHistory([]);
                setSelected("");
              }}
            />
          </>
        ) : (
          q.data?.question && (
            <>
              <Feedback last={q.data.last} />
              <Copy muted>
                Câu {q.data.index}/{q.data.total}
              </Copy>
              <HtmlContent html={q.data.question.text} />
              {Object.entries(q.data.question.options).map(([letter, text]) => (
                <OptionButton
                  key={letter}
                  prefix={letter}
                  label={text}
                  a11yLabel={`${letter}. ${text}`}
                  state={selected === letter ? "picked" : "idle"}
                  onPress={() => setSelected(letter)}
                />
              ))}
              <Button
                title="Câu tiếp theo"
                disabled={!selected}
                onPress={() => {
                  setHistory([
                    ...history,
                    { question_id: q.data!.question!.id, selected },
                  ]);
                  setSelected("");
                }}
              />
            </>
          )
        )}
      </LoadState>
    </Detail>
  );
}
