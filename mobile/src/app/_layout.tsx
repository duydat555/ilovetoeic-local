import React, { useCallback, useEffect, useState } from "react";
import { Stack, router, type ErrorBoundaryProps } from "expo-router";
import * as Linking from "expo-linking";
import { useFonts } from "expo-font";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { setAudioModeAsync } from "expo-audio";
import { ActivityIndicator, View, Text } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PressableScale as Pressable } from "../components/motion";
import { AccountRouteGuard } from "../core/account-route-guard";
import { SessionProvider, useSession } from "../core/session";
import { colors, fonts } from "../core/theme";
import { hasSeenWelcome } from "../core/onboarding";
import { AnimatedSplash } from "../components/animated-splash";
import { setupAppFocus } from "../core/app-focus";
import { StudyHeartbeat } from "../core/study-heartbeat";
import { StudentGates } from "../core/student-gates";
import { AssistantBubble } from "../components/assistant-bubble";
import { errorMessage } from "../core/api";

const client = new QueryClient({
  defaultOptions: { queries: { staleTime: 60000, retry: 1 } },
});
export default function RootLayout() {
  useEffect(() => {
    // Listening must play with the iOS silent switch on; recording is enabled
    // only by the screens that record, and audio never plays in the background.
    setAudioModeAsync({
      playsInSilentMode: true,
      interruptionMode: "duckOthers",
      allowsRecording: false,
      shouldPlayInBackground: false,
    }).catch(() => undefined);
    // Refetch on return to the app and pause polling in the background.
    return setupAppFocus();
  }, []);
  const [loaded, error] = useFonts({
    BeVietnamPro: require("../../assets/fonts/BeVietnamPro-Regular.ttf"),
    BeVietnamProSemiBold: require("../../assets/fonts/BeVietnamPro-SemiBold.ttf"),
    BeVietnamProBold: require("../../assets/fonts/BeVietnamPro-Bold.ttf"),
  });
  if (!loaded && !error)
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.navy,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <ActivityIndicator color={colors.yellow} />
      </View>
    );
  return (
    <QueryClientProvider client={client}>
      <SessionProvider>
        <AccountRouteGuard />
        <StudyHeartbeat />
        <StudentGates />
        <LaunchGate />
        <Stack
          screenOptions={{
            statusBarStyle: "dark",
            headerBackTitle: "Quay lại",
            headerTintColor: colors.navy,
            headerTitleStyle: { fontFamily: fonts.medium },
            headerShadowVisible: false,
            contentStyle: { backgroundColor: "white" },
          }}
        >
          <Stack.Screen
            name="(tabs)"
            options={{ headerShown: false, statusBarStyle: "light" }}
          />
          <Stack.Screen
            name="welcome"
            options={{
              headerShown: false,
              statusBarStyle: "light",
              gestureEnabled: false,
            }}
          />
          <Stack.Screen
            name="login"
            options={{ headerShown: false, statusBarStyle: "light" }}
          />
          {(
            [
              ["level-system", [0.75, 1]],
              ["practice-rules", [0.7, 1]],
              ["part-status", [0.7, 1]],
              ["test-setup", [0.9, 1]],
              ["xp-history", [0.6, 1]],
              ["xp-rules", [0.6]],
              ["study-today", [0.42]],
              ["daily-goal", [0.7]],
              ["set-goal", [0.85, 1]],
              ["assistant", [0.85, 1]],
            ] as const
          ).map(([name, detents]) => (
            <Stack.Screen
              key={name}
              name={name}
              options={{
                presentation: "formSheet",
                headerShown: false,
                sheetGrabberVisible: true,
                sheetAllowedDetents: [...detents],
                sheetCornerRadius: 32,
                contentStyle: { backgroundColor: "white" },
              }}
            />
          ))}
          {[
            "activity",
            "prediction",
            "skills",
            "community",
            "notifications",
            "practice-levels",
          ].map((name) => (
            <Stack.Screen
              key={name}
              name={name}
              options={{ headerShown: false, statusBarStyle: "light" }}
            />
          ))}
          <Stack.Screen
            name="forgot-password"
            options={{ headerShown: false, statusBarStyle: "light" }}
          />
          <Stack.Screen
            name="register"
            options={{ headerShown: false, statusBarStyle: "light" }}
          />
          <Stack.Screen
            name="practice-runner"
            options={{ title: "Luyện theo Level" }}
          />
          <Stack.Screen
            name="vocabulary-topic"
            options={{
              presentation: "formSheet",
              title: "Chủ đề cá nhân",
              sheetAllowedDetents: [0.9, 1],
              sheetGrabberVisible: true,
              sheetCornerRadius: 32,
            }}
          />
          <Stack.Screen
            name="vocabulary-study"
            options={{
              presentation: "formSheet",
              title: "Luyện tập từ vựng",
              sheetAllowedDetents: [0.9, 1],
              sheetGrabberVisible: true,
              sheetCornerRadius: 32,
            }}
          />
          {/* Opened from the vocabulary-study formSheet, so they are modals by design (explicit: avoids the "shown as a modal" warning). */}
          <Stack.Screen
            name="flashcards"
            options={{
              title: "Ôn từ vựng",
              presentation: "modal",
              headerRight: () => <CloseModal />,
            }}
          />
          <Stack.Screen
            name="vocabulary-quiz"
            options={{
              presentation: "modal",
              headerRight: () => <CloseModal />,
            }}
          />
          <Stack.Screen
            name="search"
            options={{
              title: "Tìm nội dung học",
              presentation: "modal",
              headerRight: () => <CloseModal />,
            }}
          />
          <Stack.Screen name="saved" options={{ title: "Câu hỏi đã lưu" }} />
          <Stack.Screen
            name="vocabulary-match"
            options={{
              title: "Ghép từ",
              presentation: "modal",
              headerRight: () => <CloseModal />,
            }}
          />
          <Stack.Screen
            name="vocabulary-bulk-add"
            options={{
              presentation: "formSheet",
              title: "Thêm nhiều từ",
              sheetAllowedDetents: [0.9, 1],
              sheetGrabberVisible: true,
              sheetCornerRadius: 32,
            }}
          />
          <Stack.Screen
            name="listening-notes"
            options={{ title: "Ghi chú của tôi" }}
          />
          {/* Opened from the assistant formSheet: a plain push would stack as an offset card and push the start button off-screen. */}
          <Stack.Screen
            name="voice-conversation"
            options={{
              presentation: "fullScreenModal",
              headerShown: false,
              statusBarStyle: "light",
            }}
          />
          <Stack.Screen
            name="ranking-identity"
            options={{
              presentation: "fullScreenModal",
              headerShown: false,
              gestureEnabled: false,
            }}
          />
        </Stack>
        <AssistantBubble />
        <SessionRetryNotice />
      </SessionProvider>
    </QueryClientProvider>
  );
}

