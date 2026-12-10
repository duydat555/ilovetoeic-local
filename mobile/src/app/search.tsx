import React, { useState } from "react";
import { ScrollView, TextInput } from "react-native";
import { BookOpen } from "lucide-react-native";
import { featureForPath } from "../core/features";
import { Feature, Copy, ui } from "../components/ui";
import { openScreen } from "../features/navigation";
const items = [
  ["Luyện theo Level", "/practice-by-level"],
  ["Đề thi TOEIC", "/mock-test"],
  ["Từ vựng Flashcard", "/vocabulary"],
  ["Ngữ pháp TOEIC", "/grammar"],
  ["Nghe & Shadowing", "/listening"],
  ["Bảng xếp hạng", "/ranking"],
  ["Thách đấu Arena", "/arena"],
  ["Trợ lý tiếng Anh", "/assistant"],
  ["Thời khóa biểu", "/schedule"],
  ["Ôn từ câu sai", "/ai-flashcards"],
  ["Hành trình tiến bộ", "/progress"],
  ["Cộng đồng học tập", "/community"],
  ["Thông báo", "/notifications"],
  ["Câu sai cần ôn", "/wrong-questions"],
] as const;
export default function Search() {
  const [text, setText] = useState("");
  const matches = items.filter(([label]) =>
    label.toLocaleLowerCase("vi").includes(text.toLocaleLowerCase("vi")),
  );
  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ padding: 24 }}
    >
      <TextInput
        accessibilityLabel="Tìm nội dung học"
        autoFocus
        placeholder="Bạn muốn học gì hôm nay?"
        value={text}
        onChangeText={setText}
        style={[ui.input, { marginBottom: 20 }]}
      />
      {matches.map(([label, path]) => (
        <Feature
          key={path}
          feature={featureForPath(path)}
          title={label}
          subtitle="Mở không gian học tập"
          icon={BookOpen}
          onPress={() => openScreen(path, label)}
        />
      ))}
      {!matches.length && (
        <Copy muted>Chưa có nội dung phù hợp. Thử một từ khóa khác nhé.</Copy>
      )}
    </ScrollView>
  );
}
