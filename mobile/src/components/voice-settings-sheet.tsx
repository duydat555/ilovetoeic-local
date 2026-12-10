import React from "react";
import { Modal, ScrollView, Text, View } from "react-native";
import { PressableScale as Pressable } from "./motion";
import { Button, Copy } from "./ui";
import { colors, fonts } from "../core/theme";
import {
  CORRECTION_OPTIONS,
  EN_VOICES,
  MODE_OPTIONS,
  PERSONA_OPTIONS,
  SPEED_STEPS,
  VI_VOICES,
  pronunciationOn,
  type VoiceSettings,
} from "../features/voice-settings";

function Section({
  title,
  children,
}: React.PropsWithChildren<{ title: string }>) {
  return (
    <View style={{ gap: 10 }}>
      <Text
        accessibilityRole="header"
        style={{ fontFamily: fonts.bold, fontSize: 14, color: colors.navy }}
      >
        {title}
      </Text>
      {children}
    </View>
  );
}

function Option({
  label,
  hint,
  selected,
  disabled,
  onPress,
}: {
  label: string;
  hint?: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: 48,
        borderRadius: 14,
        borderWidth: 1.5,
        borderColor: selected ? colors.navy : colors.line,
        backgroundColor: selected ? colors.softYellow : colors.canvas,
        padding: 12,
        gap: 2,
        opacity: disabled ? 0.55 : 1,
      }}
    >
      <Text
        style={{ fontFamily: fonts.medium, fontSize: 15, color: colors.navy }}
      >
        {label}
      </Text>
      {!!hint && (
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
    </Pressable>
  );
}

