import React, { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type TextInputProps,
} from "react-native";
import { PressableScale as Pressable } from "./motion";
import { Image } from "expo-image";
import { Eye, EyeOff, Info, TriangleAlert } from "lucide-react-native";
import { art, HeroStage } from "./hero-stage";
import { TextButton } from "./figma-ui";
import { colors, fonts, radius } from "../core/theme";

/** Figma "Auth Sheet": short navy hero, mascot on the wave, white sheet radius/sheet. */
export function AuthShell({
  children,
  gap = 16,
}: React.PropsWithChildren<{ gap?: number }>) {
  const { width } = useWindowDimensions();
  const s = Math.min(width, 520) / 402;
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.paper }}
      // Android also needs the view to shrink: edge-to-edge windows no longer resize.
      behavior={Platform.OS === "ios" ? "padding" : "height"}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        bounces={false}
        contentContainerStyle={{ flexGrow: 1, backgroundColor: colors.paper }}
      >
        <HeroStage area={274 * s} full={false}>
          {(u) => (
            <Image
              source={art.sit}
              contentFit="contain"
              accessibilityLabel="Cáo vàng ILOVETOEIC"
              style={{
                position: "absolute",
                left: u(151),
                top: u(104),
                width: u(100),
                height: u(150),
              }}
            />
          )}
        </HeroStage>
        <View
          style={{
            flex: 1,
            marginTop: -24 * s,
            backgroundColor: "white",
            borderTopLeftRadius: radius.sheet,
            borderTopRightRadius: radius.sheet,
            borderCurve: "continuous",
            shadowColor: colors.navy,
            shadowOpacity: 0.08,
            shadowRadius: 12,
            shadowOffset: { width: 0, height: -8 },
            paddingHorizontal: 24,
            paddingTop: 24,
            paddingBottom: 40,
            alignItems: "center",
          }}
        >
          <View style={{ width: "100%", maxWidth: 480, gap }}>{children}</View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

export function AuthTitle({
  title,
  subtitle,
}: {
  title: string;
  subtitle: string;
}) {
  return (
    <View style={{ gap: 8 }}>
      <Text
        accessibilityRole="header"
        style={{
          fontFamily: fonts.bold,
          fontSize: 32,
          lineHeight: 40,
          color: colors.navy,
        }}
      >
        {title}
      </Text>
      <Text
        style={{
          fontFamily: fonts.regular,
          fontSize: 17,
          lineHeight: 24,
          color: colors.textSecondary,
        }}
      >
        {subtitle}
      </Text>
    </View>
  );
}

/** Figma Text Field: label 15/medium, 50pt box, radius/md, border default; focus navy, error red. */
export function AuthField({
  label,
  error,
  secure,
  hint,
  ...input
}: TextInputProps & {
  label: string;
  error?: string;
  secure?: boolean;
  hint?: string;
}) {
  const [hidden, setHidden] = useState(!!secure);
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: 8 }}>
      <Text
        style={{
          fontFamily: fonts.medium,
          fontSize: 15,
          lineHeight: 20,
          color: colors.navy,
        }}
      >
        {label}
      </Text>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          height: 50,
          paddingHorizontal: 16,
          gap: 12,
          borderRadius: radius.md,
          borderCurve: "continuous",
          backgroundColor: "white",
          borderWidth: focus || error ? 1.5 : 1,
          borderColor: error ? colors.red : focus ? colors.navy : colors.border,
        }}
      >
        <TextInput
          accessibilityLabel={label}
          placeholderTextColor={colors.textSecondary}
          {...input}
          secureTextEntry={secure && hidden}
          onFocus={(e) => {
            setFocus(true);
            input.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocus(false);
            input.onBlur?.(e);
          }}
          style={{
            flex: 1,
            fontFamily: fonts.regular,
            fontSize: 17,
            color: colors.navy,
            paddingVertical: 0,
          }}
        />
        {secure && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={hidden ? "Hiện mật khẩu" : "Ẩn mật khẩu"}
            hitSlop={12}
            onPress={() => setHidden((v) => !v)}
          >
            {hidden ? (
              <EyeOff color={colors.textSecondary} size={20} />
            ) : (
              <Eye color={colors.textSecondary} size={20} />
            )}
          </Pressable>
        )}
      </View>
      {!!error && (
        <Text
          accessibilityRole="alert"
          style={{
            fontFamily: fonts.regular,
            fontSize: 13,
            lineHeight: 18,
            color: colors.red,
          }}
        >
          {error}
        </Text>
      )}
      {!error && !!hint && (
        <Text
          style={{
            fontFamily: fonts.regular,
            fontSize: 13,
            lineHeight: 18,
            color: colors.textSecondary,
          }}
        >
          {hint}
        </Text>
      )}
    </View>
  );
}

/** Figma Notice (Tone=Error / Info). */
export function Notice({
  tone,
  children,
}: React.PropsWithChildren<{ tone: "error" | "info" }>) {
  const error = tone === "error";
  const Icon = error ? TriangleAlert : Info;
  return (
    <View
      accessibilityRole={error ? "alert" : undefined}
      style={{
        flexDirection: "row",
        gap: 10,
        alignItems: "center",
        padding: 14,
        borderRadius: radius.md,
        borderCurve: "continuous",
        backgroundColor: error ? colors.softRed : colors.blue,
      }}
    >
      <Icon size={20} color={error ? colors.red : colors.navy} />
      <Text
        style={{
          flex: 1,
          fontFamily: fonts.regular,
          fontSize: 15,
          lineHeight: 20,
          color: error ? colors.red : colors.navy,
        }}
      >
        {children}
      </Text>
    </View>
  );
}

/** "hoặc" divider + Google / Apple buttons (Figma Social Button). */
export function SocialRow({
  onPress,
}: {
  onPress: (provider: "Google" | "Apple") => void;
}) {
  return (
    <>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
        <Text
          style={{
            fontFamily: fonts.regular,
            fontSize: 13,
            color: colors.textSecondary,
          }}
        >
          hoặc
        </Text>
        <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
      </View>
      <View style={{ flexDirection: "row", gap: 12 }}>
        {(
          [
            ["Google", require("../../assets/figma/icon-google.svg")],
            ["Apple", require("../../assets/figma/icon-apple.svg")],
          ] as const
        ).map(([name, icon]) => (
          <Pressable
            key={name}
            accessibilityRole="button"
            accessibilityLabel={`Tiếp tục với ${name}`}
            onPress={() => onPress(name)}
            style={({ pressed }) => ({
              flex: 1,
              height: 54,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 10,
              borderRadius: radius.lg,
              borderCurve: "continuous",
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: "white",
              opacity: pressed ? 0.85 : 1,
            })}
          >
            <Image source={icon} style={{ width: 22, height: 22 }} />
            <Text
              style={{
                fontFamily: fonts.medium,
                fontSize: 17,
                color: colors.navy,
              }}
            >
              {name}
            </Text>
          </Pressable>
        ))}
      </View>
    </>
  );
}

export function AuthSwitch({
  title,
  onPress,
}: {
  title: string;
  onPress: () => void;
}) {
  return <TextButton title={title} onPress={onPress} />;
}
