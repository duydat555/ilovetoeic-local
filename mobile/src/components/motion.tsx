import React, { useCallback, useState } from "react";
import {
  Pressable,
  type GestureResponderEvent,
  type PressableProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import * as Haptics from "expo-haptics";
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  LinearTransition,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";

/** One motion contract for the whole app (mirrors web `modalMotion.ts`). */
export const motion = {
  pressScale: 0.97,
  pressIn: 90,
  enter: 260,
  exit: 180,
  stagger: 45,
  maxStagger: 8,
  ease: Easing.out(Easing.cubic),
};

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

type Props = Omit<PressableProps, "style"> & {
  style?:
    StyleProp<ViewStyle> | ((s: { pressed: boolean }) => StyleProp<ViewStyle>);
  /** Light tap haptic on press. Defaults to true. */
  haptic?: boolean;
  /** Scale target while pressed. Use 1 to disable. */
  scaleTo?: number;
};

/**
 * Drop-in Pressable with a spring scale on press and a light haptic.
 * Honors Reduce Motion (no scaling) and keeps the `({pressed})` style form.
 */
export function PressableScale({
  style,
  haptic = true,
  scaleTo = motion.pressScale,
  onPress,
  onPressIn,
  onPressOut,
  disabled,
  ...rest
}: Props) {
  const reduce = useReducedMotion();
  const scale = useSharedValue(1);
  const [pressed, setPressed] = useState(false);
  const animated = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }],
  }));
  const handleIn = useCallback(
    (e: GestureResponderEvent) => {
      setPressed(true);
      if (!reduce) scale.set(withTiming(scaleTo, { duration: motion.pressIn }));
      onPressIn?.(e);
    },
    [onPressIn, reduce, scale, scaleTo],
  );
  const handleOut = useCallback(
    (e: GestureResponderEvent) => {
      setPressed(false);
      if (!reduce) scale.set(withSpring(1, { damping: 16, stiffness: 240 }));
      onPressOut?.(e);
    },
    [onPressOut, reduce, scale],
  );
  const handlePress = useCallback(
    (e: GestureResponderEvent) => {
      if (haptic) Haptics.selectionAsync().catch(() => undefined);
      onPress?.(e);
    },
    [haptic, onPress],
  );
  const resolved = typeof style === "function" ? style({ pressed }) : style;
  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      onPress={onPress ? handlePress : undefined}
      onPressIn={handleIn}
      onPressOut={handleOut}
      style={[resolved, animated]}
    />
  );
}

/** Staggered entrance for list items; instant under Reduce Motion. */
export function useListEnter(index: number) {
  const reduce = useReducedMotion();
  if (reduce) return {};
  return {
    entering: FadeInDown.delay(
      Math.min(index, motion.maxStagger) * motion.stagger,
    )
      .duration(motion.enter)
      .easing(motion.ease),
    exiting: FadeOut.duration(motion.exit),
    layout: LinearTransition.duration(motion.enter),
  };
}

/** Wrapper that fades/slides a block in on mount. */
export function Reveal({
  index = 0,
  style,
  children,
}: React.PropsWithChildren<{ index?: number; style?: StyleProp<ViewStyle> }>) {
  const props = useListEnter(index);
  return (
    <Animated.View style={style} {...props}>
      {children}
    </Animated.View>
  );
}

/** Page/state entrance: soft fade with a small rise. Instant under Reduce Motion. */
export function ScreenEnter({
  style,
  children,
  soft,
}: React.PropsWithChildren<{ style?: StyleProp<ViewStyle>; soft?: boolean }>) {
  const reduce = useReducedMotion();
  return (
    <Animated.View
      style={style}
      entering={
        reduce
          ? undefined
          : soft
            ? FadeIn.duration(motion.enter)
            : FadeInDown.duration(motion.enter).easing(motion.ease)
      }
    >
      {children}
    </Animated.View>
  );
}
