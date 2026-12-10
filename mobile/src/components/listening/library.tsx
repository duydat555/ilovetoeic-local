import React, { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { Image } from "expo-image";
import { PressableScale as Pressable } from "../motion";
import { Card, Copy, Title, ui } from "../ui";
import { colors } from "../../core/theme";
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
      <Copy muted>{label}</Copy>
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

/** Full lesson card of the list. */
export function SetCard({
  set,
  signedIn,
  onPress,
}: {
  set: ListeningSet;
  signedIn: boolean;
  onPress: () => void;
}) {
  const level = difficultyLabel(set.difficulty);
  return (
    <Card style={{ gap: 12 }} onPress={onPress}>
      <Cover uri={coverOf(set.coverImage)} />
      <Copy muted>
        {set.categoryName} · {set.sentenceCount} câu
        {level ? ` · ${level}` : ""}
        {set.hasVideo ? " · Video" : ""}
      </Copy>
      <Title small>{set.title}</Title>
      {!!set.description && <Copy muted>{set.description}</Copy>}
      {signedIn && (
        <Copy>
          {set.progressStatus === "completed"
            ? "Đã hoàn thành"
            : `${Math.round(set.completionRate || 0)}% hoàn thành`}
          {set.needsReview ? ` · ${reviewLabel(set)}` : ""}
        </Copy>
      )}
    </Card>
  );
}

/** Short row used by the review and random-mix sections. */
export function SetRow({
  set,
  detail,
  onPress,
}: {
  set: ListeningSet;
  detail?: string;
  onPress: () => void;
}) {
  return (
    <Card style={{ gap: 4, padding: 14, minHeight: 64 }} onPress={onPress}>
      <Title small>{set.title}</Title>
      <Copy muted>
        {detail ??
          `${set.categoryName} · ${set.sentenceCount} câu${set.hasVideo ? " · Video" : ""}`}
      </Copy>
    </Card>
  );
}
