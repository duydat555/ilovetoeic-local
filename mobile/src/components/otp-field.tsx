import React, { useRef, useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { colors, fonts } from "../core/theme";

/**
 * Figma OTP Field: label, six 52pt boxes (radius 12, card fill), hint line.
 * One hidden TextInput owns the value so paste, SMS/e-mail autofill and
 * the system keyboard all work the same on iOS and Android.
 */
export function OtpField({
  value,
  onChange,
  error,
  hint = "Tự động điền mã từ email",
  length = 6,
}: {
  value: string;
  onChange: (code: string) => void;
  error?: boolean;
  hint?: string;
  length?: number;
}) {
  const input = useRef<React.ComponentRef<typeof TextInput>>(null);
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
        Mã xác thực
      </Text>
      <Pressable
        accessibilityRole="none"
        onPress={() => input.current?.focus()}
        style={{ flexDirection: "row", gap: 8 }}
      >
        {Array.from({ length }, (_, i) => {
          const digit = value[i];
          const current = focus && i === Math.min(value.length, length - 1);
          return (
            <View
              key={i}
              style={{
                flex: 1,
                maxWidth: 52,
                height: 56,
                borderRadius: 12,
                borderCurve: "continuous",
                backgroundColor: "#F4F6FA",
                alignItems: "center",
                justifyContent: "center",
                borderWidth: error || current ? 1.5 : 0,
                borderColor: error ? colors.red : colors.navy,
              }}
            >
              <Text
                style={{
                  fontFamily: fonts.bold,
                  fontSize: 22,
                  lineHeight: 28,
                  color: error ? colors.red : colors.navy,
                }}
              >
                {digit ?? "–"}
              </Text>
            </View>
          );
        })}
        <TextInput
          ref={input}
          accessibilityLabel="Mã xác thực 6 số"
          value={value}
          onChangeText={(t) => onChange(t.replace(/\D/g, "").slice(0, length))}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="sms-otp"
          maxLength={length}
          onFocus={() => setFocus(true)}
          onBlur={() => setFocus(false)}
          caretHidden
          style={{
            position: "absolute",
            opacity: 0,
            width: "100%",
            height: "100%",
          }}
        />
      </Pressable>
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
    </View>
  );
}
