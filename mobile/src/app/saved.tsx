import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ScrollView, Text } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useBookmarks } from "../core/bookmarks";
import { useSession } from "../core/session";
import { BookmarkMinus } from "lucide-react-native";
import { ActionButton, ActionRow } from "../components/actions";
import { Card, Copy, Title, ui } from "../components/ui";
import type { RawQuestion } from "../services/learning";
export default function Saved() {
  const { user } = useSession();
  const { saved, error, toggle } = useBookmarks();
  const [questions, setQuestions] = useState<Record<string, RawQuestion>>({});
  const [loadError, setLoadError] = useState("");
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(`toeic_mobile_saved_content:v1:${user?.id || "guest"}`)
      .then((raw) => {
        const values = raw ? JSON.parse(raw) : {};
        if (!values || typeof values !== "object" || Array.isArray(values))
          throw Error();
        if (active) setQuestions(values);
      })
      .catch(() => {
        if (active)
          setLoadError(
            "Chưa đọc được nội dung câu hỏi đã lưu. Dữ liệu cũ vẫn được giữ.",
          );
      });
    return () => {
      active = false;
    };
  }, [user?.id]);
  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      contentContainerStyle={{ padding: 24, gap: 16 }}
    >
      {!!(error || loadError) && (
        <Text style={ui.error}>{error || loadError}</Text>
      )}
      {!Object.keys(saved).length ? (
        <Card style={{ gap: 12 }}>
          <Title small>Giữ lại câu hỏi hay</Title>
          <Copy muted>
            Chạm biểu tượng lưu khi luyện bài. Danh sách được giữ riêng theo tài
            khoản trên thiết bị.
          </Copy>
        </Card>
      ) : (
        Object.keys(saved).map((id) => (
          <Card key={id} style={{ gap: 12 }}>
            <Copy muted>Part {questions[id]?.part || "—"}</Copy>
            <Copy>
              {questions[id]?.question_text?.replace(/<[^>]*>/g, " ") ||
                "Câu hỏi được lưu trên thiết bị này."}
            </Copy>
            {questions[id] && (
              <Copy>Đáp án: {questions[id].correct_answer}</Copy>
            )}
            <ActionRow>
              <ActionButton
                title="Xem câu hỏi"
                variant="primary"
                onPress={() =>
                  router.push({ pathname: "/review", params: { id } })
                }
              />
              <ActionButton
                title="Bỏ lưu câu hỏi"
                icon={BookmarkMinus}
                variant="ghost"
                onPress={() => toggle(id)}
              />
            </ActionRow>
          </Card>
        ))
      )}
    </ScrollView>
  );
}
