import React, { useState } from "react";
import { router } from "expo-router";
import { PrimaryButton, TextButton } from "../components/figma-ui";
import {
  AuthField,
  AuthShell,
  AuthSwitch,
  AuthTitle,
  Notice,
  SocialRow,
} from "../components/auth";
import { useSession } from "../core/session";
import { errorMessage } from "../core/api";
import { markWelcomeSeen } from "../core/onboarding";
import { View } from "react-native";

export default function Login() {
  const { login } = useSession();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>(
    {},
  );
  const [formError, setFormError] = useState("");
  const [info, setInfo] = useState("");

  const submit = async () => {
    if (busy) return;
    const next: typeof errors = {};
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim()))
      next.email = "Hãy nhập địa chỉ email hợp lệ.";
    if (!password) next.password = "Hãy nhập mật khẩu của bạn.";
    setErrors(next);
    setFormError("");
    setInfo("");
    if (next.email || next.password) return;
    setBusy(true);
    try {
      await login(email, password);
      await markWelcomeSeen();
      if (router.canGoBack()) router.back();
      else router.replace("/(tabs)");
    } catch (e) {
      setFormError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell>
      <AuthTitle title="Đăng nhập" subtitle="Tiếp tục từ chỗ bạn đang học" />
      {!!formError && <Notice tone="error">{formError}</Notice>}
      {!!info && <Notice tone="info">{info}</Notice>}
      <AuthField
        label="Email"
        value={email}
        onChangeText={setEmail}
        error={errors.email}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        textContentType="username"
        placeholder="ten@email.com"
      />
      <AuthField
        label="Mật khẩu"
        secure
        value={password}
        onChangeText={setPassword}
        error={errors.password}
        autoComplete="current-password"
        textContentType="password"
        placeholder="Nhập mật khẩu"
        onSubmitEditing={submit}
      />
      <View style={{ alignItems: "flex-end", marginVertical: -8 }}>
        <TextButton
          title="Quên mật khẩu?"
          onPress={() => router.push("/forgot-password")}
        />
      </View>
      <PrimaryButton title="Đăng nhập" loading={busy} onPress={submit} />
      <SocialRow
        onPress={(provider) =>
          setInfo(
            `Đăng nhập bằng ${provider} chưa mở trên ứng dụng. Hãy dùng email và mật khẩu.`,
          )
        }
      />
      <AuthSwitch
        title="Chưa có tài khoản? Đăng ký miễn phí"
        onPress={() => router.replace("/register")}
      />
    </AuthShell>
  );
}
