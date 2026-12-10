import React from "react";
import { Card, Copy, Title } from "./ui";
import type { Rubric } from "../services/ai-types";
export function AiResult({
  rubric,
  overall,
}: {
  rubric: Rubric;
  overall: number;
}) {
  return (
    <Card style={{ gap: 16 }}>
      <Title small>Nhận xét bài làm · {overall}/100</Title>
      <Copy muted>Điểm luyện tập do AI đánh giá để tham khảo.</Copy>
      <Copy>{rubric.summary}</Copy>
      <Copy>
        Nội dung {rubric.content}/5 · Ngữ pháp {rubric.grammar}/5 · Từ vựng{" "}
        {rubric.vocabulary}/5
      </Copy>
      {rubric.corrections?.map((c, i) => (
        <Card key={i} style={{ gap: 8 }}>
          <Copy>
            {c.original} → {c.better}
          </Copy>
          <Copy muted>{c.note}</Copy>
        </Card>
      ))}
      {rubric.tip && <Copy>{rubric.tip}</Copy>}
      {rubric.improved && <Copy>{rubric.improved}</Copy>}
    </Card>
  );
}
