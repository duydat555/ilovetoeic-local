import React, { createContext, useCallback, useContext } from "react";
import {
  ScrollView,
  Text as NativeText,
  View,
  StyleSheet,
  Platform,
  type TextProps,
} from "react-native";
import { PressableScale as Pressable, ScreenEnter } from "./motion";
import { Image } from "expo-image";
import Svg, { Circle, Polyline } from "react-native-svg";
import * as ExpoRouter from "expo-router";
import { QueryClientContext, useQuery } from "@tanstack/react-query";
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  Search,
  UserRound,
} from "lucide-react-native";
import type { LucideIcon } from "lucide-react-native";
import { colors, fonts, radius } from "../core/theme";
import { api } from "../core/api";
import { useSession } from "../core/session";

const { router } = ExpoRouter;

/** Figma tokens used on the main tab screens. */
export const tint = {
  card: "#F4F6FA",
  blue: "#E8F0FB",
  green: "#ECFDF5",
  slate: "#F1F5F9",
  yellowSoft: "#FFF4CC",
  bar: "#CBD5E1",
  track: "#E2E8F0",
  heroEnd: "#2C4476",
} as const;

const rounded = fonts.bold;
const OverviewTypeContext = createContext(false);
/** Figma uses SF Pro: opt in on Overview only; other tabs retain bundled type. */
export function OverviewTypography({ children }: React.PropsWithChildren) {
  return (
    <OverviewTypeContext.Provider value>
      {children}
    </OverviewTypeContext.Provider>
  );
}
function Text({ style, ...props }: TextProps) {
  const native = useContext(OverviewTypeContext);
  const flat = StyleSheet.flatten(style);
  const weight =
    flat?.fontFamily === fonts.bold
      ? "700"
      : flat?.fontFamily === fonts.medium
        ? "600"
        : "400";
  return (
    <NativeText
      {...props}
      style={[
        style,
        native
          ? {
              fontFamily: Platform.OS === "ios" ? "System" : "sans-serif",
              fontWeight: weight,
            }
          : undefined,
      ]}
    />
  );
}

/**
 * Back control for the hero header: top-left, translucent pill with a chevron
 * and the previous screen's name. 44pt touch target; falls back to the tabs
 * when there is nothing to go back to (deep link / cold start).
 */
