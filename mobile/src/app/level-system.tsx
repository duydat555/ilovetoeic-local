import React from "react";
import { useQuery } from "@tanstack/react-query";
import { PickRow, SheetBody, StateBlock } from "../components/sheet-ui";
import { useSession } from "../core/session";
import { gamificationService } from "../services/progress";

const n = (v: number) => v.toLocaleString("vi-VN");

/** Figma O-08: the 16-level system as a native sheet. */
export default function LevelSystem() {
  const { user } = useSession();
  const defs = useQuery({
    queryKey: ["level-defs"],
    queryFn: gamificationService.getLevelDefinitions,
  });
  const info = useQuery({
    queryKey: ["level", user?.id],
    queryFn: gamificationService.getLevelInfo,
    enabled: !!user,
  });
  const cur = info.data?.data;
  const list = defs.data?.data ?? [];
  return (
    <SheetBody
      title={`Hệ thống ${list.length || 16} cấp độ`}
      subtitle={
        cur
          ? `Cấp ${cur.currentLevel} · ${n(cur.currentXp)} XP${cur.nextLevel ? ` · Còn ${n(cur.xpRemaining)} XP tới cấp ${cur.nextLevel}` : ""}`
          : undefined
      }
    >
      {defs.isPending && <StateBlock kind="loading" />}
      {defs.isError && (
        <StateBlock kind="error" onRetry={() => defs.refetch()} />
      )}
      {list.map((l) => {
        const reached = cur ? l.level < cur.currentLevel : false;
        const current = cur?.currentLevel === l.level;
        return (
          <PickRow
            key={l.level}
            lead={String(l.level).padStart(2, "0")}
            title={l.title}
            note={`${n(l.xp_required)} XP · ${current ? "Hiện tại" : reached ? "Đã mở" : "Chưa mở"}`}
            selected={current}
            muted={!reached && !current}
          />
        );
      })}
    </SheetBody>
  );
}
