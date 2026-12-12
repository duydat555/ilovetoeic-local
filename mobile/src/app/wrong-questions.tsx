import React, { useMemo, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { Alert } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Detail, LoadState } from "../components/detail";
import {
  ActionButton,
  ActionMenu,
  ActionRow,
  SelectField,
} from "../components/actions";
import { Trash2 } from "lucide-react-native";
import { Copy, Title, Card } from "../components/ui";
import { errorMessage } from "../core/api";
import { useSession } from "../core/session";
import {
  invalidatePracticeProgress,
  practiceProgress,
  type WrongQuestion,
} from "../services/practice-progress";
type Source = "level" | "test";
interface Scope {
  key: string;
  title: string;
  count: number;
  part?: number;
  level?: number;
  testId?: string;
}
/** One card per Part·Level (or per test): the whole queue is retried at once. */
function scopes(source: Source, items: WrongQuestion[]): Scope[] {
  const map = new Map<string, Scope>();
  for (const w of items) {
    if (source === "level" && w.level == null) continue;
    if (source === "test" && !w.testId) continue;
    const key = source === "level" ? `${w.part}:${w.level}` : w.testId!;
    const scope = map.get(key) ?? {
      key,
      title:
        source === "level"
          ? `Part ${w.part} · Level ${w.level}`
          : w.testName || "Đề thi",
      count: 0,
      ...(source === "level"
        ? { part: w.part, level: w.level! }
        : { testId: w.testId! }),
    };
    scope.count += 1;
    map.set(key, scope);
  }
  return [...map.values()];
}
export default function WrongQuestions() {
  const { user } = useSession();
  const cache = useQueryClient();
  const filter = useLocalSearchParams<{ part?: string; level?: string }>();
  const filterPart = Number(filter.part) || undefined;
  const filterLevel = Number(filter.level) || undefined;
  const [source, setSource] = useState<Source>("level");
  const scoped = source === "level" && !!filterPart && !!filterLevel;
  const q = useQuery({
    queryKey: ["wrong", user?.id, source, filterPart, filterLevel],
    queryFn: () =>
      practiceProgress.wrongList(
        source,
        scoped ? { part: filterPart, level: filterLevel } : {},
      ),
    enabled: !!user,
  });
  const groups = useMemo(() => scopes(source, q.data ?? []), [source, q.data]);
  const clear = useMutation({
    mutationFn: async (targets: Scope[] | "all-tests") => {
      if (targets === "all-tests")
        await practiceProgress.clearWrong("test", { testId: "all" });
      else
        for (const t of targets)
          await practiceProgress.clearWrong(
            source,
            source === "level"
              ? { part: t.part, level: t.level }
              : { testId: t.testId },
          );
    },
    onSettled: () => void invalidatePracticeProgress(cache),
    onError: (e) => Alert.alert("Chưa xóa được câu sai", errorMessage(e)),
  });
  const confirmClear = (targets: Scope[] | "all-tests", label: string) =>
    Alert.alert(
      "Xóa câu sai?",
      `Câu sai của ${label} sẽ được xóa. Câu đã lưu và ghi chú vẫn được giữ.`,
      [
        { text: "Giữ lại", style: "cancel" },
        {
          text: "Xóa câu sai",
          style: "destructive",
          onPress: () => clear.mutate(targets),
        },
      ],
    );
  const retry = (scope: Scope) =>
    router.push({
      pathname: "/practice-runner",
      params:
        source === "level"
          ? { part: scope.part!, level: scope.level!, wrongSource: "level" }
          : { testId: scope.testId!, title: scope.title, wrongSource: "test" },
    });
  return (
    <Detail title="Câu sai cần ôn" auth>
      <Copy muted>Câu được tự gỡ khi bạn luyện lại và trả lời đúng.</Copy>
      <ActionRow justify="space-between">
        <SelectField<Source>
          label="Nguồn câu sai"
          value={source}
          options={[
            { value: "level", label: "Luyện theo Level" },
            { value: "test", label: "Đề thi" },
          ]}
          onChange={setSource}
        />
        {groups.length > 1 && (
          <ActionMenu
            accessibilityLabel="Thao tác khác"
            title="Câu sai"
            items={[
              {
                label:
                  source === "level"
                    ? "Xóa tất cả câu sai luyện theo Level"
                    : "Xóa tất cả câu sai đề thi",
                icon: Trash2,
                destructive: true,
                disabled: clear.isPending,
                onPress: () =>
                  source === "test"
                    ? confirmClear("all-tests", "mọi đề thi")
                    : confirmClear(groups, "mọi Part và Level ở đây"),
              },
            ]}
          />
        )}
      </ActionRow>
      <LoadState
        query={q}
        empty={!groups.length}
        emptyText="Chưa có câu sai trong mục này. Tiếp tục giữ nhịp học nhé."
      >
        {groups.map((scope) => (
          <Card key={scope.key} style={{ gap: 12 }}>
            <Title small>{scope.title}</Title>
            <Copy muted>{scope.count} câu cần ôn lại</Copy>
            <ActionRow>
              <ActionButton
                title={`Luyện lại ${scope.count} câu sai`}
                variant="primary"
                onPress={() => retry(scope)}
              />
              <ActionButton
                title="Xóa câu sai mục này"
                icon={Trash2}
                iconOnly
                variant="danger"
                disabled={clear.isPending}
                onPress={() => confirmClear([scope], scope.title)}
              />
            </ActionRow>
          </Card>
        ))}
      </LoadState>
    </Detail>
  );
}
