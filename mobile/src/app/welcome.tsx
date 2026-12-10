import React, { useState } from "react";
import { Text, View, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import Animated, { FadeIn, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import { Play } from "lucide-react-native";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import { art, HeroStage } from "../components/hero-stage";
import {
  Highlight,
  PageDots,
  PrimaryButton,
  TextButton,
} from "../components/figma-ui";
import { markWelcomeSeen } from "../core/onboarding";
import { colors, fonts, radius } from "../core/theme";

type Step = {
  eyebrow: string;
  lines: [string, string];
  /** which words of line 2 carry the highlighter stroke */
  mark: string;
  body: string;
  primary: string;
  secondary: string;
};

const steps: Step[] = [
  {
    eyebrow: "Không cần học nhiều hơn",
    lines: ["Học đúng phần", "bạn đang yếu"],
    mark: "đang yếu",
    body: "App chỉ ra Part đang kéo điểm bạn xuống.",
    primary: "Tiếp tục",
    secondary: "Bỏ qua",
  },
  {
    eyebrow: "7 Part, mỗi Part 5 Level",
    lines: ["Luyện từng Part,", "từng Level"],
    mark: "từng Level",
    body: "Đúng từ 70% là đạt, lên Level tiếp theo.",
    primary: "Tiếp tục",
    secondary: "Bỏ qua",
  },
  {
    eyebrow: "200 câu trong 120 phút",
    lines: ["Thi thử", "như thi thật"],
    mark: "như thi thật",
    body: "Chấm theo thang 990. Xong đề là biết ngay điểm từng Part.",
    primary: "Tạo tài khoản",
    secondary: "Đã có tài khoản? Đăng nhập",
  },
];

export default function Welcome() {
  const reduce = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { step: stepParam } = useLocalSearchParams<{ step?: string }>();
  const [index, setIndex] = useState(() => {
    const n = Number(stepParam);
    return Number.isInteger(n) && n >= 0 && n < steps.length ? n : 0;
  });
  const step = steps[index];
  const last = index === steps.length - 1;
  const sheetH = 330 + Math.max(insets.bottom, 16);
  const enter = reduce ? undefined : FadeIn.duration(260);

  const finish = async (to: "/login" | "/register" | "/(tabs)") => {
    await markWelcomeSeen();
    router.replace(to);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.hero }}>
      <Animated.View key={`hero-${index}`} entering={enter} style={{ flex: 1 }}>
        <HeroStage area={height - sheetH} objects={art.objects[index]}>
          {(u) => <StepArt index={index} u={u} />}
        </HeroStage>
      </Animated.View>

      <View
        style={{
          height: sheetH,
          backgroundColor: "white",
          borderTopLeftRadius: radius.sheet,
          borderTopRightRadius: radius.sheet,
          borderCurve: "continuous",
          paddingTop: 26,
          paddingHorizontal: 24,
          shadowColor: colors.navy,
          shadowOpacity: 0.08,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: -8 },
          alignItems: "center",
        }}
      >
        <View style={{ width: "100%", maxWidth: 480 }}>
          <Animated.View key={`copy-${index}`} entering={enter}>
            <Text
              style={{
                fontFamily: fonts.regular,
                fontSize: 17,
                lineHeight: 24,
                color: colors.navy,
              }}
            >
              {step.eyebrow}
            </Text>
            <Text style={title}>{step.lines[0]}</Text>
            <Highlight
              text={step.lines[1]}
              mark={step.mark}
              titleStyle={title}
            />
            <View style={{ height: 48, marginTop: 6 }}>
              <Text
                style={{
                  fontFamily: fonts.regular,
                  fontSize: 17,
                  lineHeight: 24,
                  color: colors.textSecondary,
                }}
              >
                {step.body}
              </Text>
            </View>
          </Animated.View>
          <View
            style={{ alignItems: "center", marginTop: 12, marginBottom: 12 }}
          >
            <PageDots count={steps.length} active={index} />
          </View>
          <PrimaryButton
            title={step.primary}
            onPress={() => (last ? finish("/register") : setIndex(index + 1))}
          />
          <TextButton
            title={step.secondary}
            onPress={() => (last ? finish("/login") : finish("/(tabs)"))}
          />
        </View>
      </View>
    </View>
  );
}

const title = {
  fontFamily: fonts.bold,
  fontSize: 32,
  lineHeight: 40,
  color: colors.navy,
} as const;

function StepArt({ index, u }: { index: number; u: (n: number) => number }) {
  const ground = (top: number) => (
    <Image
      source={art.ground}
      contentFit="fill"
      style={{
        position: "absolute",
        left: u(71),
        top: u(top),
        width: u(260),
        height: u(26),
      }}
    />
  );
  if (index === 0)
    return (
      <>
        {ground(442)}
        <Image
          source={art.marker}
          contentFit="contain"
          accessibilityLabel="Cáo vàng đang tô điểm cần ôn"
          style={{
            position: "absolute",
            left: u(66),
            top: u(196),
            width: u(270),
            height: u(270),
          }}
        />
      </>
    );
  if (index === 1)
    return (
      <>
        <Image
          source={art.headphones}
          contentFit="contain"
          accessibilityLabel="Cáo vàng đeo tai nghe"
          style={{
            position: "absolute",
            left: u(121),
            top: u(176),
            width: u(160),
            height: u(292),
          }}
        />
        <AudioPill u={u} />
      </>
    );
  return (
    <>
      {ground(424)}
      <Image
        source={art.stack}
        contentFit="contain"
        accessibilityLabel="Cáo vàng bên chồng đề thi"
        style={{
          position: "absolute",
          left: u(76),
          top: u(196),
          width: u(250),
          height: u(250),
        }}
      />
    </>
  );
}

/** Figma "Kính · thanh audio": a 292x52 glass pill (real Liquid Glass on iOS, frosted white elsewhere). */
function AudioPill({ u }: { u: (n: number) => number }) {
  const box = {
    position: "absolute" as const,
    left: u(55),
    top: u(444),
    width: u(292),
    height: u(52),
    borderRadius: u(26),
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    paddingLeft: u(22),
  };
  const content = (
    <>
      <Play color={colors.navy} fill={colors.navy} size={16} />
      <Text
        style={{ fontFamily: fonts.medium, fontSize: 15, color: colors.navy }}
      >
        Part 3 · 0:24 / 0:48
      </Text>
    </>
  );
  return isLiquidGlassAvailable() ? (
    <GlassView glassEffectStyle="regular" style={box}>
      {content}
    </GlassView>
  ) : (
    <View
      style={[
        box,
        {
          backgroundColor: "rgba(255,255,255,0.88)",
          borderWidth: 1,
          borderColor: "rgba(27,42,74,0.12)",
          shadowColor: colors.navy,
          shadowOpacity: 0.15,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: 4 },
          elevation: 4,
        },
      ]}
    >
      {content}
    </View>
  );
}
