import { api } from "../core/api";
import { ApiError } from "../../../packages/shared/src/http";

/**
 * Password reset by e-mailed OTP. The backend does NOT implement these routes yet;
 * this file is the contract the server should follow (see docs/agents/mobile-app.md):
 *
 * POST /auth/password-reset/request  { email }               -> { resend_in: 60, expires_in: 300 }
 * POST /auth/password-reset/verify   { email, code }         -> { reset_token }
 *      400 wrong code, 410 expired code, 429 too many attempts
 * POST /auth/password-reset/confirm  { reset_token, password } -> { ok: true }
 *      400/422 weak password, 410 expired token
 *
 * The request route must answer the same way whether or not the e-mail exists,
 * so the app cannot be used to discover accounts.
 */
export type ResetFailure =
  "wrong-code" | "expired" | "too-many" | "unavailable" | "network";

export class ResetError extends Error {
  constructor(
    public reason: ResetFailure,
    message: string,
  ) {
    super(message);
    this.name = "ResetError";
  }
}

const post = (path: string, body: unknown) =>
  api<Record<string, unknown>>(`/auth/password-reset/${path}`, {
    method: "POST",
    body: JSON.stringify(body),
  });

function toResetError(e: unknown): ResetError {
  if (e instanceof ApiError) {
    if (e.status === 410)
      return new ResetError("expired", "Mã đã hết hạn. Hãy gửi mã mới.");
    if (e.status === 429)
      return new ResetError(
        "too-many",
        "Bạn nhập sai quá nhiều lần. Hãy gửi mã mới sau ít phút.",
      );
    if (e.status === 400)
      return new ResetError("wrong-code", "Mã chưa đúng. Hãy kiểm tra lại.");
    if (e.status === 404 || e.status === 405 || e.status === 501)
      return new ResetError(
        "unavailable",
        "Tính năng đặt lại mật khẩu chưa sẵn sàng. Hãy nhờ giáo viên hỗ trợ.",
      );
  }
  return new ResetError(
    "network",
    "Chưa gửi được yêu cầu. Hãy kiểm tra kết nối rồi thử lại.",
  );
}

export async function requestResetCode(email: string) {
  try {
    const r = await post("request", { email: email.trim() });
    return {
      resendIn: Number(r.resend_in) || 60,
      expiresIn: Number(r.expires_in) || 300,
    };
  } catch (e) {
    throw toResetError(e);
  }
}

export async function verifyResetCode(email: string, code: string) {
  try {
    const r = await post("verify", { email: email.trim(), code });
    return String(r.reset_token);
  } catch (e) {
    throw toResetError(e);
  }
}

export async function confirmPasswordReset(token: string, password: string) {
  try {
    await post("confirm", { reset_token: token, password });
  } catch (e) {
    const err = toResetError(e);
    if (err.reason === "wrong-code")
      throw new ResetError("wrong-code", "Mật khẩu mới chưa hợp lệ.");
    throw err;
  }
}