/** Plays the animated splash, then sends first-time signed-out users to the welcome screen. */
function LaunchGate() {
  const { ready, user, connectionError } = useSession();
  const [splash, setSplash] = useState(true);
  const [seen, setSeen] = useState<boolean | null>(null);
  const [deepLinked, setDeepLinked] = useState<boolean | null>(null);
  useEffect(() => {
    hasSeenWelcome().then(setSeen);
    // A launch from a link (not the home icon) must keep its destination.
    Linking.getInitialURL().then(
      (url) => setDeepLinked(!!url && !/^exp[s]?:\/\/[^/]*\/?(\?|$)/.test(url)),
      () => setDeepLinked(false),
    );
  }, []);
  useEffect(() => {
    if (
      ready &&
      seen === false &&
      deepLinked === false &&
      !user &&
      !connectionError
    )
      router.replace("/welcome");
  }, [ready, seen, deepLinked, user, connectionError]);
  const done = useCallback(() => setSplash(false), []);
  return splash ? (
    <AnimatedSplash ready={ready && seen !== null} onDone={done} />
  ) : null;
}

/** A saved sign-in that could not be checked keeps its token and offers a retry. */
function SessionRetryNotice() {
  const { ready, user, connectionError, retry } = useSession();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState(false);
  if (!ready || user || !connectionError) return null;
  return (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        left: 16,
        right: 16,
        bottom: insets.bottom + 72,
        zIndex: 10,
      }}
    >
      <View
        accessibilityRole="alert"
        style={{
          flexDirection: "row",
          alignItems: "center",
          gap: 12,
          padding: 12,
          paddingLeft: 16,
          borderRadius: 16,
          borderCurve: "continuous",
          backgroundColor: colors.navy,
        }}
      >
        <Text
          style={{
            flex: 1,
            color: "white",
            fontFamily: fonts.regular,
            fontSize: 14,
            lineHeight: 20,
          }}
        >
          {errorMessage(connectionError)} Tài khoản của bạn vẫn được giữ.
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ busy }}
          disabled={busy}
          onPress={() => {
            setBusy(true);
            retry().finally(() => setBusy(false));
          }}
          style={{
            minWidth: 44,
            minHeight: 44,
            paddingHorizontal: 14,
            borderRadius: 12,
            backgroundColor: colors.yellow,
            justifyContent: "center",
            alignItems: "center",
          }}
        >
          {busy ? (
            <ActivityIndicator color={colors.navy} />
          ) : (
            <Text style={{ fontFamily: fonts.bold, color: colors.navy }}>
              Thử lại
            </Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

function CloseModal() {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Đóng"
      onPress={() => router.back()}
      style={{
        minWidth: 44,
        minHeight: 44,
        justifyContent: "center",
        alignItems: "center",
      }}
    >
      <Text style={{ fontFamily: fonts.medium, color: colors.navy }}>Đóng</Text>
    </Pressable>
  );
}
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return (
    <View
      style={{
        flex: 1,
        padding: 28,
        justifyContent: "center",
        gap: 20,
        backgroundColor: "white",
      }}
    >
      <Text
        style={{ fontFamily: fonts.bold, fontSize: 24, color: colors.navy }}
      >
        Chưa thể mở nội dung
      </Text>
      <Text
        style={{
          fontFamily: fonts.regular,
          color: colors.muted,
          lineHeight: 24,
        }}
      >
        Hãy thử mở lại. Câu hỏi đã lưu của bạn vẫn được giữ trên thiết bị.
      </Text>
      <Pressable
        accessibilityRole="button"
        onPress={retry}
        style={{
          padding: 18,
          borderRadius: 16,
          backgroundColor: colors.navy,
          alignItems: "center",
        }}
      >
        <Text style={{ color: "white", fontFamily: fonts.medium }}>
          Thử mở lại
        </Text>
      </Pressable>
    </View>
  );
}
