import React, { useState } from "react";
import { Text, View } from "react-native";
import { colors, fonts } from "../core/theme";
import { router } from "expo-router";
import { useMutation } from "@tanstack/react-query";
import { Chips, json } from "../components/detail";
import { PrimaryButton } from "../components/figma-ui";
import {
  AuthField,
  AuthShell,
  AuthSwitch,
  AuthTitle,
  Notice,
} from "../components/auth";
import { api, errorMessage } from "../core/api";
import { useSession } from "../core/session";
import { markWelcomeSeen } from "../core/onboarding";

const TARGETS = [
  { value: 500, label: "500+ · Nền tảng" },
  { value: 650, label: "650+ · Khá" },
  { value: 750, label: "750+ · Giỏi" },
  { value: 850, label: "850+ · Xuất sắc" },
] as const;

export default function Register() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [target, setTarget] = useState(750);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { login } = useSession();

  const save = useMutation({
    mutationFn: async () => {
      await api(
        "/auth/register",
        json("POST", {
          name: name.trim(),
          email: email.trim(),
          password,
          target_score: target,
          remember: true,
        }),
      );
      // The register response already carries a session token, but the session context has no way to
      // adopt it yet, so sign in once more with the same details.
      await login(email, password);
      await markWelcomeSeen();
    },
    onSuccess: () => router.replace("/(tabs)"),
  });

  const submit = () => {
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = "Hãy nhập họ tên.";
    if (!/^\S+@\S+\.\S+$/.test(email.trim()))
      next.email = "Hãy nhập địa chỉ email hợp lệ.";
    if (password.length < 8) next.password = "Mật khẩu cần ít nhất 8 ký tự.";
    if (confirm !== password) next.confirm = "Mật khẩu nhập lại chưa khớp.";
    setErrors(next);
    if (Object.keys(next).length === 0) save.mutate();
  };

  return (
    <AuthShell>
      <AuthTitle
        title="Tạo tài khoản"
        subtitle="Hành trình của bạn bắt đầu ở đây"
      />
      {save.error && <Notice tone="error">{errorMessage(save.error)}</Notice>}
      <AuthField
        label="Họ tên"
        value={name}
        onChangeText={setName}
        error={errors.name}
        autoComplete="name"
        textContentType="name"
        placeholder="Nguyễn Văn A"
      />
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
        textContentType="newPassword"
        placeholder="Tối thiểu 8 ký tự"
      />
      <AuthField
        label="Nhập lại mật khẩu"
        secure
        value={confirm}
        onChangeText={setConfirm}
        error={errors.confirm}
        textContentType="newPassword"
        placeholder="Nhập lại mật khẩu"
        onSubmitEditing={submit}
      />
      <View style={{ gap: 10 }}>
        <Text
          style={{ fontFamily: fonts.medium, fontSize: 14, color: colors.navy }}
        >
          Mục tiêu TOEIC mong muốn
        </Text>
        <Chips items={TARGETS} value={target} onChange={setTarget} />
      </View>
      <Notice tone="info">
        Tài khoản có thể cần giáo viên duyệt trước khi truy cập khóa học.
      </Notice>
      <PrimaryButton
        title="Tạo tài khoản"
        loading={save.isPending}
        onPress={submit}
      />
      <AuthSwitch
        title="Đã có tài khoản? Đăng nhập"
        onPress={() => router.replace("/login")}
      />
    </AuthShell>
  );
}
