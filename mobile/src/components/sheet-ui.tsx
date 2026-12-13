import React from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { PressableScale as Pressable, ScreenEnter } from "./motion";
import { ChevronRight, TriangleAlert, WifiOff } from "lucide-react-native";
import { PrimaryButton } from "./figma-ui";
import { HeaderBack, TopBackdrop, tint } from "./dash";
import { colors, fonts, radius } from "../core/theme";

const rounded = fonts.bold;

/** Body of a native form sheet (Figma: white sheet, 32pt radius, grabber). */
export function SheetBody({
  title,
  subtitle,
  children,
}: React.PropsWithChildren<{ title: string; subtitle?: string }>) {
  return (
    <ScrollView
      contentInsetAdjustmentBehavior="never"
      keyboardShouldPersistTaps="handled"
      style={{ backgroundColor: "white" }}
      contentContainerStyle={{
        padding: 24,
        paddingTop: 28,
        paddingBottom: 40,
        gap: 16,
      }}
    >
      <View style={{ gap: 6 }}>
        <Text
          accessibilityRole="header"
          style={{
            fontFamily: rounded,
            fontSize: 20,
            lineHeight: 26,
            color: colors.navy,
          }}
        >
          {title}
        </Text>
        {!!subtitle && (
          <Text
            style={{
              fontFamily: fonts.regular,
              fontSize: 15,
              lineHeight: 20,
              color: colors.textSecondary,
            }}
          >
            {subtitle}
          </Text>
        )}
      </View>
      {children}
    </ScrollView>
  );
}

/** Full page: gradient header with a top-left back pill, then a white sheet. */
export function PageScreen({
  title,
  subtitle,
  back = "Tổng quan",
  children,
}: React.PropsWithChildren<{
  title: string;
  subtitle: string;
  back?: string;
}>) {
  return (
    <View style={{ flex: 1, backgroundColor: "white" }}>
      <TopBackdrop />
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 60 }}
      >
        <View
          style={{
            height: 230,
            paddingHorizontal: 20,
            paddingTop: 56,
            experimental_backgroundImage: `linear-gradient(to right, ${colors.hero}, ${tint.heroEnd})`,
            backgroundColor: colors.hero,
          }}
        >
          <HeaderBack label={back} />
          <Text
            accessibilityRole="header"
            style={{
              marginTop: 6,
              fontFamily: rounded,
              fontSize: 28,
              lineHeight: 36,
              color: "white",
            }}
          >
            {title}
          </Text>
          <Text
            style={{
              marginTop: 10,
              fontFamily: fonts.regular,
              fontSize: 15,
              lineHeight: 20,
              color: "#DDE5F2",
            }}
          >
            {subtitle}
          </Text>
        </View>
        <View
          style={{
            marginTop: -40,
            backgroundColor: "white",
            borderTopLeftRadius: radius.sheet,
            borderTopRightRadius: radius.sheet,
            borderCurve: "continuous",
            paddingHorizontal: 20,
            paddingTop: 24,
            gap: 20,
            alignItems: "center",
          }}
        >
          <ScreenEnter style={{ width: "100%", maxWidth: 560, gap: 20 }}>
            {children}
          </ScreenEnter>
        </View>
      </ScrollView>
    </View>
  );
}