function Pill({
  label,
  selected,
  disabled,
  onPress,
}: {
  label: string;
  selected: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: 44,
        minWidth: 56,
        paddingHorizontal: 14,
        borderRadius: 22,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: selected ? colors.navy : colors.canvas,
        opacity: disabled ? 0.55 : 1,
      }}
    >
      <Text
        style={{
          fontFamily: fonts.medium,
          fontSize: 14,
          color: selected ? "white" : colors.navy,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

function Toggle({
  label,
  hint,
  value,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string;
  value: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled: !!disabled }}
      disabled={disabled}
      onPress={() => onChange(!value)}
      style={{
        minHeight: 56,
        borderRadius: 14,
        backgroundColor: colors.canvas,
        padding: 12,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        opacity: disabled ? 0.55 : 1,
      }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Text
          style={{ fontFamily: fonts.medium, fontSize: 15, color: colors.navy }}
        >
          {label}
        </Text>
        {!!hint && (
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
      <View
        style={{
          width: 48,
          height: 28,
          borderRadius: 14,
          backgroundColor: value ? colors.green : colors.line,
          justifyContent: "center",
          paddingHorizontal: 4,
          alignItems: value ? "flex-end" : "flex-start",
        }}
      >
        <View
          style={{
            width: 20,
            height: 20,
            borderRadius: 10,
            backgroundColor: "white",
          }}
        />
      </View>
    </Pressable>
  );
}

/**
 * Voice settings sheet. While a talk is live only the captions switch can change,
 * like the web (mode, style, voices, speed and feedback apply from the next talk).
 */
export function VoiceSettingsSheet({
  visible,
  settings,
  live,
  onChange,
  onClose,
}: {
  visible: boolean;
  settings: VoiceSettings;
  live: boolean;
  onChange: (next: VoiceSettings) => void;
  onClose: () => void;
}) {
  const set = (patch: Partial<VoiceSettings>) =>
    onChange({ ...settings, ...patch });
  const setVoice = (lang: "en" | "vi", value: string) =>
    set({ voices: { ...settings.voices, [lang]: value || undefined } });
  const pron = pronunciationOn(settings);
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <View style={{ flex: 1, justifyContent: "flex-end" }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Đóng cài đặt"
          onPress={onClose}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(17,35,74,0.45)",
          }}
        >
          <View />
        </Pressable>
        <View
          style={{
            maxHeight: "88%",
            backgroundColor: "white",
            borderTopLeftRadius: 28,
            borderTopRightRadius: 28,
            paddingTop: 20,
          }}
        >
          <Text
            accessibilityRole="header"
            style={{
              fontFamily: fonts.bold,
              fontSize: 20,
              color: colors.navy,
              paddingHorizontal: 20,
              paddingBottom: 8,
            }}
          >
            Cài đặt trò chuyện
          </Text>
          <ScrollView
            style={{ flexGrow: 0 }}
            contentContainerStyle={{ padding: 20, paddingTop: 8, gap: 22 }}
          >
            {live && (
              <View
                style={{
                  borderRadius: 14,
                  backgroundColor: colors.canvas,
                  padding: 12,
                }}
              >
                <Copy muted>
                  Các thay đổi về chế độ và giọng nói sẽ áp dụng từ cuộc trò
                  chuyện sau.
                </Copy>
              </View>
            )}
            <Section title="Bạn muốn làm gì?">
              <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
                {MODE_OPTIONS.map((o) => (
                  <Option
                    key={o.value}
                    label={o.label}
                    hint={o.hint}
                    selected={settings.mode === o.value}
                    disabled={live}
                    onPress={() => set({ mode: o.value })}
                  />
                ))}
              </View>
            </Section>
            <Section title="Phong cách của trợ lý">
              <View
                accessibilityRole="radiogroup"
                style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}
              >
                {PERSONA_OPTIONS.map((o) => (
                  <Pill
                    key={o.value}
                    label={o.label}
                    selected={settings.persona === o.value}
                    disabled={live}
                    onPress={() => set({ persona: o.value })}
                  />
                ))}
              </View>
              {settings.persona === "hot_tempered" && (
                <Copy muted small>
                  Khi bạn đọc sai, trợ lý sẽ mắng ngắn một câu cho vui rồi dạy
                  lại cách phát âm. Chỉ chê cách đọc, không chê con người bạn.
                </Copy>
              )}
            </Section>
            <Section title="Khi bạn nói sai">
              <View
                accessibilityRole="radiogroup"
                style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}
              >
                {CORRECTION_OPTIONS.map((o) => (
                  <Pill
                    key={o.value}
                    label={o.label}
                    selected={settings.correction === o.value}
                    disabled={live}
                    onPress={() => set({ correction: o.value })}
                  />
                ))}
              </View>
            </Section>
            <Section title="Giọng tiếng Anh">
              <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
                {EN_VOICES.map((o) => (
                  <Option
                    key={o.value || "default"}
                    label={o.label}
                    selected={(settings.voices.en ?? "") === o.value}
                    disabled={live}
                    onPress={() => setVoice("en", o.value)}
                  />
                ))}
              </View>
            </Section>
            <Section title="Giọng tiếng Việt">
              <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
                {VI_VOICES.map((o) => (
                  <Option
                    key={o.value || "default"}
                    label={o.label}
                    selected={(settings.voices.vi ?? "") === o.value}
                    disabled={live}
                    onPress={() => setVoice("vi", o.value)}
                  />
                ))}
              </View>
            </Section>
            <Section title={`Tốc độ nói (${settings.speed.toFixed(1)}×)`}>
              <View
                accessibilityRole="radiogroup"
                style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}
              >
                {SPEED_STEPS.map((v) => (
                  <Pill
                    key={v}
                    label={`${v.toFixed(1)}×`}
                    selected={Math.abs(settings.speed - v) < 0.05}
                    disabled={live}
                    onPress={() => set({ speed: v })}
                  />
                ))}
              </View>
            </Section>
            <Section title="Luyện phát âm">
              <Toggle
                label="Nhắc sửa khi mình đọc chưa rõ"
                hint="Trợ lý chỉ ra từ nghe chưa rõ và hướng dẫn đọc lại."
                value={pron}
                disabled={live}
                onChange={(v) => set({ pronunciation_feedback: v })}
              />
            </Section>
            <Section title="Hiển thị">
              <Toggle
                label="Hiện phụ đề khi trợ lý nói"
                value={settings.captions}
                onChange={(v) => set({ captions: v })}
              />
            </Section>
          </ScrollView>
          <View style={{ padding: 20, paddingTop: 4 }}>
            <Button title="Xong" onPress={onClose} />
          </View>
        </View>
      </View>
    </Modal>
  );
}
