import React, { useState } from "react";
import { Alert, Text, View } from "react-native";
import { router, Stack } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { BookOpenCheck, History, Library, Trash2 } from "lucide-react-native";
import { BackLink, Detail, LoadState, CardList } from "../components/detail";
import { PageScreen, Segmented } from "../components/sheet-ui";
import { GrammarCard, LevelDots } from "../components/grammar-cards";
import { ActionMenu } from "../components/actions";
import { Button, Card, Copy } from "../components/ui";
import { useFeatureFlags } from "../core/features";
import { colors, fonts, radius } from "../core/theme";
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
  const options = [
    ...(book > 0
      ? [{ key: "book" as Category, label: `Trong sách (${book})` }]
      : []),
    ...(supp > 0
      ? [{ key: "supplementary" as Category, label: `Bổ sung (${supp})` }]
      : []),
  ];
  return (
    <>
      <BackLink label="Tất cả chuyên đề" onPress={onBack} />
      <View
        style={{
          flexDirection: "row",
          gap: 12,
          padding: 16,
          borderRadius: radius.lg,
          borderCurve: "continuous",
          backgroundColor: colors.blue,
        }}
      >
        <View
          style={{
            width: 44,
            height: 44,
            borderRadius: 14,
            backgroundColor: colors.white,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <BookOpenCheck color={colors.navy} size={22} />
        </View>
        <View style={{ flex: 1, gap: 4 }}>
          <Text
            style={{
              fontFamily: fonts.bold,
              fontSize: 19,
              lineHeight: 26,
              color: colors.navy,
            }}
          >
            {topic.title_vi}
          </Text>
          {!!topic.description_vi && (
            <Text
              style={{
                fontFamily: fonts.regular,
                fontSize: 14,
                lineHeight: 20,
                color: colors.textSecondary,
              }}
            >
              {topic.description_vi}
            </Text>
          )}
        </View>
      </View>
      {options.length > 1 && (
        <Segmented
          compact
          options={options}
          value={category}
          onChange={setCategory}
        />
      )}
      <Button
        title={`Luyện cả chuyên đề (${count} câu)`}
        disabled={count === 0}
        onPress={() => go(topicParams(topic, { sourceCategory: category }))}
      />
      {subtopics.length > 0 && (
        <Text style={sectionTitle}>Chủ điểm trong chuyên đề</Text>
      )}
      <CardList>
        {subtopics.map((s, i) => (
          <GrammarCard
            key={s.id}
            index={i}
            title={s.title_vi}
            note={s.description_vi}
            count={`${num(s.question_count)} câu`}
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
      <Text style={{ ...sectionTitle, fontSize: 22, lineHeight: 30 }}>
        {bank.set_name}
      </Text>
      <CardList>
        <GrammarCard
          icon={Library}
          title="Cả bộ đề"
          count={`${num(bank.question_count)} câu`}
          onPress={() => go({ mode: "bank", bankSetId: bank.set_id })}
        />
        {(bank.tests || []).map((t, i) => (
          <GrammarCard
            key={t.test_id}
            index={i + 1}
            title={t.test_name}
            count={`${num(t.question_count)} câu`}
            onPress={() =>
              go({ mode: "bank", bankSetId: bank.set_id, testId: t.test_id })
            }
          />
        ))}
      </CardList>
    </>
  );
}

/** 4306 -> "4.306" (Hermes has no reliable Intl). */
const num = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const sectionTitle = {
  fontFamily: fonts.bold,
  fontSize: 18,
  lineHeight: 26,
  color: colors.navy,
} as const;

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
    <View
      style={{
        gap: 12,
        padding: 16,
        borderRadius: radius.lg,
        borderCurve: "continuous",
        backgroundColor: colors.softYellow,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <History color={colors.navy} size={22} />
        <View style={{ flex: 1 }}>
          <Text style={{ ...sectionTitle, fontSize: 17, lineHeight: 24 }}>
            Ôn câu sai ({total})
          </Text>
          <Text
            style={{
              fontFamily: fonts.regular,
              fontSize: 13,
              lineHeight: 18,
              color: colors.textSecondary,
            }}
          >
            Làm lại các câu bạn từng chọn sai, theo từng phần.
          </Text>
        </View>
        <ActionMenu
          accessibilityLabel="Tùy chọn câu sai"
          title="Câu sai"
          items={[
            {
              label: "Xóa lịch sử câu sai",
              icon: Trash2,
              destructive: true,
              onPress: clear,
            },
          ]}
        />
      </View>
      {(["topic", "bank", "difficulty"] as GrammarMode[]).map((m) =>
        groups[m].length === 0 ? null : (
          <React.Fragment key={m}>
            <Text
              style={{
                fontFamily: fonts.medium,
                fontSize: 13,
                color: colors.textSecondary,
              }}
            >
              {MODE_LABEL[m]}
            </Text>
            <CardList>
              {groups[m].map((section) => (
                <GrammarCard
                  key={section.key}
                  title={section.label}
                  note={section.parentLabel}
                  count={`${section.count} câu`}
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
    </View>
  );
}

export default function Grammar() {
  const { ready } = useSession();
  const flags = useFeatureFlags();
  const [mode, setMode] = useState<GrammarMode>("topic");
  const [topicId, setTopicId] = useState<string | null>(null);
  const [bankId, setBankId] = useState<string | null>(null);
  const open =
    ready && !flags.loading && !flags.error && flags.allowed("grammar");
  const q = useQuery({
    queryKey: ["grammar-catalog"],
    queryFn: () => grammarService.getCatalog(),
    enabled: open,
  });
  // Still checking / feature closed / error: the shared gate explains it.
  if (!open) return <Detail title="Ngữ pháp TOEIC" />;
  const topic = q.data?.topics?.find((t) => t.id === topicId);
  const bank = q.data?.banks?.find((b) => b.set_id === bankId);
  return (
    <>
      <Stack.Screen options={{ headerShown: false, statusBarStyle: "light" }} />
      <PageScreen
        title="Ngữ pháp TOEIC"
        subtitle={
          q.data
            ? `${num(q.data.question_count)} câu hỏi · luyện theo nhịp của bạn`
            : "Từ nền tảng đến vận dụng"
        }
        back="Luyện tập"
      >
        <Segmented
          compact
          options={[
            { key: "topic", label: "Chuyên đề" },
            { key: "bank", label: "Kho đề" },
            { key: "difficulty", label: "Độ khó" },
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
                {q.data?.topics?.map((t, i) => (
                  <GrammarCard
                    key={t.id}
                    index={i}
                    icon={BookOpenCheck}
                    title={t.title_vi}
                    note={t.description_vi}
                    count={`${num(t.question_count)} câu`}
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
                {q.data?.banks?.map((b, i) => (
                  <GrammarCard
                    key={b.set_id}
                    index={i}
                    icon={Library}
                    title={b.set_name}
                    note={b.test_count ? `${b.test_count} đề` : undefined}
                    count={`${num(b.question_count)} câu`}
                    onPress={() => setBankId(b.set_id)}
                  />
                ))}
              </CardList>
            ))}
          {mode === "difficulty" && (
            <CardList>
              {q.data?.difficulties?.map((d, i) => (
                <GrammarCard
                  key={d.level}
                  index={i}
                  lead={<LevelDots level={d.level} />}
                  title={d.name_vi}
                  count={`${num(d.question_count)} câu`}
                  onPress={() =>
                    go({ mode: "difficulty", difficultyLevel: String(d.level) })
                  }
                />
              ))}
            </CardList>
          )}
        </LoadState>
      </PageScreen>
    </>
  );
}