/** Figma List Row with a selected state (yellow) used by level/goal pickers. */
export function PickRow({
  title,
  note,
  selected,
  muted,
  lead,
  onPress,
}: {
  title: string;
  note?: string;
  selected?: boolean;
  muted?: boolean;
  lead?: string;
  onPress?: () => void;
}) {
  return (
    <Pressable
      accessibilityRole={onPress ? "button" : undefined}
      accessibilityState={{ selected: !!selected }}
      disabled={!onPress}
      onPress={onPress}
      style={{
        minHeight: 64,
        flexDirection: "row",
        alignItems: "center",
        gap: 14,
        paddingHorizontal: 16,
        paddingVertical: 10,
        borderRadius: radius.lg,
        borderCurve: "continuous",
        backgroundColor: selected ? tint.yellowSoft : tint.card,
      }}
    >
      {lead !== undefined && (
        <Text
          style={{
            width: 34,
            fontFamily: rounded,
            fontSize: 20,
            color: colors.navy,
            opacity: muted ? 0.55 : 1,
          }}
        >
          {lead}
        </Text>
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <Text
          style={{
            fontFamily: fonts.medium,
            fontSize: 17,
            lineHeight: 22,
            color: colors.navy,
            opacity: muted ? 0.6 : 1,
          }}
        >
          {title}
        </Text>
        {!!note && (
          <Text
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
      {onPress && <ChevronRight color={colors.textSecondary} size={18} />}
    </Pressable>
  );
}

/** Figma Chip (default / selected). */
export function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={{
        flexGrow: 1,
        flexBasis: "30%",
        minHeight: 48,
        paddingVertical: 10,
        paddingHorizontal: 12,
        borderRadius: 24,
        backgroundColor: selected ? tint.yellowSoft : tint.card,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text
        style={{ fontFamily: fonts.medium, fontSize: 15, color: colors.navy }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** Figma Segmented Control (Ngày / Tháng / Năm). */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  compact = false,
}: {
  options: { key: T; label: string }[];
  value: T;
  onChange: (key: T) => void;
  /** 44pt tall (instead of 52) with 14pt labels, for dense screens. */
  compact?: boolean;
}) {
  return (
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: "row",
        padding: 4,
        borderRadius: 22,
        backgroundColor: tint.card,
        height: compact ? 44 : 52,
      }}
    >
      {options.map((o) => (
        <Pressable
          key={o.key}
          accessibilityRole="tab"
          accessibilityState={{ selected: o.key === value }}
          onPress={() => onChange(o.key)}
          style={{
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 18,
            backgroundColor: o.key === value ? "white" : "transparent",
          }}
        >
          <Text
            style={{
              fontFamily: fonts.medium,
              fontSize: compact ? 14 : 15,
              color: o.key === value ? colors.navy : colors.textSecondary,
            }}
          >
            {o.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/** Figma Stat Tile. */
export function StatTile({
  label,
  value,
  flex = true,
}: {
  label: string;
  value: string;
  flex?: boolean;
}) {
  return (
    <View
      style={{
        flex: flex ? 1 : undefined,
        minHeight: 100,
        padding: 16,
        gap: 10,
        borderRadius: 20,
        borderCurve: "continuous",
        backgroundColor: tint.card,
      }}
    >
      <Text
        style={{
          fontFamily: fonts.regular,
          fontSize: 13,
          lineHeight: 18,
          color: colors.textSecondary,
        }}
      >
        {label}
      </Text>
      <Text
        style={{
          fontFamily: rounded,
          fontSize: 30,
          lineHeight: 36,
          color: colors.navy,
        }}
      >
        {value}
      </Text>
    </View>
  );
}

/** Loading / error / empty states used by every Tổng quan sub-screen (Figma O-03, O-04). */
export function StateBlock({
  kind,
  message,
  onRetry,
}: {
  kind: "loading" | "error" | "offline" | "empty";
  message?: string;
  onRetry?: () => void;
}) {
  if (kind === "loading")
    return (
      <ScreenEnter soft style={{ padding: 32, alignItems: "center" }}>
        <View accessibilityLabel="Đang tải">
          <ActivityIndicator color={colors.navy} />
        </View>
      </ScreenEnter>
    );
  const Icon = kind === "offline" ? WifiOff : TriangleAlert;
  return (
    <ScreenEnter
      style={{
        alignItems: "center",
        gap: 12,
        padding: 24,
        borderRadius: 20,
        backgroundColor: tint.card,
      }}
    >
      {kind !== "empty" && <Icon color={colors.textSecondary} size={32} />}
      <Text
        style={{
          fontFamily: fonts.medium,
          fontSize: 17,
          color: colors.navy,
          textAlign: "center",
        }}
      >
        {message ??
          (kind === "empty" ? "Chưa có dữ liệu" : "Chưa tải được nội dung")}
      </Text>
      {onRetry && (
        <View style={{ alignSelf: "stretch" }}>
          <PrimaryButton title="Thử lại" onPress={onRetry} />
        </View>
      )}
    </ScreenEnter>
  );
}
