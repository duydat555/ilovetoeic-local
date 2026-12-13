import React from "react";
import { View, Text } from "react-native";
import { PressableScale as Pressable } from "./motion";
import { ChevronRight } from "lucide-react-native";
import { colors, fonts, radius } from "../core/theme";
import { ActionButton } from "./actions";
type IconType = React.ComponentType<{ color?: string; size?: number }>;
/** Soft one-row card: icon tile, title, note, chevron. One tap target, no stacked buttons. */
export function PracticeTile({
  icon: Icon,
  title,
  subtitle,
  onPress,
}: {
  icon: IconType;
  title: string;
  subtitle: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${subtitle}`}
      onPress={onPress}
      style={{
        minHeight: 76,
        flexDirection: "row",
        alignItems: "center",
        gap: 14,
        padding: 14,
        borderRadius: radius.lg,
        borderCurve: "continuous",
        backgroundColor: colors.canvas,
      }}
    >
      <View
        style={{
          width: 48,
          height: 48,
          borderRadius: 14,
          borderCurve: "continuous",
          backgroundColor: colors.white,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon color={colors.navy} size={24} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text
          style={{
            fontFamily: fonts.bold,
            fontSize: 17,
            lineHeight: 24,
            color: colors.navy,
          }}
        >
          {title}
        </Text>
        <Text
          numberOfLines={2}
          style={{
            fontFamily: fonts.regular,
            fontSize: 14,
            lineHeight: 20,
            color: colors.textSecondary,
          }}
        >
          {subtitle}
        </Text>
      </View>
      <ChevronRight color={colors.navy} size={20} />
    </Pressable>
  );
}
/** Yellow "continue where you stopped" card with one compact button. */
export function ContinueCard({
  title,
  subtitle,
  onPress,
}: {
  title: string;
  subtitle: string;
  onPress: () => void;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        padding: 14,
        borderRadius: radius.lg,
        borderCurve: "continuous",
        backgroundColor: colors.yellow,
      }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text
          style={{
            fontFamily: fonts.bold,
            fontSize: 17,
            lineHeight: 24,
            color: colors.navy,
          }}
        >
          {title}
        </Text>
        <Text
          style={{
            fontFamily: fonts.regular,
            fontSize: 14,
            lineHeight: 20,
            color: colors.navy,
          }}
        >
          {subtitle}
        </Text>
      </View>
      <ActionButton title="Luyện tiếp" variant="primary" onPress={onPress} />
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
