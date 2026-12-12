import React from "react";
import { Text, View } from "react-native";
import { Image } from "expo-image";
import { ChevronRight } from "lucide-react-native";
import { PressableScale as Pressable } from "./motion";
import { colors, fonts } from "../core/theme";

/**
 * Card-based browsing blocks. Use these (not hairline-divided rows) for
 * collections whose items have an image or several attributes: sets, tests,
 * topics, rooms. Hairline lists stay for long, uniform text (a word list).
 */

/** Two-column grid of equally wide children with an even gap. */
export function CardGrid({
  children,
  gap = 12,
}: React.PropsWithChildren<{ gap?: number }>) {
  const items = React.Children.toArray(children);
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        justifyContent: "space-between",
        rowGap: gap,
      }}
    >
      {items.map((child, i) => (
        <View key={i} style={{ width: "48.5%" }}>
          {child}
        </View>
      ))}
    </View>
  );
}

/** Cover image on top, title and a small meta line below. */
export function CoverCard({
  title,
  meta,
  badge,
  imageUri,
  onPress,
  accessibilityLabel,
}: {
  title: string;
  meta?: string;
  /** Short chip over the image corner, e.g. the category. */
  badge?: string;
  imageUri?: string;
  onPress: () => void;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={
        accessibilityLabel ?? `${title}${meta ? `, ${meta}` : ""}`
      }
      onPress={onPress}
      style={{
        borderRadius: 18,
        borderCurve: "continuous",
        overflow: "hidden",
        backgroundColor: colors.white,
        borderWidth: 1,
        borderColor: colors.border,
      }}
    >
      <View style={{ aspectRatio: 16 / 10, backgroundColor: colors.blue }}>
        {!!imageUri && (
          <Image
            source={{ uri: imageUri }}
            style={{ width: "100%", height: "100%" }}
            contentFit="cover"
            transition={150}
            accessible={false}
          />
        )}
        {!!badge && (
          <View
            style={{
              position: "absolute",
              left: 8,
              top: 8,
              paddingHorizontal: 8,
              paddingVertical: 3,
              borderRadius: 10,
              backgroundColor: "rgba(255,255,255,0.92)",
            }}
          >
            <Text
              style={{
                fontFamily: fonts.medium,
                fontSize: 11,
                color: colors.navy,
              }}
            >
              {badge}
            </Text>
          </View>
        )}
      </View>
      <View style={{ padding: 12, gap: 2 }}>
        <Text
          numberOfLines={2}
          style={{
            fontFamily: fonts.bold,
            fontSize: 14,
            lineHeight: 19,
            color: colors.navy,
            minHeight: 38,
          }}
        >
          {title}
        </Text>
        {!!meta && (
          <Text
            numberOfLines={1}
            style={{
              fontFamily: fonts.regular,
              fontSize: 12,
              color: colors.textSecondary,
            }}
          >
            {meta}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

/** One soft card per item (replaces a divider row): lead, title, note, trailing value. */
export function ListCard({
  title,
  note,
  lead,
  right,
  onPress,
}: {
  title: string;
  note?: string;
  lead?: string;
  right?: string;
  onPress?: () => void;
}) {
  return (
    <Pressable
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityLabel={
        onPress ? `${title}${right ? `, ${right}` : ""}` : undefined
      }
      disabled={!onPress}
      onPress={onPress}
      style={{
        minHeight: 60,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: 16,
        borderCurve: "continuous",
        backgroundColor: colors.canvas,
      }}
    >
      {lead !== undefined && (
        <View
          style={{
            width: 36,
            height: 36,
            borderRadius: 12,
            backgroundColor: colors.white,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text
            style={{ fontFamily: fonts.bold, fontSize: 15, color: colors.navy }}
          >
            {lead}
          </Text>
        </View>
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <Text
          style={{
            fontFamily: fonts.medium,
            fontSize: 15,
            lineHeight: 20,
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
              fontSize: 12,
              lineHeight: 17,
              color: colors.textSecondary,
            }}
          >
            {note}
          </Text>
        )}
      </View>
      {!!right && (
        <Text
          style={{
            fontFamily: fonts.medium,
            fontSize: 13,
            color: colors.textSecondary,
          }}
        >
          {right}
        </Text>
      )}
      {!!onPress && <ChevronRight color={colors.textSecondary} size={18} />}
    </Pressable>
  );
}
