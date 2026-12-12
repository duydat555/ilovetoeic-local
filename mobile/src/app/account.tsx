import React, { useState } from "react";
import { Alert, Image, Platform, Text, View } from "react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { DateTimePicker } from "@expo/ui/community/datetime-picker";
import { Detail, Field, json } from "../components/detail";
import { Button, Copy } from "../components/ui";
import { ActionButton, ActionRow } from "../components/actions";
import { api, errorMessage } from "../core/api";
import { useSession } from "../core/session";
import { colors, fonts } from "../core/theme";
import { pickAvatar, saveAvatar } from "../services/avatar";

export default function Account() {
  const { user } = useSession();
  return (
    <Detail title="Hồ sơ & mục tiêu" auth>
      {user && <AccountForm key={user.id} />}
    </Detail>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");
const isoDate = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseIso = (value: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  return m ? new Date(+m[1], +m[2] - 1, +m[3], 12) : null;
};
const showDate = (value: string) => {
  const d = parseIso(value);
  return d
    ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`
    : "";
};

/** Native date picker: inline compact on iOS, a dialog opened on demand on Android. */
function ExamDatePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const current = parseIso(value);
  const today = new Date();
  const picker = (
    <DateTimePicker
      testID="exam-date-picker"
      value={current ?? today}
      mode="date"
      minimumDate={current && current < today ? current : today}
      accentColor={colors.navy}
      locale="vi_VN"
      presentation="dialog"
      onValueChange={(_e, date) => {
        setOpen(false);
        onChange(isoDate(date));
      }}
      onDismiss={() => setOpen(false)}
    />
  );
  return (
    <View style={{ gap: 6 }}>
      <Copy small muted>
        Ngày thi dự kiến
      </Copy>
      {Platform.OS === "ios" ? (
        <ActionRow>
          {value ? (
            picker
          ) : (
            <ActionButton
              title="Chọn ngày thi"
              onPress={() => onChange(isoDate(today))}
            />
          )}
          {!!value && (
            <ActionButton title="Bỏ ngày thi" onPress={() => onChange("")} />
          )}
        </ActionRow>
      ) : (
        <>
          {open && picker}
          <ActionRow>
            <ActionButton
              title={value ? `Ngày thi: ${showDate(value)}` : "Chọn ngày thi"}
              onPress={() => setOpen(true)}
            />
            {!!value && (
              <ActionButton title="Bỏ ngày thi" onPress={() => onChange("")} />
            )}
          </ActionRow>
        </>
      )}
    </View>
  );
}

const canShowAvatar = (uri: string) => !!uri && !/\.svg|\/svg(\?|$)/i.test(uri);

/** Profile photo: library pick only, previewed before it replaces the stored one. */
function AvatarEditor() {
  const { user, refresh } = useSession();
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [broken, setBroken] = useState(false);
  const shown = pending ?? user?.avatar ?? "";
  const initial = (user?.name || "?").trim().charAt(0).toUpperCase();
  if (!user) return null;
  const choose = async () => {
    setError("");
    setBusy(true);
    try {
      const picked = await pickAvatar();
      if (picked) setPending(picked);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    if (!pending) return;
    setError("");
    setBusy(true);
    try {
      await saveAvatar(user, pending);
      await refresh();
      setPending(null);
      setBroken(false);
    } catch (e) {
      // The previous avatar stays; the chosen photo is kept for another try.
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ gap: 12, flexDirection: "row", alignItems: "center" }}>
      <View
        accessibilityLabel="Ảnh đại diện"
        style={{
          width: 80,
          height: 80,
          borderRadius: 40,
          overflow: "hidden",
          backgroundColor: colors.blue,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {canShowAvatar(shown) && !(broken && !pending) ? (
          <Image
            source={{ uri: shown }}
            style={{ width: 80, height: 80 }}
            onError={() => setBroken(true)}
          />
        ) : (
          <Text
            style={{ fontFamily: fonts.bold, fontSize: 30, color: colors.navy }}
          >
            {initial}
          </Text>
        )}
      </View>
      <View style={{ flex: 1, gap: 8 }}>
        {!!pending && (
          <Copy small muted>
            Ảnh mới chưa được lưu.
          </Copy>
        )}
        {!!error && <Copy>{error}</Copy>}
        {pending ? (
          <ActionRow>
            <ActionButton
              variant="primary"
              title={busy ? "Đang lưu ảnh…" : "Lưu ảnh đại diện"}
              disabled={busy}
              onPress={() => void save()}
            />
            <ActionButton
              title="Chọn ảnh khác"
              disabled={busy}
              onPress={() => void choose()}
            />
            <ActionButton
              variant="ghost"
              title="Hủy"
              disabled={busy}
              onPress={() => {
                setPending(null);
                setError("");
              }}
            />
          </ActionRow>
        ) : (
          <ActionRow>
            <ActionButton
              title={busy ? "Đang mở thư viện…" : "Đổi ảnh đại diện"}
              disabled={busy}
              onPress={() => void choose()}
            />
          </ActionRow>
        )}
      </View>
    </View>
  );
}

function AccountForm() {
  const { user, refresh } = useSession();
  const client = useQueryClient();
  const [name, setName] = useState(user?.name || "");
  const [family, setFamily] = useState(user?.familyMiddleName || "");
  const [email, setEmail] = useState(user?.email || "");
  const [target, setTarget] = useState(String(user?.targetScore || 750));
  const [date, setDate] = useState((user?.examDate || "").slice(0, 10));
  const student = user?.role !== "admin";
  const save = useMutation({
    mutationFn: async () => {
      if (
        !name.trim() ||
        !/^\S+@\S+\.\S+$/.test(email.trim()) ||
        !Number.isInteger(Number(target)) ||
        +target < 10 ||
        +target > 990
      )
        throw new Error("Kiểm tra tên, email và mục tiêu từ 10 đến 990.");
      await api(
        "/auth/profile",
        json("PUT", {
          name: name.trim(),
          email: email.trim(),
          // Empty keeps the stored avatar on the server (`auth.py` update_profile); the avatar is changed only by AvatarEditor above.
          avatar: "",
          // The server stores an omitted family name as "", so always send the current value.
          family_middle_name: student
            ? family.trim()
            : user?.familyMiddleName || "",
          target_score: +target,
          exam_date: date,
        }),
      );
      await refresh();
      void client.invalidateQueries({ queryKey: ["prediction"] });
      void client.invalidateQueries({ queryKey: ["ranking"] });
    },
    onSuccess: () => Alert.alert("Đã lưu hồ sơ"),
  });
  return (
    <View style={{ gap: 14 }}>
      <AvatarEditor />
      <Field
        compact
        label={student ? "Tên và khóa" : "Họ tên"}
        value={name}
        onChangeText={setName}
        maxLength={80}
        placeholder={student ? "Đạt_K38" : "Họ và tên"}
        autoComplete="name"
      />
      {student && (
        <Copy small muted>
          Viết theo mẫu Tên_Khóa, ví dụ Đạt_K38. Tên này hiện trên bảng xếp
          hạng.
        </Copy>
      )}
      {student && (
        <Field
          compact
          label="Họ và tên đệm"
          value={family}
          onChangeText={setFamily}
          maxLength={100}
          placeholder="Nguyễn Văn"
        />
      )}
      <Field
        compact
        label="Email"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
      />
      <Field
        compact
        label="Mục tiêu TOEIC"
        value={target}
        onChangeText={setTarget}
        keyboardType="number-pad"
        maxLength={3}
      />
      <ExamDatePicker value={date} onChange={setDate} />
      {save.error && <Copy>{errorMessage(save.error)}</Copy>}
      <Button
        title={save.isPending ? "Đang lưu…" : "Lưu hồ sơ"}
        disabled={save.isPending}
        onPress={() => save.mutate()}
      />
    </View>
  );
}
