import React, { useState } from "react";
import {
  Modal,
  Platform,
  ScrollView,
  Text,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import {
  Check,
  ChevronDown,
  Ellipsis,
  Plus,
  Search,
  X,
} from "lucide-react-native";
import type { LucideIcon } from "lucide-react-native";
import { PressableScale as Pressable } from "./motion";
import { colors, fonts } from "../core/theme";

/**
 * Compact action controls. Use these instead of stacks of full-width buttons:
 *  - ActionButton: one 44pt button (icon + short label), never full width by itself
 *  - ActionMenu:   a "+" / "⋯" / labelled button that opens a list of actions
 *  - SelectField:  a dropdown for choosing one value (filters, sort, scope)
 *  - SearchBox:    one-line search with an icon (no separate label row)
 */

type Variant = "primary" | "secondary" | "ghost" | "danger";
const palette: Record<Variant, { bg: string; fg: string; border: string }> = {
  primary: { bg: colors.navy, fg: "white", border: colors.navy },
  secondary: { bg: colors.canvas, fg: colors.navy, border: colors.border },
  ghost: { bg: "transparent", fg: colors.navy, border: "transparent" },
  danger: { bg: colors.softRed, fg: colors.red, border: colors.softRed },
};

export function ActionButton({
  title,
  icon: Icon,
  onPress,
  variant = "secondary",
  disabled = false,
  iconOnly = false,
  accessibilityLabel,
  style,
}: {
  title?: string;
  icon?: LucideIcon;
  onPress: () => void;
  variant?: Variant;
  disabled?: boolean;
  /** Round 44×44 button showing only the icon (title becomes the accessible name). */
  iconOnly?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const c = palette[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        {
          minHeight: 44,
          minWidth: 44,
          paddingHorizontal: iconOnly ? 0 : 14,
          borderRadius: iconOnly ? 22 : 14,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 6,
          backgroundColor: c.bg,
          borderWidth: 1,
          borderColor: c.border,
          opacity: disabled ? 0.45 : 1,
        },
        style,
      ]}
    >
      {Icon && <Icon color={c.fg} size={iconOnly ? 20 : 18} />}
      {!iconOnly && !!title && (
        <Text
          numberOfLines={1}
          style={{ fontFamily: fonts.medium, fontSize: 14, color: c.fg }}
        >
          {title}
        </Text>
      )}
    </Pressable>
  );
}

/** Wrapping row for ActionButtons / menus: keeps related actions on one line. */
export function ActionRow({
  children,
  justify = "flex-start",
}: React.PropsWithChildren<{
  justify?: "flex-start" | "flex-end" | "space-between";
}>) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        flexWrap: "wrap",
        gap: 8,
        justifyContent: justify,
      }}
    >
      {children}
    </View>
  );
}

export interface MenuItem {
  label: string;
  icon?: LucideIcon;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
}

/** Bottom list of choices shared by ActionMenu and SelectField. */
function ChoiceSheet({
  visible,
  title,
  onClose,
  children,
}: React.PropsWithChildren<{
  visible: boolean;
  title?: string;
  onClose: () => void;
}>) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={{ flex: 1, justifyContent: "flex-end" }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Đóng"
          onPress={onClose}
          scaleTo={1}
          haptic={false}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: "rgba(11,18,32,0.45)",
          }}
        />
        <View
          accessibilityViewIsModal
          style={{
            backgroundColor: "white",
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            paddingTop: 8,
            paddingHorizontal: 12,
            paddingBottom: Platform.OS === "ios" ? 28 : 16,
            maxHeight: "70%",
          }}
        >
          <View
            style={{
              alignSelf: "center",
              width: 36,
              height: 4,
              borderRadius: 2,
              backgroundColor: colors.border,
              marginBottom: 8,
            }}
          />
          {!!title && (
            <Text
              accessibilityRole="header"
              style={{
                fontFamily: fonts.bold,
                fontSize: 16,
                color: colors.navy,
                paddingHorizontal: 8,
                paddingBottom: 6,
              }}
            >
              {title}
            </Text>
          )}
          <ScrollView bounces={false}>{children}</ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function ChoiceRow({
  label,
  icon: Icon,
  selected,
  destructive,
  disabled,
  onPress,
}: {
  label: string;
  icon?: LucideIcon;
  selected?: boolean;
  destructive?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const color = destructive ? colors.red : colors.navy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled, selected: !!selected }}
      disabled={disabled}
      onPress={onPress}
      scaleTo={0.99}
      style={{
        minHeight: 52,
        paddingHorizontal: 8,
        flexDirection: "row",
        alignItems: "center",
        gap: 14,
        borderRadius: 14,
        backgroundColor: selected ? colors.blue : "transparent",
        opacity: disabled ? 0.4 : 1,
      }}
    >
      {Icon && <Icon color={color} size={20} />}
      <Text
        style={{
          flex: 1,
          fontFamily: selected ? fonts.bold : fonts.medium,
          fontSize: 16,
          color,
        }}
      >
        {label}
      </Text>
      {selected && <Check color={colors.navy} size={20} />}
    </Pressable>
  );
}

