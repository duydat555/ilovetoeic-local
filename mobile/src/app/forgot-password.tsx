import React, { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import { CircleCheck } from "lucide-react-native";
import { PrimaryButton, TextButton } from "../components/figma-ui";
import { AuthField, AuthShell, AuthTitle, Notice } from "../components/auth";
import { OtpField } from "../components/otp-field";
import {
  ResetError,
  confirmPasswordReset,
  requestResetCode,
  verifyResetCode,
} from "../services/password-reset";
import { colors, fonts, radius } from "../core/theme";

type Step = "email" | "code" | "password" | "done";

/** Figma V-08 (email), V-09 (code), V-09c/d (new password), V-09e (done). */
export default function ForgotPassword() {
  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ResetError | null>(null);
  const [fieldError, setFieldError] = useState("");
  const [wait, setWait] = useState(0);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const run = useCallback(async (job: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await job();
    } catch (e) {
      setError(
        e instanceof ResetError
          ? e
          : new ResetError("network", "Có lỗi xảy ra. Hãy thử lại."),
      );
    } finally {
      setBusy(false);
    }
  }, []);

  const sendCode = () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setFieldError("Hãy nhập địa chỉ email hợp lệ.");
      return;
    }
    setFieldError("");
    run(async () => {
      const r = await requestResetCode(email);
      setWait(r.resendIn);
      setCode("");
      setStep("code");
    });
  };

  const verify = () => {
    if (code.length !== 6) {
      setFieldError("Hãy nhập đủ 6 số.");
      return;
    }
    setFieldError("");
    run(async () => {
      setToken(await verifyResetCode(email, code));
      setStep("password");
    });
  };

  const save = () => {
    if (password.length < 8)
      return setFieldError("Mật khẩu cần ít nhất 8 ký tự.");
    if (password !== confirm)
      return setFieldError("Mật khẩu nhập lại chưa khớp.");
    setFieldError("");
    run(async () => {
      await confirmPasswordReset(token, password);
      setStep("done");
    });
  };

  const codeWrong =
    error?.reason === "wrong-code" || error?.reason === "expired";

  if (step === "email")
    return (
      <AuthShell gap={20}>
        <AuthTitle
          title="Quên mật khẩu"
          subtitle="Nhập email đã đăng ký để nhận mã xác thực 6 số."
        />
        {error && <Notice tone="error">{error.message}</Notice>}
        <AuthField
          label="Email"
          value={email}
          onChangeText={setEmail}
          error={fieldError}
          hint="Dùng email bạn đã đăng ký"
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          textContentType="username"
          placeholder="ten@email.com"
          onSubmitEditing={sendCode}
        />
        <PrimaryButton title="Gửi mã OTP" loading={busy} onPress={sendCode} />
        <TextButton
          title="Về đăng nhập"
          onPress={() => router.replace("/login")}
        />
        <View
          style={{
            gap: 12,
            padding: 16,
            borderRadius: radius.lg,
            borderCurve: "continuous",
            backgroundColor: colors.blue,
          }}
        >
          <Text
            style={{
              fontFamily: fonts.medium,
              fontSize: 15,
              lineHeight: 20,
              color: colors.navy,
            }}
          >
            Mã được gửi tới email đã đăng ký
          </Text>
          <Text
            style={{
              fontFamily: fonts.regular,
              fontSize: 15,
              lineHeight: 20,
              color: colors.textSecondary,
            }}
          >
            Kiểm tra cả thư mục thư rác. Không chia sẻ mã xác thực cho người
            khác.
          </Text>
        </View>
      </AuthShell>
    );

  if (step === "code")
    return (
      <AuthShell gap={20}>
        <AuthTitle
          title="Nhập mã xác thực"
          subtitle={`Mã 6 số đã gửi tới ${email.trim()}. Mã có hiệu lực trong 5 phút.`}
        />
        {error && <Notice tone="error">{error.message}</Notice>}
        <OtpField
          value={code}
          onChange={(c) => {
            setCode(c);
            setError(null);
            setFieldError("");
          }}
          error={codeWrong || !!fieldError}
          hint={fieldError || "Tự động điền mã từ email"}
        />
        <PrimaryButton title="Xác nhận mã" loading={busy} onPress={verify} />
        <TextButton
          title={wait > 0 ? `Gửi lại sau ${wait} giây` : "Gửi lại mã"}
          disabled={wait > 0 || busy}
          onPress={sendCode}
        />
        <TextButton
          title="Đổi email"
          onPress={() => {
            setStep("email");
            setError(null);
          }}
        />
      </AuthShell>
    );

  if (step === "password")
    return (
      <AuthShell gap={20}>
        <AuthTitle
          title="Đặt mật khẩu mới"
          subtitle="Chọn mật khẩu mới cho tài khoản của bạn."
        />
        {error && <Notice tone="error">{error.message}</Notice>}
        <AuthField
          label="Mật khẩu mới"
          secure
          value={password}
          onChangeText={setPassword}
          hint="Tối thiểu 8 ký tự"
          textContentType="newPassword"
          placeholder="Nhập mật khẩu mới"
        />
        <AuthField
          label="Nhập lại mật khẩu"
          secure
          value={confirm}
          onChangeText={setConfirm}
          error={fieldError}
          textContentType="newPassword"
          placeholder="Nhập lại mật khẩu"
          onSubmitEditing={save}
        />
        <PrimaryButton title="Lưu mật khẩu" loading={busy} onPress={save} />
      </AuthShell>
    );

  return (
    <AuthShell gap={20}>
      <View style={{ alignItems: "center", gap: 16, paddingVertical: 12 }}>
        <CircleCheck size={64} color={colors.green} />
        <AuthTitle
          title="Đã đổi mật khẩu"
          subtitle="Bạn có thể đăng nhập bằng mật khẩu mới."
        />
      </View>
      <PrimaryButton
        title="Về đăng nhập"
        onPress={() => router.replace("/login")}
      />
    </AuthShell>
  );
}
