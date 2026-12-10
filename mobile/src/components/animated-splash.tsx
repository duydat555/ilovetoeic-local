import React, { useEffect, useState } from "react";
import { Text, View, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import Animated, {
  Easing,
  FadeOut,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { art, DESIGN_W, HeroStage } from "./hero-stage";
import { colors, fonts } from "../core/theme";

const INTRO_MS = 1900;

/**
 * Launch screen from Figma V-01: navy hero, study objects, the Shiba mascot on
 * its ground shadow and the ILOVETOEIC wordmark with a highlighter stroke.
 * The hero content animates in; Reduce Motion shows the final frame only.
 */
export function AnimatedSplash({
  ready,
  onDone,
}: {
  ready: boolean;
  onDone: () => void;
}) {
  const reduce = useReducedMotion();
  const { width, height } = useWindowDimensions();
  const s = Math.min(Math.min(width, 520) / DESIGN_W, height / 874);

  const objects = useSharedValue(reduce ? 1 : 0);
  const ground = useSharedValue(reduce ? 1 : 0);
  const mascot = useSharedValue(reduce ? 1 : 0);
  const title = useSharedValue(reduce ? 1 : 0);
  const marker = useSharedValue(reduce ? 1 : 0);
  const float = useSharedValue(0);

  useEffect(() => {
    if (reduce) return;
    objects.value = withTiming(1, { duration: 500 });
    ground.value = withDelay(150, withTiming(1, { duration: 450 }));
    mascot.value = withDelay(
      250,
      withSpring(1, { damping: 12, stiffness: 110 }),
    );
    title.value = withDelay(750, withTiming(1, { duration: 400 }));
    marker.value = withDelay(
      1050,
      withTiming(1, { duration: 500, easing: Easing.out(Easing.cubic) }),
    );
    float.value = withDelay(
      1500,
      withRepeat(
        withSequence(
          withTiming(1, { duration: 900, easing: Easing.inOut(Easing.sin) }),
          withTiming(0, { duration: 900, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
      ),
    );
    // shared values are stable refs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduce]);

  const [played, setPlayed] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setPlayed(true), reduce ? 500 : INTRO_MS);
    return () => clearTimeout(t);
  }, [reduce]);
  useEffect(() => {
    if (played && ready) onDone();
  }, [played, ready, onDone]);

  const objectsStyle = useAnimatedStyle(() => ({
    opacity: objects.value,
    transform: [{ scale: 0.94 + objects.value * 0.06 }],
  }));
  const groundStyle = useAnimatedStyle(() => ({
    opacity: ground.value,
    transform: [{ scaleX: 0.3 + ground.value * 0.7 }],
  }));
  const mascotStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, mascot.value * 2),
    transform: [
      { translateY: (1 - mascot.value) * 70 * s - float.value * 4 * s },
    ],
  }));
  const titleStyle = useAnimatedStyle(() => ({
    opacity: title.value,
    transform: [{ translateY: (1 - title.value) * 12 }],
  }));
  const markerStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: marker.value }],
  }));

  const heroH = 512 * s;
  return (
    <Animated.View
      exiting={FadeOut.duration(320)}
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        backgroundColor: colors.paper,
        zIndex: 100,
      }}
      accessibilityLabel="Đang mở ILOVETOEIC"
      accessibilityRole="progressbar"
    >
      <HeroStage area={heroH} full>
        {(u) => (
          <>
            <Animated.View
              style={[
                {
                  position: "absolute",
                  top: u(48),
                  width: u(DESIGN_W),
                  height: u(DESIGN_W),
                },
                objectsStyle,
              ]}
            >
              <Image
                source={art.objects[0]}
                contentFit="cover"
                style={{ flex: 1 }}
              />
            </Animated.View>
            <Animated.View
              style={[
                {
                  position: "absolute",
                  left: u(71),
                  top: u(532),
                  width: u(260),
                  height: u(26),
                },
                groundStyle,
              ]}
            >
              <Image
                source={art.ground}
                contentFit="fill"
                style={{ flex: 1 }}
              />
            </Animated.View>
            <Animated.View
              style={[
                {
                  position: "absolute",
                  left: u(106),
                  top: u(230),
                  width: u(190),
                  height: u(350),
                },
                mascotStyle,
              ]}
            >
              <Image
                source={art.sit}
                contentFit="contain"
                style={{ flex: 1 }}
              />
            </Animated.View>
          </>
        )}
      </HeroStage>
      <Animated.View
        style={[
          { position: "absolute", left: 0, right: 0, top: 612 * s },
          { alignItems: "center" },
          titleStyle,
        ]}
      >
        <View style={{ flexDirection: "row" }}>
          <Text style={wordmark(s)}>ILOVE</Text>
          <View>
            <Animated.View
              style={[
                {
                  position: "absolute",
                  left: 0,
                  right: 0,
                  bottom: 6 * s,
                  height: 15 * s,
                  borderRadius: 4,
                  backgroundColor: colors.yellow,
                  transformOrigin: "left",
                },
                markerStyle,
              ]}
            />
            <Text style={wordmark(s)}>TOEIC</Text>
          </View>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

const wordmark = (s: number) => ({
  fontFamily: fonts.bold,
  fontSize: 32 * Math.min(s, 1.3),
  lineHeight: 40 * Math.min(s, 1.3),
  color: colors.navy,
});
