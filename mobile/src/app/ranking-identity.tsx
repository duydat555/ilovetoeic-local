import React, { useEffect, useState } from "react";
import {
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router, Stack } from "expo-router";
import { Field, json } from "../components/detail";
import { Button, Copy } from "../components/ui";
import { api, errorMessage } from "../core/api";
import { useSession } from "../core/session";
import { colors, fonts } from "../core/theme";

const RANKING_NAME = /^[^\s_]+_K[1-9]\d{0,2}$/i;
const RANKING_NAME_ERROR = "Tên phải đúng cú pháp Tên_Ksốkhóa, ví dụ: Đạt_K38.";

/** Students must finish their ranking name before using the app (web StudentIdentityModal). */
export default function RankingIdentity() {
  const { user, refresh } = useSession();
  const required = user?.hasValidRankingName === false;
  const [name, setName] = useState(user?.hasValidRankingName ? user.name : "");
  const [family, setFamily] = useState(user?.familyMiddleName || "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // The name is stored but reloading the profile failed: only the reload is retried.
  const [stored, setStored] = useState(false);

  useEffect(() => {
    if (!required) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => true);
    return () => sub.remove();
  }, [required]);

  const leave = () =>
    router.canGoBack() ? router.back() : router.replace("/(tabs)");

  const submit = async () => {
    const value = name.trim();
    if (!stored && !RANKING_NAME.test(value)) {
      setError(RANKING_NAME_ERROR);
      return;
    }
    setBusy(true);
    setError("");
    try {
      if (!stored) {
        await api(
          "/auth/ranking-identity",
          json("PUT", { name: value, family_middle_name: family.trim() }),
        );
        setStored(true);
      }
      await refresh();
      leave();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "white" }}>
      <Stack.Screen options={{ headerShown: false, gestureEnabled: false }} />
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <ScrollView
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ padding: 24, gap: 20, flexGrow: 1 }}
        >
          <Text
            accessibilityRole="header"
            style={{
              fontFamily: fonts.bold,
              fontSize: 26,
              lineHeight: 36,
              color: colors.navy,
            }}
          >
            Hoàn thiện tên Học sinh
          </Text>
          <Copy muted>
            Tên này dùng để xác định khóa và hiển thị trên Bảng xếp hạng. Bạn
            cần hoàn tất trước khi tiếp tục học.
          </Copy>
          {user ? (
            <View style={{ gap: 18 }}>
              <Field
                label="Tên và khóa"
                value={name}
                onChangeText={setName}
                maxLength={100}
                placeholder="Đạt_K38"
                autoCapitalize="none"
                autoCorrect={false}
                editable={!stored}
              />
              <Copy small muted>
                Cú pháp bắt buộc: Tên_Ksốkhóa, không có khoảng trắng.
              </Copy>
              <Field
                label="Họ và tên đệm (không bắt buộc)"
                value={family}
                onChangeText={setFamily}
                maxLength={100}
                placeholder="Nguyễn Văn"
                editable={!stored}
              />
              {!!error && (
                <Text
                  accessibilityRole="alert"
                  style={{
                    fontFamily: fonts.regular,
                    fontSize: 14,
                    lineHeight: 22,
                    color: colors.red,
                  }}
                >
                  {error}
                </Text>
              )}
              <Button
                title={
                  busy
                    ? "Đang lưu…"
                    : stored
                      ? "Tải lại hồ sơ"
                      : "Lưu và tiếp tục"
                }
                disabled={busy}
                onPress={() => void submit()}
              />
              {!required && <Button title="Đóng" secondary onPress={leave} />}
            </View>
          ) : (
            <View style={{ gap: 16 }}>
              <Copy muted>Đăng nhập để cập nhật tên hiển thị.</Copy>
              <Button
                title="Đăng nhập"
                onPress={() => router.replace("/login")}
              />
            </View>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
