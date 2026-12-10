import React, { useState } from "react";
import { Alert } from "react-native";
import { Host, Switch } from "@expo/ui";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Detail, Field, LoadState, json } from "../components/detail";
import { Button, Title, Copy, Card } from "../components/ui";
import { api, errorMessage } from "../core/api";
import { useSession } from "../core/session";
type Preferences = { studyReminders: boolean; reminderTime: string };
export default function Settings() {
  const { user } = useSession();
  const q = useQuery({
    queryKey: ["notification-preferences", user?.id],
    queryFn: () => api<Preferences>("/notifications/preferences"),
    enabled: !!user,
  });
  return (
    <Detail title="Cài đặt" auth>
      <LoadState query={q}>
        {q.data && <PreferencesForm initial={q.data} />}
      </LoadState>
      <PasswordForm />
    </Detail>
  );
}
function PreferencesForm({ initial }: { initial: Preferences }) {
  const [value, setValue] = useState(initial);
  const save = useMutation({
    mutationFn: () => api("/notifications/preferences", json("PUT", value)),
    onSuccess: () => Alert.alert("Đã lưu nhắc học"),
  });
  return (
    <Card style={{ gap: 16 }}>
      <Title small>Nhịp học mỗi ngày</Title>
      <Host matchContents>
        <Switch
          label="Nhắc lịch học"
          value={value.studyReminders}
          onValueChange={(v) => setValue({ ...value, studyReminders: v })}
        />
      </Host>
      <Field
        label="Giờ nhắc học"
        value={value.reminderTime}
        onChangeText={(v) => setValue({ ...value, reminderTime: v })}
        placeholder="20:00"
      />
      {save.error && <Copy>{errorMessage(save.error)}</Copy>}
      <Button
        title="Lưu nhắc học"
        disabled={
          save.isPending ||
          !/^([01]\d|2[0-3]):[0-5]\d$/.test(value.reminderTime)
        }
        onPress={() => save.mutate()}
      />
    </Card>
  );
}
function PasswordForm() {
  const [old, setOld] = useState("");
  const [password, setPassword] = useState("");
  const save = useMutation({
    mutationFn: () =>
      api(
        "/auth/password",
        json("PUT", { current_password: old, new_password: password }),
      ),
    onSuccess: () => {
      setOld("");
      setPassword("");
      Alert.alert("Đã đổi mật khẩu");
    },
  });
  return (
    <Card style={{ gap: 16 }}>
      <Title small>Bảo mật tài khoản</Title>
      <Field
        label="Mật khẩu hiện tại"
        secureTextEntry
        value={old}
        onChangeText={setOld}
      />
      <Field
        label="Mật khẩu mới"
        secureTextEntry
        value={password}
        onChangeText={setPassword}
      />
      <Copy muted>Tối thiểu 8 ký tự.</Copy>
      {save.error && <Copy>{errorMessage(save.error)}</Copy>}
      <Button
        title="Đổi mật khẩu"
        disabled={save.isPending || password.length < 8}
        onPress={() => save.mutate()}
      />
    </Card>
  );
}
