import React from "react";
import { Text, View } from "react-native";
import { SheetBody } from "../components/sheet-ui";
import { tint } from "../components/dash";
import { colors, fonts } from "../core/theme";

const rules = [
  ["Luyện tập", ["+5 XP mỗi câu đúng", "+1 XP mỗi câu chưa đúng"]],
  ["Làm đề", ["Luyện từng phần: +30 XP", "Thi đủ: 100 XP + điểm ÷ 10"]],
  ["Mục tiêu ngày", ["+25 XP khi hoàn thành mục tiêu"]],
  [
    "Mốc chuỗi ngày",
    ["3 ngày: +50 · 7 ngày: +100 XP", "14 ngày: +200 · 30 ngày: +500 XP"],
  ],
] as const;

/** Figma O-10: how XP is earned. Rules mirror the server's gamification service. */
export default function XpRules() {
  return (
    <SheetBody title="Cách tính XP">
      {rules.map(([title, lines]) => (
        <View
          key={title}
          style={{
            padding: 16,
            gap: 10,
            borderRadius: 20,
            borderCurve: "continuous",
            backgroundColor: tint.card,
          }}
        >
          <Text
            style={{
              fontFamily: fonts.medium,
              fontSize: 17,
              color: colors.navy,
            }}
          >
            {title}
          </Text>
          <View style={{ gap: 2 }}>
            {lines.map((l) => (
              <Text
                key={l}
                style={{
                  fontFamily: fonts.regular,
                  fontSize: 15,
                  lineHeight: 20,
                  color: colors.textSecondary,
                }}
              >
                {l}
              </Text>
            ))}
          </View>
        </View>
      ))}
      <Text
        style={{
          fontFamily: fonts.regular,
          fontSize: 15,
          color: colors.textSecondary,
        }}
      >
        XP được cộng khi kết quả đã đồng bộ.
      </Text>
    </SheetBody>
  );
}
