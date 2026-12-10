import React, { useState } from "react";
import { router } from "expo-router";
import { Detail } from "../components/detail";
import { Title, Copy, Button, Card } from "../components/ui";
import { useSession } from "../core/session";
import { errorMessage } from "../core/api";

const formatDate = (value: string) => {
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? ""
    : `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
};

export default function AccountStatus() {
  const { user, refresh, logout } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [now] = useState(() => Date.now());
  const expiresAt = user?.accessExpiresAt || null;
  const expired = !!expiresAt && Date.parse(expiresAt) < now;
  const status = user?.isFrozen
    ? "frozen"
    : user?.approvalStatus === "rejected"
      ? "rejected"
      : user?.approvalStatus === "pending"
        ? "pending"
        : expired
          ? "expired"
          : "other";
  const title = {
    frozen: "Tài khoản đang được bảo lưu",
    rejected: "Tài khoản chưa được phê duyệt",
    pending: "Tài khoản đang được xét duyệt",
    expired: "Thời hạn học đã kết thúc",
    other: "Kiểm tra quyền truy cập",
  }[status];
  const body = {
    frozen: `Quyền học tập của ${user?.name || "bạn"} đang tạm đóng băng. Thời gian bảo lưu sẽ được cộng bù khi giảng viên mở lại tài khoản.`,
    rejected:
      "Giảng viên chưa thể xác nhận tài khoản này. Vui lòng liên hệ giảng viên để kiểm tra lại thông tin đăng ký.",
    pending: `Chào ${user?.name || "bạn"}, giảng viên cần xác nhận tài khoản trước khi bạn bắt đầu học. Bạn có thể quay lại đây để kiểm tra bất cứ lúc nào.`,
    expired:
      "Thời hạn học của tài khoản đã hết. Hãy liên hệ giảng viên để gia hạn.",
    other: "Hãy liên hệ giảng viên để được hỗ trợ quyền truy cập khóa học.",
  }[status];
  const showExpiry = status === "frozen" || status === "expired";
  return (
    <Detail title="Tài khoản học tập">
      <Title>{title}</Title>
      <Copy muted>{body}</Copy>
      {showExpiry && (
        <Card style={{ gap: 4 }}>
          <Copy small muted>
            {status === "expired" ? "Đã hết hạn vào" : "Thời hạn hiện tại"}
          </Copy>
          <Copy>{expiresAt ? formatDate(expiresAt) : "Không giới hạn"}</Copy>
        </Card>
      )}
      {!!message && <Copy muted>{message}</Copy>}
      {!!error && <Copy>{error}</Copy>}
      <Button
        title={busy ? "Đang kiểm tra…" : "Kiểm tra trạng thái"}
        disabled={busy}
        onPress={async () => {
          setBusy(true);
          setError("");
          setMessage("");
          try {
            await refresh();
            // The route guard leaves this screen on its own once access is open again.
            setMessage("Tài khoản vẫn chưa được mở. Hãy thử lại sau nhé.");
          } catch (e) {
            setError(errorMessage(e));
          } finally {
            setBusy(false);
          }
        }}
      />
      <Button
        title="Đăng xuất"
        secondary
        disabled={busy}
        onPress={async () => {
          setBusy(true);
          try {
            await logout();
            router.replace("/(tabs)");
          } catch (e) {
            setError(errorMessage(e));
            setBusy(false);
          }
        }}
      />
    </Detail>
  );
}
