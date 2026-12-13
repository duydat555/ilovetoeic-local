import React from "react";
import { Text, View } from "react-native";
import { ChevronRight } from "lucide-react-native";
import type { LucideIcon } from "lucide-react-native";
import { PressableScale as Pressable, Reveal } from "./motion";
import { colors, fonts, radius } from "../core/theme";

/** Five dots, `level` of them filled: the difficulty of a grammar level. */
export function LevelDots({ level }: { level: number }) {
  const on = Math.max(0, Math.min(5, Math.round(level)));
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ flexDirection: "row", gap: 2 }}
    >
      {[1, 2, 3, 4, 5].map((i) => (
        <View
          key={i}
          style={{
            width: 6,
            height: 6,
            borderRadius: 3,
            backgroundColor: i <= on ? colors.navy : colors.line,
          }}
        />
      ))}
    </View>
  );
}

/**
 * One soft card of the grammar catalog: icon tile, title, short note and a
 * count pill. The whole card is one tap target.
 */
export function GrammarCard({
  icon: Icon,
  lead,
  title,
  note,
  count,
  index = 0,
  onPress,
}: {
  icon?: LucideIcon;
  /** Replaces the icon (for example the level dots). */
  lead?: React.ReactNode;
  title: string;
  note?: string;
  count?: string;
  index?: number;
  onPress?: () => void;
}) {
  return (
    <Reveal index={index}>
      <Pressable
        accessibilityRole={onPress ? "button" : undefined}
        accessibilityLabel={
          onPress ? [title, note, count].filter(Boolean).join(". ") : undefined
        }
        disabled={!onPress}
        onPress={onPress}
        style={{
          minHeight: 72,
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          padding: 14,
          borderRadius: radius.lg,
          borderCurve: "continuous",
          backgroundColor: colors.canvas,
          opacity: onPress ? 1 : 0.6,
        }}
      >
        {(Icon || lead) && (
          <View
            style={{
              width: 44,
              height: 44,
              borderRadius: 14,
              borderCurve: "continuous",
              backgroundColor: colors.white,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {lead ?? (Icon && <Icon color={colors.navy} size={22} />)}
          </View>
        )}
        <View style={{ flex: 1, gap: 2 }}>
          <Text
            numberOfLines={2}
            style={{
              fontFamily: fonts.bold,
              fontSize: 16,
              lineHeight: 22,
              color: colors.navy,
            }}
          >
            {title}
          </Text>
          {!!note && (
            <Text
              numberOfLines={2}
              style={{
                fontFamily: fonts.regular,
                fontSize: 13,
                lineHeight: 18,
                color: colors.textSecondary,
              }}
            >
              {note}
            </Text>
          )}
        </View>
        {!!count && (
          <View
            style={{
              minHeight: 28,
              paddingHorizontal: 10,
              borderRadius: 14,
              backgroundColor: colors.white,
              justifyContent: "center",
            }}
          >
            <Text
              style={{
                fontFamily: fonts.medium,
                fontSize: 13,
                color: colors.navy,
                fontVariant: ["tabular-nums"],
              }}
            >
              {count}
            </Text>
          </View>
        )}
        {onPress && <ChevronRight color={colors.navy} size={18} />}
      </Pressable>
    </Reveal>
  );
}
