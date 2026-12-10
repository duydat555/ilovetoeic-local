import React, { useState } from "react";
import { Text, View } from "react-native";
import { router } from "expo-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { PrimaryButton, TextButton } from "../components/figma-ui";
import { AuthField, Notice } from "../components/auth";
import { Chip, SheetBody } from "../components/sheet-ui";
import { colors, fonts } from "../core/theme";
import { errorMessage } from "../core/api";
import { useSession } from "../core/session";
import { gamificationService } from "../services/progress";

const PRESETS = [500, 650, 750, 800, 850, 900];

const toDisplay = (iso?: string) => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(+d)
    ? ""
    : `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
};
const toIso = (text: string) => {
  const m = text.trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
  return d.getUTCMonth() === +m[2] - 1 ? d.toISOString().slice(0, 10) : null;
};

/** Figma O-18 / a / b / c: set the target score and optional exam date. */
export default function SetGoal() {
  const { user, refresh } = useSession();
  const [score, setScore] = useState(String(user?.targetScore || 750));
  const [date, setDate] = useState(toDisplay(user?.examDate));
  const [errors, setErrors] = useState<{ score?: string; date?: string }>({});
  const [done, setDone] = useState(false);
  const queryClient = useQueryClient();
  const save = useMutation({
    mutationFn: (p: { targetScore: number; examDate?: string }) =>
      gamificationService.updateTargetGoal(p),
    onSuccess: async () => {
      // Target score and exam date feed the server prediction: drop the stale one.
      void queryClient.invalidateQueries({ queryKey: ["prediction"] });
      await refresh();
      setDone(true);
      setTimeout(() => router.back(), 700);
    },
  });
  const submit = () => {
    const n = Number(score);
    const next: typeof errors = {};
    if (!Number.isInteger(n) || n < 100 || n > 990 || n % 5 !== 0)
      next.score = "Nhập điểm từ 100 đến 990, bước 5 điểm.";
    let iso: string | undefined;
    if (date.trim()) {
      const parsed = toIso(date);
      if (!parsed) next.date = "Nhập ngày theo dạng dd/mm/yyyy.";
      else iso = parsed;
    }
    setErrors(next);
    if (!next.score && !next.date)
      save.mutate({ targetScore: n, examDate: iso });
  };
  return (
    <SheetBody title="Đặt mục tiêu">
      {save.error && <Notice tone="error">{errorMessage(save.error)}</Notice>}
      {done && <Notice tone="info">Đã lưu mục tiêu.</Notice>}
      <Text
        style={{
          fontFamily: fonts.regular,
          fontSize: 15,
          color: colors.textSecondary,
        }}
      >
        Chọn điểm mục tiêu
      </Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12 }}>
        {PRESETS.map((p) => (
          <Chip
            key={p}
            label={`${p}+`}
            selected={Number(score) === p}
            onPress={() => setScore(String(p))}
          />
        ))}
      </View>
      <AuthField
        label="Điểm mục tiêu"
        value={score}
        onChangeText={(t) => setScore(t.replace(/\D/g, "").slice(0, 3))}
        keyboardType="number-pad"
        error={errors.score}
        hint="100–990 · Bước 5 điểm"
      />
      <AuthField
        label="Ngày thi (không bắt buộc)"
        value={date}
        onChangeText={setDate}
        keyboardType="numbers-and-punctuation"
        placeholder="dd/mm/yyyy"
        error={errors.date}
      />
      <PrimaryButton
        title="Lưu mục tiêu"
        loading={save.isPending}
        disabled={!user || done}
        onPress={submit}
      />
      <TextButton title="Hủy" onPress={() => router.back()} />
    </SheetBody>
  );
}
