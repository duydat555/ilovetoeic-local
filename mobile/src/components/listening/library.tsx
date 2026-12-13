import React, { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { Image } from "expo-image";
import { PressableScale as Pressable } from "../motion";
import { Copy, ui } from "../ui";
import { ChevronRight, Headphones } from "lucide-react-native";
import { colors, fonts } from "../../core/theme";
import { mediaUrl } from "../../core/api";
import { coverImageUrl } from "../../../../packages/shared/src/listening-modes";
import type { ListeningSet } from "../../../../packages/shared/src/types";
import { difficultyLabel, reviewLabel } from "../../features/listening-library";

/** One row of chips that scrolls sideways (category and test lists can be long). */
export function ChipScroller<T extends string | number | null>({
  label,
  items,
  value,
  onChange,
}: {
  label: string;
  items: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View style={{ gap: 8 }}>
      {!!label && <Copy muted>{label}</Copy>}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: 8, paddingRight: 8 }}
      >
        {items.map((item) => (
          <Pressable
            key={String(item.value)}
            accessibilityRole="button"
            accessibilityLabel={item.label}
            accessibilityState={{ selected: item.value === value }}
            onPress={() => onChange(item.value)}
            style={({ pressed }) => [
              ui.chip,
              {
                backgroundColor:
                  item.value === value ? colors.navy : colors.canvas,
                opacity: pressed ? 0.7 : 1,
              },
            ]}
          >
            <Text
              style={[ui.chipText, item.value === value && { color: "white" }]}
            >
              {item.label}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

export function Cover({ uri }: { uri?: string }) {
  const [failed, setFailed] = useState(false);
  if (!uri || failed) return null;
  return (
    <Image
      source={{ uri }}
      style={{
        width: "100%",
        aspectRatio: 16 / 9,
        borderRadius: 16,
        backgroundColor: colors.blue,
      }}
      contentFit="cover"
      onError={() => setFailed(true)}
    />
  );
}
export const coverOf = (value?: string | null) => {
  const url = coverImageUrl(value);
  return url ? mediaUrl(url, "image") : undefined;
};

/** Thin progress bar (0-100). */
export function ProgressBar({ value }: { value: number }) {
  const pct = Math.max(0, Math.min(100, Math.round(value || 0)));
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={`${pct}% hoàn thành`}
      style={{
        height: 6,
        borderRadius: 3,
        backgroundColor: colors.white,
        overflow: "hidden",
      }}
    >
      <View
        style={{
          width: `${pct}%`,
          height: 6,
          backgroundColor: pct >= 100 ? colors.green : colors.yellow,
        }}
      />
    </View>
  );
}

/** Compact lesson card: thumbnail, title, one meta line, optional progress. */
export function LessonCard({
  set,
  meta,
  signedIn,
  onPress,
}: {
  set: ListeningSet;
  meta?: string;
  signedIn?: boolean;
  onPress: () => void;
}) {
  const [failed, setFailed] = useState(false);
  const cover = coverOf(set.coverImage);
  const level = difficultyLabel(set.difficulty);
  const line =
    meta ??
    `${set.categoryName} · ${set.sentenceCount} câu${level ? ` · ${level}` : ""}${set.hasVideo ? " · Video" : ""}`;
  const done = set.progressStatus === "completed";
  const rate = done ? 100 : Math.round(set.completionRate || 0);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${set.title}. ${line}`}
      onPress={onPress}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        padding: 10,
        minHeight: 84,
        borderRadius: 16,
        borderCurve: "continuous",
        backgroundColor: colors.canvas,
      }}
    >
      <View
        style={{
          width: 64,
          height: 64,
          borderRadius: 12,
          borderCurve: "continuous",
          backgroundColor: colors.blue,
          overflow: "hidden",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {cover && !failed ? (
          <Image
            source={{ uri: cover }}
            style={{ width: 64, height: 64 }}
            contentFit="cover"
            onError={() => setFailed(true)}
          />
        ) : (
          <Headphones color={colors.navy} size={26} />
        )}
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Text
          numberOfLines={2}
          style={{
            fontFamily: fonts.medium,
            fontSize: 15,
            lineHeight: 20,
            color: colors.navy,
          }}
        >
          {set.title}
        </Text>
        <Text
          numberOfLines={1}
          style={{
            fontFamily: fonts.regular,
            fontSize: 13,
            lineHeight: 18,
            color: colors.textSecondary,
          }}
        >
          {line}
        </Text>
        {signedIn && (done || rate > 0 || set.needsReview) && (
          <View style={{ gap: 4 }}>
            <ProgressBar value={rate} />
            <Text
              style={{
                fontFamily: fonts.regular,
                fontSize: 12,
                color: colors.textSecondary,
              }}
            >
              {done ? "Đã hoàn thành" : `${rate}% hoàn thành`}
              {set.needsReview ? ` · ${reviewLabel(set)}` : ""}
            </Text>
          </View>
        )}
      </View>
      <ChevronRight color={colors.navy} size={18} />
    </Pressable>
  );
}
export const SetCard = LessonCard;
export const SetRow = LessonCard;
