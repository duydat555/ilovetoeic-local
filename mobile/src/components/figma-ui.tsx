import React from "react";
import { ActivityIndicator, Text, View, type TextStyle } from "react-native";
import { PressableScale as Pressable } from "./motion";
import { colors, fonts, radius } from "../core/theme";

/** Figma Button / Style=Primary, Size=Regular (54pt, radius/lg). `loading` keeps the size. */
export function PrimaryButton({
  title,
  onPress,
  disabled,
  loading,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{
        disabled: !!disabled || !!loading,
        busy: !!loading,
      }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => ({
        height: 54,
        borderRadius: radius.lg,
        borderCurve: "continuous",
        backgroundColor: colors.navy,
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled ? 0.45 : pressed ? 0.88 : 1,
      })}
    >
      {loading ? (
        <ActivityIndicator color="white" />
      ) : (
        <Text
          style={{ fontFamily: fonts.medium, fontSize: 17, color: "white" }}
        >
          {title}
        </Text>
      )}
    </Pressable>
  );
}

/** Figma Button / Style=Text. */
export function TextButton({
  title,
  onPress,
  disabled,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={{
        height: 44,
        alignItems: "center",
        justifyContent: "center",
        marginTop: 4,
      }}
    >
      <Text
        style={{ fontFamily: fonts.medium, fontSize: 17, color: colors.navy }}
      >
        {title}
      </Text>
    </Pressable>
  );
}

/** Figma Page Dots: current page is longer. */
export function PageDots({ count, active }: { count: number; active: number }) {
  return (
    <View
      accessibilityLabel={`Trang ${active + 1} trên ${count}`}
      style={{ flexDirection: "row", gap: 4 }}
    >
      {Array.from({ length: count }, (_, i) => (
        <View
          key={i}
          style={{
            width: i === active ? 16 : 8,
            height: 8,
            borderRadius: 4,
            backgroundColor: i === active ? colors.navy : "#CBD5E1",
          }}
        />
      ))}
    </View>
  );
}

/**
 * Renders `text` with the words `mark` underlaid by the yellow "nét dạ quang"
 * (15pt bar, radius 4, sitting on the text baseline). Laid out by the
 * renderer, so it follows whichever font is loaded.
 */
export function Highlight({
  text,
  mark,
  titleStyle,
}: {
  text: string;
  mark: string;
  titleStyle: TextStyle;
}) {
  const at = text.indexOf(mark);
  if (at < 0) return <Text style={titleStyle}>{text}</Text>;
  return (
    <View style={{ flexDirection: "row" }} accessible accessibilityLabel={text}>
      {at > 0 && <Text style={titleStyle}>{text.slice(0, at)}</Text>}
      <View>
        <View
          style={{
            position: "absolute",
            left: -3,
            right: -3,
            bottom: 6,
            height: 15,
            borderRadius: 4,
            backgroundColor: colors.yellow,
          }}
        />
        <Text style={titleStyle}>{mark}</Text>
      </View>
    </View>
  );
}
