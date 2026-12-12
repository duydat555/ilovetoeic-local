import React from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  View,
  TextInput,
  type TextInputProps,
  type StyleProp,
  type ViewStyle,
  Text,
} from "react-native";
import { PressableScale as Pressable } from "./motion";
import { featureForPath, useFeatureFlags } from "../core/features";
import { Stack, router, usePathname } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { useSession } from "../core/session";
import { colors, fonts } from "../core/theme";
import {
  Button,
  Card,
  Copy,
  Title,
  BoneyardSkeleton,
  ErrorState,
  ui,
} from "./ui";

export function Detail({
  title,
  children,
  auth = false,
}: React.PropsWithChildren<{ title: string; auth?: boolean }>) {
  const { user, ready } = useSession();
  const path = usePathname();
  const feature = featureForPath(path);
  const flags = useFeatureFlags();
  return (
    <>
      <Stack.Screen options={{ title }} />
      {/* iOS uses the scroll view's keyboard insets (and keeps the scroll view
          as the screen's first view for the native header); Android shrinks. */}
      <AndroidKeyboardAvoiding>
        <ScrollView
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          contentContainerStyle={{
            padding: 20,
            paddingBottom: 64,
            alignItems: "center",
          }}
        >
          <View style={{ width: "100%", maxWidth: 800, gap: 20 }}>
            {!ready || (!!feature && flags.loading) ? (
              <BoneyardSkeleton />
            ) : auth && !user ? (
              <Card style={{ gap: 16 }}>
                <Title small>Học tiếp cùng tài khoản của bạn</Title>
                <Copy muted>
                  Đăng nhập để đồng bộ tiến độ và mở không gian học tập.
                </Copy>
                <Button
                  title="Đăng nhập"
                  onPress={() => router.push("/login")}
                />
              </Card>
            ) : feature && flags.error ? (
              <ErrorState
                error={flags.error}
                onRetry={() => void flags.refetch()}
              />
            ) : feature && !flags.allowed(feature) ? (
              <Card style={{ gap: 16 }}>
                <Copy muted>
                  {user
                    ? "Nội dung này chưa được mở cho tài khoản của bạn."
                    : "Đăng nhập để mở không gian học tập này."}
                </Copy>
                {!user && (
                  <Button
                    title="Đăng nhập"
                    onPress={() => router.push("/login")}
                  />
                )}
              </Card>
            ) : (
              children
            )}
          </View>
        </ScrollView>
      </AndroidKeyboardAvoiding>
    </>
  );
}
function AndroidKeyboardAvoiding({ children }: React.PropsWithChildren) {
  return Platform.OS === "android" ? (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="height">
      {children}
    </KeyboardAvoidingView>
  ) : (
    <>{children}</>
  );
}
export function LoadState({
  query,
  empty = false,
  children,
  emptyText = "Chưa có nội dung.",
}: React.PropsWithChildren<{
  query: { isPending: boolean; error: unknown; refetch: () => unknown };
  empty?: boolean;
  emptyText?: string;
}>) {
  return query.isPending ? (
    <BoneyardSkeleton />
  ) : query.error ? (
    <ErrorState error={query.error} onRetry={() => void query.refetch()} />
  ) : empty ? (
    <Card>
      <Copy muted>{emptyText}</Copy>
    </Card>
  ) : (
    <>{children}</>
  );
}
export function Field({
  label,
  compact = false,
  lines,
  containerStyle,
  ...props
}: TextInputProps & {
  label: string;
  /** Tighter input (46pt tall, 14pt text) for dense forms. */
  compact?: boolean;
  /** Visible lines of a multiline input; defaults to the roomy 120pt box. */
  lines?: number;
  containerStyle?: StyleProp<ViewStyle>;
}) {
  const dense = compact
    ? {
        minHeight: 46,
        paddingVertical: 11,
        paddingHorizontal: 14,
        borderRadius: 14,
        fontSize: 14,
      }
    : null;
  const multiline = props.multiline
    ? {
        minHeight: lines ? lines * 20 + 26 : 120,
        textAlignVertical: "top" as const,
      }
    : null;
  return (
    <View style={containerStyle}>
      <Text style={[ui.label, compact && { marginBottom: 6, fontSize: 13 }]}>
        {label}
      </Text>
      <TextInput
        accessibilityLabel={label}
        {...props}
        style={[ui.input, dense, multiline, props.style]}
      />
    </View>
  );
}
export function Chips<T extends string | number>({
  items,
  value,
  onChange,
}: {
  items: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {items.map((item) => (
        <Pressable
          key={item.value}
          accessibilityRole="button"
          accessibilityState={{ selected: item.value === value }}
          onPress={() => onChange(item.value)}
          style={({ pressed }) => [
            ui.chip,
            {
              backgroundColor:
                item.value === value ? colors.navy : colors.canvas,
              borderColor: item.value === value ? colors.navy : colors.border,
              opacity: pressed ? 0.7 : 1,
            },
          ]}
        >
          <Text
            style={[ui.chipText, item.value === value && { color: "white" }]}
          >
            {item.label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
/** In-page "back one level" link: left aligned, 44pt tall, no filled button. */
export function BackLink({
  label,
  onPress,
}: {
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Quay lại ${label}`}
      hitSlop={{ top: 4, bottom: 4, left: 8, right: 8 }}
      onPress={onPress}
      style={{
        alignSelf: "flex-start",
        flexDirection: "row",
        alignItems: "center",
        minHeight: 44,
        marginLeft: -6,
        paddingRight: 12,
      }}
    >
      <ChevronLeft color={colors.navy} size={20} />
      <Text
        style={{ fontFamily: fonts.medium, fontSize: 15, color: colors.navy }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
export function Row({
  title,
  subtitle,
  right,
  onPress,
}: {
  title: string;
  subtitle?: string;
  right?: string;
  onPress?: () => void;
}) {
  return (
    <Pressable
      accessibilityRole={onPress ? "button" : undefined}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => ({
        paddingVertical: 16,
        borderBottomWidth: 1,
        borderColor: colors.line,
        flexDirection: "row",
        gap: 12,
        alignItems: "center",
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <View style={{ flex: 1, gap: 4 }}>
        <Text
          style={{
            fontFamily: fonts.medium,
            fontSize: 16,
            lineHeight: 25,
            color: colors.navy,
          }}
        >
          {title}
        </Text>
        {subtitle && (
          <Copy muted small>
            {subtitle}
          </Copy>
        )}
      </View>
      {right && <Copy>{right}</Copy>}
    </Pressable>
  );
}
export const json = (method: string, body?: unknown): RequestInit => ({
  method,
  body: body === undefined ? undefined : JSON.stringify(body),
});
