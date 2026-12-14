import { Image as AssetImage, type ImageSource } from "expo-image";
import React, { useEffect, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from "react-native";
import { PressableScale as Pressable } from "./motion";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { ChevronRight, Search, UserRound, WifiOff } from "lucide-react-native";
import type { LucideIcon } from "lucide-react-native";
import { colors as c, fonts } from "../core/theme";
import { useFeatureFlags, type FeatureKey } from "../core/features";
import { useSession } from "../core/session";
import { errorMessage } from "../core/api";

export function Title({
  children,
  small = false,
  lines,
}: React.PropsWithChildren<{ small?: boolean; lines?: number }>) {
  return (
    <Text numberOfLines={lines} style={small ? s.titleSmall : s.title}>
      {children}
    </Text>
  );
}
export function Copy({
  children,
  muted = false,
  small = false,
  lines,
}: React.PropsWithChildren<{
  muted?: boolean;
  small?: boolean;
  /** Longest the text may get before it is cut with an ellipsis; unlimited by default. */
  lines?: number;
}>) {
  return (
    <Text
      numberOfLines={lines}
      style={[s.copy, muted && { color: c.muted }, small && { fontSize: 12 }]}
    >
      {children}
    </Text>
  );
}
export function Card({
  children,
  color = c.canvas,
  style,
  onPress,
}: React.PropsWithChildren<{
  color?: string;
  style?: ViewStyle;
  onPress?: () => void;
}>) {
  return onPress ? (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        s.card,
        { backgroundColor: color },
        style,
        pressed && s.pressed,
      ]}
    >
      {children}
    </Pressable>
  ) : (
    <View style={[s.card, { backgroundColor: color }, style]}>{children}</View>
  );
}
export function Button({
  title,
  onPress,
  secondary = false,
  yellow = false,
  disabled = false,
  testID,
}: {
  title: string;
  onPress: () => void;
  secondary?: boolean;
  yellow?: boolean;
  disabled?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        s.button,
        secondary && { backgroundColor: c.blue },
        yellow && { backgroundColor: c.yellow },
        disabled && { opacity: 0.45 },
        pressed && s.pressed,
      ]}
    >
      <Text style={[s.buttonText, (secondary || yellow) && { color: c.navy }]}>
        {title}
      </Text>
    </Pressable>
  );
}
export function Section({
  title,
  action,
  onPress,
}: {
  title: string;
  action?: string;
  onPress?: () => void;
}) {
  return (
    <View style={s.section}>
      <Text style={s.sectionTitle}>{title}</Text>
      {action && (
        <Pressable
          accessibilityRole="button"
          onPress={onPress}
          style={{ minHeight: 44, justifyContent: "center" }}
        >
          <Text style={s.link}>{action}</Text>
        </Pressable>
      )}
    </View>
  );
}
export function Feature({
  title,
  subtitle,
  icon: Icon,
  imageSource,
  onPress,
  highlight = false,
  feature,
}: {
  title: string;
  subtitle: string;
  icon?: LucideIcon;
  imageSource?: ImageSource;
  onPress: () => void;
  highlight?: boolean;
  feature?: FeatureKey;
}) {
  const flags = useFeatureFlags();
  if (feature && !flags.allowed(feature)) return null;
  return (
    <Card
      color={highlight ? c.yellow : c.canvas}
      onPress={onPress}
      style={s.feature}
    >
      <View style={s.iconBox}>
        {imageSource ? (
          <AssetImage
            source={imageSource}
            contentFit="contain"
            style={{ width: 46, height: 46 }}
          />
        ) : Icon ? (
          <Icon color={c.navy} size={24} strokeWidth={1.8} />
        ) : null}
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={s.rowTitle}>{title}</Text>
        <Copy small muted>
          {subtitle}
        </Copy>
      </View>
      <ChevronRight color={c.muted} size={20} />
    </Card>
  );
}
export function Stat({
  label,
  value,
  note,
  color = c.blue,
}: {
  label: string;
  value: string;
  note: string;
  color?: string;
}) {
  return (
    <Card color={color} style={{ flex: 1, gap: 8, padding: 16 }}>
      <Copy small muted>
        {label}
      </Copy>
      <Text style={s.stat}>{value}</Text>
      <Copy small muted>
        {note}
      </Copy>
    </Card>
  );
}
export function Screen({
  title,
  children,
  subtitle,
  scroll = true,
}: React.PropsWithChildren<{
  title: string;
  subtitle?: string;
  scroll?: boolean;
}>) {
  const { user } = useSession();
  return (
    <SafeAreaView edges={["left", "right"]} style={s.screen}>
      <SafeAreaView edges={["top"]} style={{ backgroundColor: c.navy }}>
        <View style={s.header}>
          <View style={{ flex: 1, gap: 5 }}>
            <Text style={s.headerTitle}>{title}</Text>
            <Text style={s.headerSub}>
              {subtitle ||
                `${user?.name || "Mỗi ngày một bước"} · Mục tiêu ${user?.targetScore || 750}`}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Tìm nội dung học"
            onPress={() => router.push("/search")}
            style={s.headerButton}
          >
            <Search color="white" size={24} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Hồ sơ của bạn"
            onPress={() => router.navigate("/(tabs)/profile")}
            style={[
              s.headerButton,
              { backgroundColor: c.yellow, borderRadius: 24 },
            ]}
          >
            <UserRound color={c.navy} size={24} />
          </Pressable>
        </View>
      </SafeAreaView>
      {scroll ? (
        <ScrollView
          style={s.sheet}
          contentContainerStyle={s.content}
          contentInsetAdjustmentBehavior="automatic"
        >
          <View style={s.maxWidth}>{children}</View>
        </ScrollView>
      ) : (
        <View style={[s.sheet, { paddingHorizontal: 20 }]}>
          <View style={[s.maxWidth, { flex: 1, alignSelf: "center" }]}>
            {children}
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}
export function Hero({
  onPress,
  title = "Thêm tự tin,\nthêm điểm số.",
  action = "Khám phá đề thi",
}: {
  onPress: () => void;
  title?: string;
  action?: string;
}) {
  return (
    <Card
      color={c.blue}
      style={{
        padding: 20,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
      }}
    >
      <View style={{ flex: 1, gap: 14 }}>
        <Text style={s.eyebrow}>SẴN SÀNG BỨT PHÁ</Text>
        <Text style={s.heroTitle}>{title}</Text>
        <Button title={action} onPress={onPress} />
      </View>
      <Image
        accessibilityLabel="Cáo vàng đang học bài"
        source={require("../../assets/brand/study-fox.png")}
        style={{ width: "39%", height: 170 }}
        resizeMode="contain"
      />
    </Card>
  );
}
export function ErrorState({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry: () => void;
}) {
  return (
    <Card style={{ gap: 16, alignItems: "center" }}>
      <WifiOff color={c.muted} size={36} />
      <Title small>Chưa tải được nội dung</Title>
      <Copy muted>{errorMessage(error)}</Copy>
      <Button title="Thử lại" onPress={onRetry} />
    </Card>
  );
}
export function BoneyardSkeleton() {
  const [opacity] = useState(() => new Animated.Value(1));
  useEffect(() => {
    let motion: Animated.CompositeAnimation | undefined;
    let alive = true;
    const apply = (reduced: boolean) => {
      motion?.stop();
      opacity.setValue(1);
      if (!reduced && alive) {
        motion = Animated.loop(
          Animated.sequence([
            Animated.timing(opacity, {
              toValue: 0.45,
              duration: 850,
              useNativeDriver: true,
            }),
            Animated.timing(opacity, {
              toValue: 1,
              duration: 850,
              useNativeDriver: true,
            }),
          ]),
        );
        motion.start();
      }
    };
    AccessibilityInfo.isReduceMotionEnabled().then(apply);
    const listener = AccessibilityInfo.addEventListener(
      "reduceMotionChanged",
      apply,
    );
    return () => {
      alive = false;
      motion?.stop();
      listener.remove();
    };
  }, [opacity]);
  return (
    <Animated.View
      accessibilityLabel="Đang tải nội dung"
      style={{ opacity, gap: 12 }}
    >
      {[0, 1, 2].map((i) => (
        <Card key={i} style={{ gap: 14 }}>
          <View style={[s.bone, { width: "62%", height: 18 }]} />
          <View style={[s.bone, { width: "88%", height: 12 }]} />
          <View style={[s.bone, { height: 44 }]} />
        </Card>
      ))}
    </Animated.View>
  );
}
export const ui = StyleSheet.create({
  row: { flexDirection: "row", gap: 12 },
  stack: { gap: 14 },
  input: {
    backgroundColor: c.canvas,
    borderRadius: 16,
    padding: 16,
    minHeight: 54,
    // Hairline border keeps inputs visible on canvas-coloured cards as well as on white.
    borderWidth: 1,
    borderColor: c.border,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: c.navy,
  },
  label: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: c.navy,
    marginBottom: 8,
  },
  error: { fontFamily: fonts.regular, color: c.red, lineHeight: 22 },
  chip: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    minHeight: 44,
    borderRadius: 20,
    backgroundColor: c.canvas,
    borderWidth: 1,
    borderColor: c.border,
  },
  chipText: { color: c.navy, fontFamily: fonts.medium, fontSize: 13 },
});
const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.navy },
  header: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 22,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  headerTitle: {
    fontFamily: fonts.bold,
    fontSize: 27,
    color: "white",
    lineHeight: 38,
  },
  headerSub: {
    fontFamily: fonts.regular,
    fontSize: 12,
    color: "#CED8EA",
    lineHeight: 20,
  },
  headerButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  sheet: {
    flex: 1,
    backgroundColor: "white",
    borderTopLeftRadius: 30,
    borderTopRightRadius: 30,
  },
  content: { padding: 20, paddingBottom: 110, alignItems: "center" },
  maxWidth: { width: "100%", maxWidth: 800 },
  card: { backgroundColor: c.canvas, padding: 20, borderRadius: 22 },
  pressed: { opacity: 0.72 },
  title: {
    fontFamily: fonts.bold,
    fontSize: 28,
    lineHeight: 40,
    color: c.navy,
  },
  titleSmall: {
    fontFamily: fonts.bold,
    fontSize: 21,
    lineHeight: 30,
    color: c.navy,
  },
  copy: {
    fontFamily: fonts.regular,
    fontSize: 14,
    lineHeight: 23,
    color: c.navy,
  },
  button: {
    minHeight: 52,
    paddingHorizontal: 17,
    paddingVertical: 14,
    backgroundColor: c.navy,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  buttonText: {
    fontFamily: fonts.medium,
    fontSize: 14,
    color: "white",
    lineHeight: 22,
    textAlign: "center",
  },
  section: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginTop: 25,
    marginBottom: 14,
    minHeight: 30,
  },
  sectionTitle: {
    fontFamily: fonts.bold,
    fontSize: 20,
    color: c.navy,
    flex: 1,
    lineHeight: 28,
  },
  link: { fontFamily: fonts.medium, fontSize: 13, color: c.navy },
  feature: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    padding: 16,
    marginBottom: 12,
  },
  iconBox: {
    height: 46,
    width: 46,
    borderRadius: 14,
    backgroundColor: "#FFFFFF99",
    alignItems: "center",
    justifyContent: "center",
  },
  rowTitle: {
    fontFamily: fonts.medium,
    fontSize: 15,
    color: c.navy,
    lineHeight: 23,
  },
  stat: { fontFamily: fonts.bold, fontSize: 28, color: c.navy },
  eyebrow: {
    fontFamily: fonts.bold,
    fontSize: 9,
    letterSpacing: 1,
    color: c.muted,
  },
  heroTitle: {
    fontFamily: fonts.bold,
    fontSize: 21,
    lineHeight: 31,
    color: c.navy,
  },
  bone: { height: 12, backgroundColor: c.line, borderRadius: 8 },
});
