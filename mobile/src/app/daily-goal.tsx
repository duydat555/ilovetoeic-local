import React, { useState } from "react";
import { router } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PrimaryButton } from "../components/figma-ui";
import { Notice } from "../components/auth";
import { PickRow, SheetBody } from "../components/sheet-ui";
import { errorMessage } from "../core/api";
import { useSession } from "../core/session";
import { studyTimeService } from "../services/progress";

const OPTIONS = [15, 30, 45, 60, 90, 120];

/** Figma O-12: daily study goal picker. */
export default function DailyGoal() {
  const { user } = useSession();
  const qc = useQueryClient();
  const weekly = useQuery({
    queryKey: ["weekly", user?.id],
    queryFn: studyTimeService.getWeekly,
    enabled: !!user,
  });
  const [picked, setValue] = useState<number | null>(null);
  const value = picked ?? weekly.data?.data.dailyGoalMinutes ?? 30;
  const save = useMutation({
    mutationFn: () => studyTimeService.updateDailyGoal(value),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["weekly"] });
      router.back();
    },
  });
  return (
    <SheetBody title="Mục tiêu học mỗi ngày">
      {save.error && <Notice tone="error">{errorMessage(save.error)}</Notice>}
      {OPTIONS.map((m) => (
        <PickRow
          key={m}
          title={`${m} phút`}
          note={value === m ? "Đang chọn" : undefined}
          selected={value === m}
          onPress={() => setValue(m)}
        />
      ))}
      <PrimaryButton
        title="Lưu mục tiêu"
        loading={save.isPending}
        disabled={!user}
        onPress={() => save.mutate()}
      />
    </SheetBody>
  );
}
