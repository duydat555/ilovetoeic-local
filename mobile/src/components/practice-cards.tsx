import React from "react";
import { View, Text } from "react-native";
import { PressableScale as Pressable } from "./motion";
import { ChevronRight } from "lucide-react-native";
import { colors, fonts, radius } from "../core/theme";
import { PrimaryButton } from "./figma-ui";
export function PracticeEntry({
  title,
  subtitle,
  action,
  onPress,
  highlight = false,
}: {
  title: string;
  subtitle: string;
  action: string;
  onPress: () => void;
  highlight?: boolean;
}) {
  return (
    <View
      style={{
        backgroundColor: highlight ? colors.yellow : "#F4F6FA",
        borderRadius: radius.lg,
        borderCurve: "continuous",
        padding: 16,
        gap: 12,
      }}
    >
      <Text
        style={{
          fontFamily: fonts.bold,
          fontSize: 20,
          lineHeight: 28,
          color: colors.navy,
        }}
      >
        {title}
      </Text>
      <Text
        style={{
          fontFamily: fonts.regular,
          fontSize: 15,
          lineHeight: 22,
          color: colors.textSecondary,
        }}
      >
        {subtitle}
      </Text>
      {highlight ? (
        <PrimaryButton title={action} onPress={onPress} />
      ) : (
        <Pressable
          accessibilityRole="button"
          onPress={onPress}
          style={({ pressed }) => ({
            minHeight: 54,
            flexDirection: "row",
            gap: 4,
            alignItems: "center",
            justifyContent: "center",
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Text
            style={{
              fontFamily: fonts.medium,
              fontSize: 17,
              lineHeight: 24,
              color: colors.navy,
            }}
          >
            {action}
          </Text>
          <ChevronRight color={colors.navy} size={20} />
        </Pressable>
      )}
    </View>
  );
}
export function LevelPicker({
  value,
  onChange,
}: {
  value: number;
  onChange: (n: number) => void;
}) {
  const labels = ["Cơ bản", "Dễ", "Trung bình", "Khó", "Nâng cao"];
  return (
    <View style={{ flexDirection: "row", gap: 8 }}>
      {labels.map((label, i) => (
        <View key={label} style={{ flex: 1, gap: 6 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Level ${i + 1}, ${label}`}
            accessibilityState={{ selected: value === i + 1 }}
            onPress={() => onChange(i + 1)}
            style={({ pressed }) => ({
              minHeight: 44,
              borderRadius: 12,
              backgroundColor: value === i + 1 ? colors.softYellow : "#F1F5F9",
              alignItems: "center",
              justifyContent: "center",
              opacity: pressed ? 0.7 : 1,
            })}
          >
            <Text
              style={{
                fontFamily: fonts.medium,
                fontSize: 14,
                color: colors.navy,
              }}
            >
              {i + 1}
            </Text>
          </Pressable>
          <Text
            style={{
              fontFamily: fonts.regular,
              fontSize: 12,
              lineHeight: 18,
              color: colors.textSecondary,
              textAlign: "center",
            }}
          >
            {label}
          </Text>
        </View>
      ))}
    </View>
  );
}
