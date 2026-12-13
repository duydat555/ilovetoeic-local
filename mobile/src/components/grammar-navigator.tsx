import React, { useMemo, useState } from "react";
import { Modal, ScrollView, Text, View } from "react-native";
import { PressableScale as Pressable } from "./motion";
import { Plus } from "lucide-react-native";
import { ActionButton, ActionRow } from "./actions";
import { Chips } from "./detail";
import { Button, Copy } from "./ui";
import { colors, fonts } from "../core/theme";
import { questionStatus } from "../features/grammar-progress";
import type { GrammarQuestion } from "../services/grammar";

type Filter = "all" | "unanswered" | "correct" | "wrong";

/** Bottom sheet listing the loaded questions with their state (answered / wrong / current). */
export function GrammarNavigator({
  visible,
  questions,
  total,
  currentIndex,
  answers,
  hasMore,
  loadingMore,
  onSelect,
  onLoadMore,
  onClose,
}: {
  visible: boolean;
  questions: GrammarQuestion[];
  total: number;
  currentIndex: number;
  answers: Record<string, string>;
  hasMore: boolean;
  loadingMore: boolean;
  onSelect: (index: number) => void;
  onLoadMore: () => void;
  onClose: () => void;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const rows = useMemo(
    () =>
      questions.map((q, index) => ({
        q,
        index,
        status: questionStatus(q, answers),
      })),
    [questions, answers],
  );
  const counts = useMemo(
    () => ({
      unanswered: rows.filter((r) => r.status === "unanswered").length,
      correct: rows.filter((r) => r.status === "correct").length,
      wrong: rows.filter((r) => r.status === "wrong").length,
    }),
    [rows],
  );
  const shown = rows.filter((r) => filter === "all" || r.status === filter);
  const answered = counts.correct + counts.wrong;
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={{ flex: 1, justifyContent: "flex-end" }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Đóng danh sách câu hỏi"
          onPress={onClose}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(17,35,74,0.45)",
          }}
        >
          <View />
        </Pressable>
        <View
          style={{
            maxHeight: "80%",
            backgroundColor: "white",
            borderTopLeftRadius: 28,
            borderTopRightRadius: 28,
            padding: 20,
            gap: 14,
          }}
        >
          <Text
            accessibilityRole="header"
            style={{ fontFamily: fonts.bold, fontSize: 18, color: colors.navy }}
          >
            Danh sách câu hỏi
          </Text>
          <Copy muted>
            Đã làm {answered}/{total || questions.length} câu · Đúng{" "}
            {counts.correct} · Sai {counts.wrong}
          </Copy>
          <Chips
            items={[
              { value: "all" as Filter, label: `Tất cả (${questions.length})` },
              {
                value: "unanswered" as Filter,
                label: `Chưa làm (${counts.unanswered})`,
              },
              { value: "correct" as Filter, label: `Đúng (${counts.correct})` },
              { value: "wrong" as Filter, label: `Sai (${counts.wrong})` },
            ]}
            value={filter}
            onChange={setFilter}
          />
          <ScrollView
            style={{ flexGrow: 0 }}
            contentContainerStyle={{ gap: 12, paddingBottom: 8 }}
          >
            {shown.length === 0 ? (
              <Copy muted>Chưa có câu nào ở nhóm này.</Copy>
            ) : (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
                {shown.map(({ q, index, status }) => {
                  const current = index === currentIndex;
                  const bg =
                    status === "correct"
                      ? colors.softGreen
                      : status === "wrong"
                        ? colors.softRed
                        : colors.canvas;
                  const border = current
                    ? colors.navy
                    : status === "correct"
                      ? colors.green
                      : status === "wrong"
                        ? colors.red
                        : colors.line;
                  return (
                    <Pressable
                      key={q.membership_id}
                      accessibilityRole="button"
                      accessibilityLabel={`Câu ${index + 1}, ${
                        status === "correct"
                          ? "đã đúng"
                          : status === "wrong"
                            ? "đã sai"
                            : "chưa làm"
                      }${current ? ", đang xem" : ""}`}
                      accessibilityState={{ selected: current }}
                      onPress={() => onSelect(index)}
                      style={{
                        width: 48,
                        height: 48,
                        borderRadius: 14,
                        borderWidth: current ? 2.5 : 1.5,
                        borderColor: border,
                        backgroundColor: bg,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Text
                        style={{
                          fontFamily: fonts.bold,
                          fontSize: 15,
                          color: colors.navy,
                        }}
                      >
                        {index + 1}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}
            {hasMore && (
              <ActionRow>
                <ActionButton
                  title={loadingMore ? "Đang tải…" : "Tải thêm câu hỏi"}
                  icon={Plus}
                  disabled={loadingMore}
                  onPress={onLoadMore}
                />
              </ActionRow>
            )}
          </ScrollView>
          <Button title="Đóng" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}
