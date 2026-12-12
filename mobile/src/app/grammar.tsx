import React, { useState } from "react";
import { Alert } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import {
  BackLink,
  Detail,
  LoadState,
  Chips,
  CardList,
  Row,
} from "../components/detail";
import { Button, Card, Copy, Title } from "../components/ui";
import { colors } from "../core/theme";
import { errorMessage } from "../core/api";
import { useSession } from "../core/session";
import {
  PROGRESS_WARNING,
  clearProgress,
  useGrammarProgress,
  wrongCount,
  wrongSections,
} from "../features/grammar-progress";
import {
  defaultSourceCategory,
  grammarService,
  topicParams,
  type GrammarBank,
  type GrammarMode,
  type GrammarTopic,
} from "../services/grammar";

type Category = "book" | "supplementary";
const go = (params: Record<string, string>) =>
  router.push({ pathname: "/grammar-runner", params });

function TopicDetail({
  topic,
  onBack,
}: {
  topic: GrammarTopic;
  onBack: () => void;
}) {
  const book = topic.book_question_count ?? 0;
  const supp =
    topic.supplementary_question_count ??
    Math.max(0, topic.question_count - book);
  const [category, setCategory] = useState<Category>(
    defaultSourceCategory(topic),
  );
  const subtopics = (topic.subtopics || []).filter((s) =>
    category === "book"
      ? s.source_category === "book"
      : s.source_category !== "book",
  );
  const count = category === "book" ? book : supp;
  return (
    <>
      <BackLink label="Tất cả chuyên đề" onPress={onBack} />
      <Card style={{ gap: 8 }}>
        <Title small>{topic.title_vi}</Title>
        {!!topic.description_vi && <Copy muted>{topic.description_vi}</Copy>}
      </Card>
      <Chips
        items={[
          ...(book > 0
            ? [{ value: "book" as Category, label: `Trong sách (${book})` }]
            : []),
          ...(supp > 0
            ? [
                {
                  value: "supplementary" as Category,
                  label: `Bổ sung (${supp})`,
                },
              ]
            : []),
        ]}
        value={category}
        onChange={setCategory}
      />
      <Button
        title={`Luyện cả chuyên đề (${count} câu)`}
        disabled={count === 0}
        onPress={() => go(topicParams(topic, { sourceCategory: category }))}
      />
      <CardList>
        {subtopics.map((s) => (
          <Row
            key={s.id}
            title={s.title_vi}
            subtitle={s.description_vi}
            right={`${s.question_count} câu`}
            onPress={
              s.question_count > 0
                ? () =>
                    go(
                      topicParams(topic, {
                        subtopicId: s.id,
                        sourceCategory: category,
                      }),
                    )
                : undefined
            }
          />
        ))}
      </CardList>
    </>
  );
}

function BankDetail({
  bank,
  onBack,
}: {
  bank: GrammarBank;
  onBack: () => void;
}) {
  return (
    <>
      <BackLink label="Tất cả kho đề" onPress={onBack} />
      <Title small>{bank.set_name}</Title>
      <CardList>
        <Row
          title="Cả bộ đề"
          right={`${bank.question_count} câu`}
          onPress={() => go({ mode: "bank", bankSetId: bank.set_id })}
        />
        {(bank.tests || []).map((t) => (
          <Row
            key={t.test_id}
            title={t.test_name}
            right={`${t.question_count} câu`}
            onPress={() =>
              go({ mode: "bank", bankSetId: bank.set_id, testId: t.test_id })
            }
          />
        ))}
      </CardList>
    </>
  );
}

const MODE_LABEL: Record<GrammarMode, string> = {
  topic: "Chuyên đề",
  bank: "Kho đề",
  difficulty: "Độ khó",
};