export function HeaderBack({
  label,
  fallback = "/(tabs)",
}: {
  label: string;
  fallback?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Quay lại ${label}`}
      hitSlop={{ top: 4, bottom: 4, left: 8, right: 8 }}
      onPress={() =>
        router.canGoBack() ? router.back() : router.replace(fallback as never)
      }
      style={{
        alignSelf: "flex-start",
        flexDirection: "row",
        alignItems: "center",
        minHeight: 44,
        paddingLeft: 8,
        paddingRight: 14,
        borderRadius: 22,
        backgroundColor: "rgba(255,255,255,0.16)",
      }}
    >
      <ChevronLeft color="white" size={20} />
      <Text
        numberOfLines={1}
        style={{ fontFamily: fonts.medium, fontSize: 15, color: "white" }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/** Figma App Header (192pt gradient) + white sheet that overlaps from y=152. */
/** Navy strip behind a scrolling header so pulling down past the top shows navy, not a white gap. */
export function TopBackdrop() {
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        height: 480,
        backgroundColor: colors.hero,
      }}
    />
  );
}

export function TabScreen({
  title,
  subtitle,
  avatarUri,
  children,
  onRefresh,
  scroll = true,
  pinnedHeader = false,
  back,
}: React.PropsWithChildren<{
  title: string;
  subtitle: string;
  avatarUri?: string | null;
  onRefresh?: () => void;
  scroll?: boolean;
  pinnedHeader?: boolean;
  /** Name of the previous screen; shows a back pill at the top-left of the header. */
  back?: string;
}>) {
  void onRefresh;
  if (pinnedHeader && scroll)
    return (
      <View style={{ flex: 1, backgroundColor: "white" }}>
        <AppHeader
          title={title}
          subtitle={subtitle}
          avatarUri={avatarUri}
          back={back}
        />
        <ScrollView
          contentInsetAdjustmentBehavior="never"
          showsVerticalScrollIndicator={false}
          style={{
            flex: 1,
            marginTop: -40,
            backgroundColor: "white",
            borderTopLeftRadius: radius.sheet,
            borderTopRightRadius: radius.sheet,
            borderCurve: "continuous",
            overflow: "hidden",
          }}
          contentContainerStyle={{
            paddingTop: 20,
            paddingBottom: 130,
            alignItems: "center",
          }}
        >
          <ScreenEnter style={{ width: "100%", maxWidth: 560, gap: 28 }}>
            {children}
          </ScreenEnter>
        </ScrollView>
      </View>
    );
  if (!scroll)
    return (
      <View style={{ flex: 1, backgroundColor: "white" }}>
        <AppHeader
          title={title}
          subtitle={subtitle}
          avatarUri={avatarUri}
          back={back}
        />
        <View
          style={{
            flex: 1,
            marginTop: -40,
            paddingTop: 20,
            borderTopLeftRadius: radius.sheet,
            borderTopRightRadius: radius.sheet,
            backgroundColor: "white",
            width: "100%",
            maxWidth: 560,
            alignSelf: "center",
            overflow: "hidden",
          }}
        >
          {children}
        </View>
      </View>
    );
  return (
    <View style={{ flex: 1, backgroundColor: "white" }}>
      <TopBackdrop />
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 130 }}
        bounces
      >
        <AppHeader
          title={title}
          subtitle={subtitle}
          avatarUri={avatarUri}
          back={back}
        />
        <View
          style={{
            marginTop: -40,
            backgroundColor: "white",
            borderTopLeftRadius: radius.sheet,
            borderTopRightRadius: radius.sheet,
            borderCurve: "continuous",
            paddingTop: 20,
            gap: 28,
            alignItems: "center",
          }}
        >
          <View style={{ width: "100%", maxWidth: 560, gap: 28 }}>
            {children}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

function AppHeader({
  title,
  subtitle,
  avatarUri,
  back,
}: {
  title: string;
  subtitle: string;
  avatarUri?: string | null;
  back?: string;
}) {
  return (
    <View
      style={{
        height: back ? 236 : 192,
        paddingHorizontal: 20,
        paddingTop: back ? 56 : 60,
        experimental_backgroundImage: `linear-gradient(to right, ${colors.hero}, ${tint.heroEnd})`,
        backgroundColor: colors.hero,
      }}
    >
      {!!back && <HeaderBack label={back} />}
      <View style={{ flexDirection: "row", alignItems: "center", height: 56 }}>
        <Text
          accessibilityRole="header"
          style={{
            flex: 1,
            fontFamily: rounded,
            fontSize: 32,
            lineHeight: 40,
            color: "white",
          }}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.56}
        >
          {title}
        </Text>
        <HeaderIcon
          label="Tìm nội dung học"
          icon={Search}
          onPress={() => router.push("/search")}
        />
        <NotificationBell />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Hồ sơ của bạn"
          onPress={() => router.navigate("/(tabs)/profile")}
          style={{
            width: 56,
            height: 56,
            borderRadius: 28,
            marginLeft: 4,
            backgroundColor: colors.yellow,
            alignItems: "center",
            justifyContent: "center",
            overflow: "hidden",
          }}
        >
          {avatarUri ? (
            <Image
              source={{ uri: avatarUri }}
              style={{ width: 56, height: 56 }}
            />
          ) : (
            <UserRound color={colors.navy} size={26} />
          )}
        </Pressable>
      </View>
      <Text
        numberOfLines={1}
        style={{
          marginTop: 8,
          fontFamily: fonts.regular,
          fontSize: 15,
          lineHeight: 20,
          color: "#DDE5F2",
        }}
      >
        {subtitle}
      </Text>
    </View>
  );
}

function HeaderIcon({
  icon: Icon,
  label,
  onPress,
  badge,
}: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  badge?: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={{
        width: 44,
        height: 44,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon color="white" size={22} />
      {!!badge && (
        <View
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
          style={{
            position: "absolute",
            top: 4,
            right: 2,
            minWidth: 20,
            height: 20,
            paddingHorizontal: 4,
            borderRadius: 10,
            backgroundColor: colors.yellow,
            borderWidth: 1.5,
            borderColor: colors.hero,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Text
            style={{
              fontFamily: fonts.bold,
              fontSize: 11,
              lineHeight: 14,
              color: colors.navy,
            }}
          >
            {badge}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

/** Query key shared with `/notifications`, which updates it optimistically. */
export const UNREAD_KEY = "notifications-unread";
export const badgeText = (count: number) => (count > 9 ? "9+" : String(count));

// Screens rendered outside the app shell (some tests) may have no query client or
// no focus events: fall back quietly instead of crashing the header.
const NoClient = createContext<unknown>(undefined);
const ClientContext = (QueryClientContext ??
  NoClient) as React.Context<unknown>;
const useFocusEffectSafe: (effect: () => void) => void =
  (ExpoRouter as { useFocusEffect?: (effect: () => void) => void })
    .useFocusEffect ?? (() => undefined);

function NotificationBell() {
  const client = useContext(ClientContext);
  return client ? (
    <LiveBell />
  ) : (
    <HeaderIcon
      label="Thông báo"
      icon={Bell}
      onPress={() => router.push("/notifications")}
    />
  );
}

/** Bell with the unread count (`/notifications/unread-count`): every 60 s and on focus. */
function LiveBell() {
  const { user } = useSession();
  const q = useQuery({
    queryKey: [UNREAD_KEY, user?.id],
    queryFn: () => api<{ unreadCount: number }>("/notifications/unread-count"),
    enabled: !!user,
    refetchInterval: 60_000,
    staleTime: 15_000,
  });
  const refetch = q.refetch;
  useFocusEffectSafe(
    useCallback(() => {
      if (user) void refetch();
    }, [user, refetch]),
  );
  const count = user ? (q.data?.unreadCount ?? 0) : 0;
  return (
    <HeaderIcon
      label={count ? `Thông báo, ${count} chưa đọc` : "Thông báo"}
      icon={Bell}
      badge={count ? badgeText(count) : undefined}
      onPress={() => router.push("/notifications")}
    />
  );
}

const pad = { paddingHorizontal: 20, gap: 14 } as const;

export function Block({ children }: React.PropsWithChildren) {
  return <View style={pad}>{children}</View>;
}

/** Figma Section Header. */
export function SectionHeader({
  title,
  count,
  link,
  onLink,
}: {
  title: string;
  count?: number;
  link?: string;
  onLink?: () => void;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "baseline",
        justifyContent: "space-between",
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "baseline",
          gap: 4,
          flexShrink: 1,
        }}
      >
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
        {count !== undefined && (
          <Text
            style={{
              fontFamily: fonts.regular,
              fontSize: 15,
              color: colors.textSecondary,
            }}
          >
            ({count})
          </Text>
        )}
      </View>
      {link && onLink && (
        <Pressable accessibilityRole="link" onPress={onLink} hitSlop={10}>
          <Text
            style={{
              fontFamily: fonts.medium,
              fontSize: 15,
              color: colors.navy,
            }}
          >
            {link}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

/** Figma Banner (Theme=Thi thử): mascot, stickers and one primary action. */
export function Banner({
  variant = "exam",
  line1,
  line2,
  action,
  onPress,
  dots = false,
}: {
  dots?: boolean;
  variant?: "exam" | "listening" | "vocabulary";
  line1: string;
  line2: string;
  action: string;
  onPress: () => void;
}) {
  if (variant === "listening")
    return (
      <ListeningBanner
        line1={line1}
        line2={line2}
        action={action}
        onPress={onPress}
      />
    );
  return (
    <View style={{ paddingHorizontal: 20, gap: 12, alignItems: "center" }}>
      <View
        style={{
          width: "100%",
          height: 176,
          borderRadius: 24,
          borderCurve: "continuous",
          backgroundColor: variant === "vocabulary" ? "#ECFDF5" : tint.blue,
          overflow: "hidden",
          shadowColor: colors.navy,
          shadowOpacity: 0.1,
          shadowRadius: 24,
          shadowOffset: { width: 0, height: 10 },
          elevation: 6,
        }}
      >
        <Image
          source={require("../../assets/figma/banner-ring.svg")}
          contentFit="fill"
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            right: 0,
            height: 176,
          }}
        />
        <Image
          source={
            variant === "vocabulary"
              ? require("../../assets/figma/vocabulary-mascot.png")
              : require("../../assets/figma/banner-mascot.png")
          }
          contentFit="contain"
          accessibilityLabel="Cáo vàng đang làm bài"
          style={{
            position: "absolute",
            right: 14,
            top: 14,
            width: 136,
            height: 148,
          }}
        />
        <Image
          source={
            variant === "vocabulary"
              ? require("../../assets/figma/vocabulary-sticker-a.png")
              : require("../../assets/figma/sticker-a.png")
          }
          contentFit="contain"
          style={{
            position: "absolute",
            right: 5,
            top: 2,
            width: 34,
            height: 34,
            transform: [{ rotate: "-10deg" }],
          }}
        />
        <Image
          source={
            variant === "vocabulary"
              ? require("../../assets/figma/vocabulary-sticker-b.png")
              : require("../../assets/figma/sticker-b.png")
          }
          contentFit="contain"
          style={{
            position: "absolute",
            left: "47%",
            top: 124,
            width: 28,
            height: 28,
            transform: [{ rotate: "-8deg" }],
          }}
        />
        <Text
          style={{
            position: "absolute",
            left: 20,
            top: 26,
            fontFamily: rounded,
            fontSize: 20,
            lineHeight: 24,
            color: colors.navy,
          }}
        >
          {line1}
          {"\n"}
          {line2}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={onPress}
          style={({ pressed }) => ({
            position: "absolute",
            left: 20,
            top: 112,
            height: 44,
            paddingHorizontal: 16,
            borderRadius: radius.md,
            borderCurve: "continuous",
            backgroundColor: colors.navy,
            alignItems: "center",
            justifyContent: "center",
            opacity: pressed ? 0.88 : 1,
          })}
        >
          <Text
            style={{ fontFamily: fonts.medium, fontSize: 15, color: "white" }}
          >
            {action}
          </Text>
        </Pressable>
      </View>
      {dots && (
        <Image
          accessibilityLabel="Bannner thi thử"
          source={require("../../assets/figma/overview-dots.svg")}
          style={{ width: 40, height: 8 }}
          contentFit="contain"
        />
      )}
    </View>
  );
}

/** Figma Task Row. Style=Highlight is yellow; at most one per screen. */
export function TaskRow({
  lead,
  unit,
  icon: Icon,
  title,
  detail,
  note,
  highlight,
  onPress,
  compact = false,
}: {
  compact?: boolean;
  lead?: string;
  unit?: string;
  icon?: LucideIcon;
  title: string;
  detail: string;
  note: string;
  highlight?: boolean;
  onPress: () => void;
}) {
  const ink = colors.navy;
  const muted = highlight ? colors.navy : colors.textSecondary;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 80,
        flexDirection: "row",
        alignItems: "center",
        gap: 14,
        paddingLeft: 16,
        paddingRight: 14,
        paddingVertical: compact ? 8 : 14,
        borderRadius: 18,
        borderCurve: "continuous",
        backgroundColor: highlight ? colors.yellow : tint.card,
        opacity: pressed ? 0.92 : 1,
      })}
    >
      <View style={{ width: 44, alignItems: "center" }}>
        {lead !== undefined ? (
          <>
            <Text
              style={{
                fontFamily: rounded,
                fontSize: 20,
                lineHeight: 24,
                color: ink,
              }}
            >
              {lead}
            </Text>
            <Text
              style={{
                fontFamily: fonts.regular,
                fontSize: 13,
                lineHeight: 18,
                color: ink,
              }}
            >
              {unit}
            </Text>
          </>
        ) : (
          Icon && <Icon color={ink} size={26} />
        )}
      </View>
      <View
        style={{
          width: 1,
          height: 52,
          backgroundColor: compact || highlight ? colors.navy : colors.border,
        }}
      />
      <View style={{ flex: 1, gap: 2 }}>
        <Text
          numberOfLines={1}
          style={{
            fontFamily: fonts.medium,
            fontSize: 17,
            lineHeight: 22,
            color: ink,
          }}
        >
          {title}
        </Text>
        <Text
          numberOfLines={1}
          style={{
            fontFamily: fonts.regular,
            fontSize: 15,
            lineHeight: 20,
            color: muted,
          }}
        >
          {detail}
        </Text>
        <Text
          numberOfLines={1}
          style={{
            fontFamily: fonts.medium,
            fontSize: 13,
            lineHeight: 18,
            color: muted,
          }}
        >
          {note}
        </Text>
      </View>
      <ChevronRight color={highlight ? ink : colors.textSecondary} size={20} />
    </Pressable>
  );
}

const toneBg = {
  yellow: tint.yellowSoft,
  blue: tint.blue,
  green: tint.green,
  slate: tint.slate,
};
const toneDot = {
  yellow: colors.yellow,
  blue: "#4A90E2",
  green: "#10B981",
  slate: "#64748B",
};

/** Figma Progress Card (168x160). */
export function ProgressCard({
  tone,
  label,
  value,
  unit,
  note,
  onPress,
}: {
  tone: keyof typeof toneBg;
  label: string;
  value: string;
  unit?: string;
  note: string;
  onPress?: () => void;
}) {
  return (
    <Pressable
      accessibilityRole={onPress ? "button" : undefined}
      disabled={!onPress}
      onPress={onPress}
      style={{
        width: 168,
        height: 160,
        padding: 16,
        gap: 10,
        borderRadius: 20,
        borderCurve: "continuous",
        backgroundColor: toneBg[tone],
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <View
          style={{
            width: 8,
            height: 8,
            borderRadius: 4,
            backgroundColor: toneDot[tone],
          }}
        />
        <Text
          style={{ fontFamily: fonts.medium, fontSize: 15, color: colors.navy }}
        >
          {label}
        </Text>
      </View>
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: 4 }}>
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
        {!!unit && (
          <Text
            style={{
              fontFamily: fonts.regular,
              fontSize: 15,
              color: colors.textSecondary,
            }}
          >
            {unit}
          </Text>
        )}
      </View>
      <Text
        numberOfLines={3}
        style={{
          fontFamily: fonts.regular,
          fontSize: 13,
          lineHeight: 18,
          color: colors.textSecondary,
        }}
      >
        {note}
      </Text>
    </Pressable>
  );
}

export function HScroll({ children }: React.PropsWithChildren) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ paddingHorizontal: 20, gap: 12 }}
    >
      {children}
    </ScrollView>
  );
}

/** Figma Weekly Chart: 7 bars in an 84pt frame, today in navy. */
export function WeeklyChart({
  total,
  goal,
  bars,
  onPress,
}: {
  onPress?: () => void;
  total: string;
  goal: string;
  bars: { label: string; minutes: number; today: boolean }[];
}) {
  const max = Math.max(60, ...bars.map((b) => b.minutes));
  return (
    <Pressable
      accessibilityRole={onPress ? "button" : undefined}
      onPress={onPress}
      style={{
        backgroundColor: tint.card,
        borderRadius: 20,
        borderCurve: "continuous",
        paddingHorizontal: 18,
        paddingVertical: 16,
        gap: 12,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          flexWrap: "wrap",
          alignItems: "baseline",
          columnGap: 6,
        }}
      >
        <Text
          style={{
            fontFamily: rounded,
            fontSize: 22,
            lineHeight: 28,
            color: colors.navy,
            flexShrink: 1,
          }}
        >
          {total}
        </Text>
        <Text
          style={{
            fontFamily: fonts.regular,
            fontSize: 15,
            color: colors.textSecondary,
            flexShrink: 1,
          }}
        >
          / {goal}
        </Text>
      </View>
      <View
        style={{
          height: 112,
          flexDirection: "row",
          alignItems: "flex-end",
          justifyContent: "space-between",
        }}
      >
        {bars.map((b) => (
          <View key={b.label} style={{ alignItems: "center", gap: 6 }}>
            <View style={{ height: 84, width: 30, justifyContent: "flex-end" }}>
              <View
                style={{
                  height: Math.max(4, (b.minutes / max) * 84),
                  borderRadius: 6,
                  backgroundColor: b.today ? colors.navy : tint.bar,
                }}
              />
            </View>
            <Text
              style={{
                fontFamily: b.today ? fonts.medium : fonts.regular,
                fontSize: 13,
                lineHeight: 18,
                color: b.today ? colors.navy : colors.textSecondary,
              }}
            >
              {b.label}
            </Text>
          </View>
        ))}
      </View>
    </Pressable>
  );
}

/** Figma Score Chart, drawn from real scores. */
export function ScoreChart({
  scores,
  target,
}: {
  scores: number[];
  target: number;
}) {
  const w = 326;
  const h = 120;
  const lo = Math.min(...scores, target) - 40;
  const hi = Math.max(...scores, target) + 40;
  const pts = scores.map((s, i) => [
    scores.length === 1 ? w / 2 : (i / (scores.length - 1)) * (w - 40),
    h - ((s - lo) / (hi - lo)) * h,
  ]);
  const last = pts[pts.length - 1];
  const targetY = h - ((target - lo) / (hi - lo)) * h;
  return (
    <View
      style={{
        height: 152,
        backgroundColor: tint.card,
        borderRadius: 20,
        borderCurve: "continuous",
      }}
    >
      <Text
        style={{
          position: "absolute",
          left: 18,
          top: 13,
          fontFamily: fonts.regular,
          fontSize: 13,
          color: colors.textSecondary,
        }}
      >
        Mục tiêu {target}
      </Text>
      <Svg
        width={w}
        height={h}
        style={{ position: "absolute", left: 18, top: 16 }}
      >
        <Polyline
          points={`0,${targetY} ${w},${targetY}`}
          stroke={tint.bar}
          strokeWidth={1}
          strokeDasharray="3 5"
        />
        <Polyline
          points={pts.map((p) => p.join(",")).join(" ")}
          stroke={colors.navy}
          strokeWidth={2.5}
          fill="none"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
        <Circle
          cx={last[0]}
          cy={last[1]}
          r={6}
          fill={colors.yellow}
          stroke={colors.navy}
          strokeWidth={2}
        />
      </Svg>
      <Text
        style={{
          position: "absolute",
          left: 18 + last[0] - 14,
          top: Math.max(8, 16 + last[1] - 30),
          fontFamily: fonts.medium,
          fontSize: 15,
          color: colors.navy,
        }}
      >
        {scores[scores.length - 1]}
      </Text>
    </View>
  );
}

/** Figma Part Row inside the "Bảng Part" card. `emphasis` marks the lowest part. */
export function PartCard({
  prediction,
  rows,
  onPrediction,
  onRows,
}: {
  onRows?: () => void;
  prediction?: string;
  rows: { label: string; pct: number; emphasis: boolean }[];
  onPrediction?: () => void;
}) {
  return (
    <View
      style={{
        backgroundColor: tint.card,
        borderRadius: 20,
        borderCurve: "continuous",
        paddingHorizontal: 18,
        paddingVertical: 16,
        gap: 12,
      }}
    >
      {prediction && (
        <Pressable
          accessibilityRole="button"
          onPress={onPrediction}
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <Text
            style={{
              fontFamily: fonts.medium,
              fontSize: 15,
              color: colors.textSecondary,
            }}
          >
            Dự đoán điểm thi
          </Text>
          <Text
            style={{
              fontFamily: fonts.medium,
              fontSize: 17,
              color: colors.navy,
            }}
          >
            {prediction}
          </Text>
        </Pressable>
      )}
      <Pressable
        accessibilityRole={onRows ? "button" : undefined}
        disabled={!onRows}
        onPress={onRows}
        style={{ gap: 12 }}
      >
        {rows.map((r) => (
          <View
            key={r.label}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              height: 20,
            }}
          >
            <Text
              style={{
                width: 52,
                fontFamily: r.emphasis ? fonts.medium : fonts.regular,
                fontSize: 15,
                color: colors.navy,
              }}
            >
              {r.label}
            </Text>
            <View
              style={{
                flex: 1,
                height: 8,
                borderRadius: 999,
                backgroundColor: tint.track,
                overflow: "hidden",
              }}
            >
              <View
                style={{
                  width: `${Math.max(0, Math.min(100, r.pct))}%`,
                  height: "100%",
                  borderRadius: 4,
                  backgroundColor: r.emphasis ? colors.yellow : tint.bar,
                }}
              />
            </View>
            <Text
              style={{
                width: 40,
                textAlign: "right",
                fontFamily: r.emphasis ? fonts.medium : fonts.regular,
                fontSize: 15,
                color: r.emphasis ? colors.navy : colors.textSecondary,
              }}
            >
              {Math.round(r.pct)}%
            </Text>
          </View>
        ))}
      </Pressable>
    </View>
  );
}

/** Figma List Row group ("Lối vào khác"). */
export function ListGroup({
  items,
}: {
  items: {
    icon: LucideIcon;
    title: string;
    detail?: string;
    onPress: () => void;
  }[];
}) {
  return (
    <View
      style={{
        backgroundColor: tint.card,
        borderRadius: 20,
        borderCurve: "continuous",
        overflow: "hidden",
      }}
    >
      {items.map((it, i) => (
        <Pressable
          key={it.title}
          accessibilityRole="button"
          onPress={it.onPress}
          style={({ pressed }) => ({
            minHeight: 64,
            flexDirection: "row",
            alignItems: "center",
            gap: 14,
            paddingLeft: 18,
            paddingRight: 14,
            paddingVertical: 12,
            borderBottomWidth: i === items.length - 1 ? 0 : 1,
            borderBottomColor: colors.border,
            opacity: pressed ? 0.85 : 1,
          })}
        >
          <it.icon color={colors.navy} size={22} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text
              style={{
                fontFamily: fonts.medium,
                fontSize: 17,
                lineHeight: 22,
                color: colors.navy,
              }}
            >
              {it.title}
            </Text>
            {!!it.detail && (
              <Text
                numberOfLines={1}
                style={{
                  fontFamily: fonts.regular,
                  fontSize: 15,
                  lineHeight: 20,
                  color: colors.textSecondary,
                }}
              >
                {it.detail}
              </Text>
            )}
          </View>
          <ChevronRight color={colors.textSecondary} size={20} />
        </Pressable>
      ))}
    </View>
  );
}

function ListeningBanner({
  line1,
  line2,
  action,
  onPress,
}: {
  line1: string;
  line2: string;
  action: string;
  onPress: () => void;
}) {
  return (
    <View style={{ paddingHorizontal: 20 }}>
      <View
        style={{
          height: 176,
          borderRadius: 24,
          borderCurve: "continuous",
          backgroundColor: tint.yellowSoft,
          overflow: "hidden",
        }}
      >
        <Image
          source={require("../../assets/figma/practice-ring.svg")}
          style={{ position: "absolute", width: "100%", height: 176 }}
          contentFit="fill"
        />
        <Image
          source={require("../../assets/figma/practice-mascot.png")}
          style={{
            position: "absolute",
            right: 33,
            top: 14,
            width: 93,
            height: 148,
          }}
          contentFit="contain"
        />
        <Image
          source={require("../../assets/figma/practice-chat.png")}
          style={{
            position: "absolute",
            right: 142,
            top: 84,
            width: 32,
            height: 32,
            transform: [{ rotate: "8deg" }],
          }}
          contentFit="contain"
        />
        <Image
          source={require("../../assets/figma/practice-headphones.png")}
          style={{
            position: "absolute",
            right: 8,
            top: 8,
            width: 32,
            height: 32,
            transform: [{ rotate: "-8deg" }],
          }}
          contentFit="contain"
        />
        <Image
          source={require("../../assets/figma/practice-chart.png")}
          style={{
            position: "absolute",
            right: 8,
            top: 124,
            width: 28,
            height: 28,
          }}
          contentFit="contain"
        />
        <Text
          style={{
            position: "absolute",
            left: 20,
            top: 26,
            fontFamily: fonts.bold,
            fontSize: 20,
            lineHeight: 24,
            color: colors.navy,
          }}
        >
          {line1}
          {"\n"}
          {line2}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={onPress}
          style={({ pressed }) => ({
            position: "absolute",
            left: 20,
            top: 112,
            minHeight: 44,
            paddingHorizontal: 16,
            borderRadius: 14,
            backgroundColor: colors.navy,
            justifyContent: "center",
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Text
            style={{ fontFamily: fonts.medium, fontSize: 15, color: "white" }}
          >
            {action}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