/**
 * One button that opens a list of actions. `label` shows text next to the
 * icon; without it the trigger is a round icon button ("+" or "⋯").
 */
export function ActionMenu({
  accessibilityLabel,
  label,
  icon,
  kind = "more",
  title,
  items,
  variant = "secondary",
  disabled = false,
}: {
  accessibilityLabel: string;
  label?: string;
  icon?: LucideIcon;
  kind?: "more" | "add";
  title?: string;
  items: MenuItem[];
  variant?: Variant;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const shown = items.filter(Boolean);
  return (
    <>
      <ActionButton
        title={label}
        accessibilityLabel={accessibilityLabel}
        icon={icon ?? (kind === "add" ? Plus : Ellipsis)}
        iconOnly={!label}
        variant={variant}
        disabled={disabled || !shown.length}
        onPress={() => setOpen(true)}
      />
      <ChoiceSheet
        visible={open}
        title={title ?? accessibilityLabel}
        onClose={() => setOpen(false)}
      >
        {shown.map((item) => (
          <ChoiceRow
            key={item.label}
            label={item.label}
            icon={item.icon}
            destructive={item.destructive}
            disabled={item.disabled}
            onPress={() => {
              setOpen(false);
              // Let the sheet close before the action navigates or alerts.
              setTimeout(item.onPress, 0);
            }}
          />
        ))}
      </ChoiceSheet>
    </>
  );
}

/** Dropdown: compact trigger showing the current value, list of options in a sheet. */
export function SelectField<T extends string | number>({
  label,
  value,
  options,
  onChange,
  style,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find((o) => o.value === value);
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${current?.label ?? ""}`}
        accessibilityHint="Mở danh sách lựa chọn"
        onPress={() => setOpen(true)}
        style={[
          {
            minHeight: 44,
            paddingLeft: 14,
            paddingRight: 10,
            borderRadius: 14,
            flexDirection: "row",
            alignItems: "center",
            // Value on the left, arrow on the right, however wide the field is made.
            justifyContent: "space-between",
            gap: 6,
            backgroundColor: colors.canvas,
            borderWidth: 1,
            borderColor: colors.border,
          },
          style,
        ]}
      >
        <Text
          numberOfLines={1}
          style={{
            flexShrink: 1,
            fontFamily: fonts.medium,
            fontSize: 14,
            color: colors.navy,
          }}
        >
          {current?.label ?? label}
        </Text>
        <ChevronDown color={colors.navy} size={18} />
      </Pressable>
      <ChoiceSheet visible={open} title={label} onClose={() => setOpen(false)}>
        {options.map((o) => (
          <ChoiceRow
            key={String(o.value)}
            label={o.label}
            selected={o.value === value}
            onPress={() => {
              setOpen(false);
              if (o.value !== value) onChange(o.value);
            }}
          />
        ))}
      </ChoiceSheet>
    </>
  );
}

/** One-line search field with a leading icon and a clear button. */
export function SearchBox({
  value,
  onChangeText,
  placeholder,
  accessibilityLabel,
  style,
}: {
  value: string;
  onChangeText: (v: string) => void;
  placeholder: string;
  accessibilityLabel: string;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        {
          minHeight: 44,
          borderRadius: 14,
          flexDirection: "row",
          alignItems: "center",
          paddingLeft: 12,
          gap: 8,
          backgroundColor: colors.canvas,
          borderWidth: 1,
          borderColor: colors.border,
        },
        style,
      ]}
    >
      <Search color={colors.muted} size={18} />
      <TextInput
        accessibilityLabel={accessibilityLabel}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        style={{
          flex: 1,
          paddingVertical: 10,
          fontFamily: fonts.regular,
          fontSize: 14,
          color: colors.navy,
        }}
      />
      {!!value && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Xóa nội dung tìm kiếm"
          onPress={() => onChangeText("")}
          style={{
            width: 44,
            height: 44,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <X color={colors.muted} size={16} />
        </Pressable>
      )}
    </View>
  );
}