/** "Ôn câu sai": wrong questions kept on this device, grouped by section. */
function WrongReview() {
  const { user } = useSession();
  const stored = useGrammarProgress(user?.id);
  const [error, setError] = useState("");
  if (!user || stored.loading) return null;
  if (stored.warning)
    return (
      <Card color={colors.softYellow}>
        <Copy>{PROGRESS_WARNING}</Copy>
      </Card>
    );
  const total = wrongCount(stored.progress);
  if (total === 0) return null;
  const groups = wrongSections(stored.progress);
  const clear = () =>
    Alert.alert(
      "Xóa lịch sử câu sai?",
      "Các câu sai và kết quả đã làm trên máy này sẽ bị xóa. Lịch sử học trên tài khoản không bị ảnh hưởng.",
      [
        { text: "Giữ lại", style: "cancel" },
        {
          text: "Xóa",
          style: "destructive",
          onPress: () => {
            setError("");
            clearProgress(user.id)
              .then((r) => {
                if (r.ok) void stored.refresh();
                else setError("Chưa xóa được lịch sử câu sai. Hãy thử lại.");
              })
              .catch((e) => setError(errorMessage(e)));
          },
        },
      ],
    );
  return (
    <Card style={{ gap: 10 }}>
      <Title small>Ôn câu sai ({total})</Title>
      <Copy muted>Làm lại các câu bạn từng chọn sai, theo từng phần.</Copy>
      {(["topic", "bank", "difficulty"] as GrammarMode[]).map((m) =>
        groups[m].length === 0 ? null : (
          <React.Fragment key={m}>
            <Copy small muted>
              {MODE_LABEL[m]}
            </Copy>
            <CardList>
              {groups[m].map((section) => (
                <Row
                  key={section.key}
                  title={section.label}
                  subtitle={section.parentLabel}
                  right={`${section.count} câu`}
                  onPress={() =>
                    go({ mode: section.mode, review: section.key })
                  }
                />
              ))}
            </CardList>
          </React.Fragment>
        ),
      )}
      {!!error && <Copy>{error}</Copy>}
      <Button title="Xóa lịch sử câu sai" secondary onPress={clear} />
    </Card>
  );
}

export default function Grammar() {
  const [mode, setMode] = useState<GrammarMode>("topic");
  const [topicId, setTopicId] = useState<string | null>(null);
  const [bankId, setBankId] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ["grammar-catalog"],
    queryFn: () => grammarService.getCatalog(),
  });
  const topic = q.data?.topics?.find((t) => t.id === topicId);
  const bank = q.data?.banks?.find((b) => b.set_id === bankId);
  return (
    <Detail title="Ngữ pháp TOEIC">
      <Copy muted>
        Từ nền tảng đến vận dụng, luyện từng chuyên đề theo nhịp của bạn.
      </Copy>
      <Chips
        items={[
          { value: "topic", label: "Chuyên đề" },
          { value: "bank", label: "Kho đề" },
          { value: "difficulty", label: "Độ khó" },
        ]}
        value={mode}
        onChange={(m) => {
          setMode(m);
          setTopicId(null);
          setBankId(null);
        }}
      />
      <WrongReview />
      <LoadState query={q}>
        {mode === "topic" &&
          (topic ? (
            <TopicDetail topic={topic} onBack={() => setTopicId(null)} />
          ) : (
            <CardList>
              {q.data?.topics?.map((t) => (
                <Row
                  key={t.id}
                  title={t.title_vi}
                  subtitle={t.description_vi}
                  right={`${t.question_count} câu`}
                  onPress={() => setTopicId(t.id)}
                />
              ))}
            </CardList>
          ))}
        {mode === "bank" &&
          (bank ? (
            <BankDetail bank={bank} onBack={() => setBankId(null)} />
          ) : (
            <CardList>
              {q.data?.banks?.map((b) => (
                <Row
                  key={b.set_id}
                  title={b.set_name}
                  subtitle={b.test_count ? `${b.test_count} đề` : undefined}
                  right={`${b.question_count} câu`}
                  onPress={() => setBankId(b.set_id)}
                />
              ))}
            </CardList>
          ))}
        {mode === "difficulty" && (
          <CardList>
            {q.data?.difficulties?.map((d) => (
              <Row
                key={d.level}
                title={d.name_vi}
                right={`${d.question_count} câu`}
                onPress={() =>
                  go({ mode: "difficulty", difficultyLevel: String(d.level) })
                }
              />
            ))}
          </CardList>
        )}
      </LoadState>
    </Detail>
  );
}
