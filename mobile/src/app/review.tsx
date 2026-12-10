import { ScrollView, useWindowDimensions } from "react-native";
import { useLocalSearchParams, Stack } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import AsyncStorage from "@react-native-async-storage/async-storage";
import RenderHTML, { defaultSystemFonts } from "react-native-render-html";
import {
  Card,
  Copy,
  Title,
  BoneyardSkeleton,
  ErrorState,
} from "../components/ui";
import { QuestionAudio, QuestionImage } from "../components/question-media";
import { useSession } from "../core/session";
import { mediaUrl } from "../core/api";
import { colors, fonts } from "../core/theme";
import { choiceLabel, choices, questionPrompt } from "../features/practice";
import { buildPracticeGroups } from "../features/practice-groups";
import type { RawQuestion } from "../services/learning";
const systemFonts = [...defaultSystemFonts, ...Object.values(fonts)];
export default function Review() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useSession();
  const width = useWindowDimensions().width;
  const query = useQuery({
    queryKey: ["saved-content", user?.id, id],
    queryFn: async () => {
      const raw = await AsyncStorage.getItem(
        `toeic_mobile_saved_content:v1:${user?.id || "guest"}`,
      );
      const values = raw ? JSON.parse(raw) : {};
      const q = values[id] as RawQuestion | undefined;
      if (!q?.id) throw Error("Chưa đọc được nội dung câu hỏi đã lưu.");
      return q;
    },
  });
  const q = query.data;
  const htmlStyle = {
    color: colors.navy,
    fontFamily: fonts.regular,
    fontSize: 16,
    lineHeight: 27,
  };
  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 24, paddingBottom: 60, gap: 18 }}
    >
      <Stack.Screen options={{ title: "Ôn câu đã lưu" }} />
      {query.isPending ? (
        <BoneyardSkeleton />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => query.refetch()} />
      ) : (
        q && (
          <>
            <Title small>
              Part {q.part} · Câu {q.question_number}
            </Title>
            {!!mediaUrl(q.audio_url) && (
              <QuestionAudio uri={mediaUrl(q.audio_url)!} />
            )}
            {!!mediaUrl(q.image_url, "image") && (
              <QuestionImage uri={mediaUrl(q.image_url, "image")!} />
            )}
            {[
              q.passage_text,
              q.passage_text_2,
              q.passage_text_3,
              questionPrompt(q, true),
            ]
              .filter(Boolean)
              .map((html, i) => (
                <RenderHTML
                  key={i}
                  contentWidth={width - 48}
                  source={{ html: html! }}
                  baseStyle={htmlStyle}
                  systemFonts={systemFonts}
                />
              ))}
            {choices(q).map((choice) => (
              <Card
                key={choice.id}
                color={
                  q.correct_answer === choice.id
                    ? colors.softGreen
                    : colors.canvas
                }
              >
                <Copy>
                  {choice.id}.{" "}
                  {choiceLabel(q, choice, true).replace(/<[^>]*>/g, " ")}
                </Copy>
              </Card>
            ))}
            {[
              ["Lời thoại", buildPracticeGroups([q])[0]?.transcript],
              ["Bản dịch", buildPracticeGroups([q])[0]?.translation],
            ]
              .filter(([, html]) => !!html)
              .map(([label, html]) => (
                <Card key={label} style={{ gap: 8 }}>
                  <Copy muted>{label}</Copy>
                  <RenderHTML
                    contentWidth={width - 88}
                    source={{ html: html! }}
                    baseStyle={htmlStyle}
                    systemFonts={systemFonts}
                  />
                </Card>
              ))}
            <Card color={colors.blue}>
              <Copy>Đáp án: {q.correct_answer}</Copy>
              {q.explanation_vi && (
                <RenderHTML
                  contentWidth={width - 88}
                  source={{ html: q.explanation_vi }}
                  baseStyle={htmlStyle}
                  systemFonts={systemFonts}
                />
              )}
            </Card>
          </>
        )
      )}
    </ScrollView>
  );
}
