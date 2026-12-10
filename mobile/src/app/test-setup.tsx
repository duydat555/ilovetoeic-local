import { useFeatureFlags } from "../core/features";
import React, { useState } from "react";
import { useLocalSearchParams, router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Clock3, SquarePen } from "lucide-react-native";
import { View, Text } from "react-native";
import { PressableScale as Pressable } from "../components/motion";
import { SheetBody, PickRow } from "../components/sheet-ui";
import { PrimaryButton, TextButton } from "../components/figma-ui";
import { Copy, BoneyardSkeleton, ErrorState } from "../components/ui";
import { colors, fonts } from "../core/theme";
import { testQuestions } from "../features/practice";
import { useSession } from "../core/session";
import { examMinutes, parseParts, scopeLabel } from "../features/test-scope";
export default function TestSetup() {
  const flags = useFeatureFlags();
  const p = useLocalSearchParams<{
    testId: string;
    title?: string;
    mode?: string;
    parts?: string;
  }>();
  const { user } = useSession();
  const [mode, setMode] = useState(p.mode === "practice" ? "practice" : "exam");
  const [parts, setParts] = useState<number[]>(() =>
    p.parts ? parseParts(p.parts) : [],
  );
  const q = useQuery({
    queryKey: ["test-source", p.testId],
    queryFn: () => testQuestions(p.testId),
    enabled: !!p.testId && flags.allowed("mock_test"),
  });
  const scopes = [
    [1, 2, 3, 4, 5, 6, 7],
    [1, 2, 3, 4],
    [5, 6, 7],
  ];
  const selected = q.data?.filter((q) => parts.includes(q.part)) || [];
  if (flags.loading)
    return (
      <SheetBody title="Chọn chế độ">
        <BoneyardSkeleton />
      </SheetBody>
    );
  if (flags.error)
    return (
      <SheetBody title="Chọn chế độ">
        <ErrorState error={flags.error} onRetry={() => void flags.refetch()} />
      </SheetBody>
    );
  if (!flags.allowed("mock_test"))
    return (
      <SheetBody title="Chọn chế độ">
        <Copy>Nội dung này chưa được mở cho tài khoản của bạn.</Copy>
        <TextButton title="Đóng" onPress={() => router.back()} />
      </SheetBody>
    );
  return (
    <SheetBody title="Chọn chế độ" subtitle={p.title || "Đề thi TOEIC"}>
      <View style={{ flexDirection: "row", gap: 12 }}>
        {(
          [
            {
              value: "exam",
              label: "Thi",
              note: "Tính giờ, nộp một lần",
              icon: Clock3,
            },
            {
              value: "practice",
              label: "Luyện tập",
              note: "Không giới hạn, xem đáp án",
              icon: SquarePen,
            },
          ] as const
        ).map((m) => (
          <Pressable
            key={m.value}
            accessibilityRole="button"
            accessibilityState={{ selected: mode === m.value }}
            onPress={() => setMode(m.value)}
            style={{
              flex: 1,
              padding: 16,
              gap: 10,
              borderRadius: 20,
              borderWidth: 1,
              borderColor: mode === m.value ? colors.navy : colors.border,
              backgroundColor: mode === m.value ? colors.softYellow : "#F4F6FA",
            }}
          >
            <m.icon size={24} color={colors.navy} />
            <Text
              style={{
                fontFamily: fonts.medium,
                fontSize: 17,
                color: colors.navy,
              }}
            >
              {m.label}
            </Text>
            <Copy small muted>
              {m.note}
            </Copy>
          </Pressable>
        ))}
      </View>
      {!p.testId ? (
        <Copy>Chưa chọn đề thi. Hãy trở lại thư viện để chọn đề.</Copy>
      ) : q.isPending ? (
        <BoneyardSkeleton />
      ) : q.error ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : (
        <>
          <Copy>Phạm vi</Copy>
          {scopes.map((scope) => (
            <PickRow
              key={scope.join(",")}
              title={scopeLabel(scope)}
              note={`${q.data?.filter((q) => scope.includes(q.part)).length || 0} câu${mode === "exam" ? ` · ${examMinutes(scope)} phút` : ""}`}
              selected={parts.join(",") === scope.join(",")}
              onPress={() => setParts(scope)}
            />
          ))}
          <>
            <Copy muted>
              Hoặc chọn riêng từng Part
              {mode === "exam" && parts.length
                ? ` · ${examMinutes(parts)} phút`
                : ""}
            </Copy>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {[1, 2, 3, 4, 5, 6, 7].map((part) => (
                <Pressable
                  key={part}
                  accessibilityRole="button"
                  accessibilityState={{ selected: parts.includes(part) }}
                  onPress={() =>
                    setParts(
                      parts.includes(part)
                        ? parts.filter((p) => p !== part)
                        : [...parts, part].sort((a, b) => a - b),
                    )
                  }
                  style={{
                    padding: 12,
                    minHeight: 44,
                    borderRadius: 12,
                    backgroundColor: parts.includes(part)
                      ? colors.softYellow
                      : "#F4F6FA",
                  }}
                >
                  <Copy>Part {part}</Copy>
                </Pressable>
              ))}
            </View>
          </>
          {mode === "exam" && !user ? (
            <>
              <Copy muted>
                Đăng nhập để thi thử và lưu kết quả vào tài khoản của bạn.
              </Copy>
              <PrimaryButton
                title="Đăng nhập để thi"
                onPress={() => router.push("/login")}
              />
            </>
          ) : (
            <PrimaryButton
              title={mode === "exam" ? "Bắt đầu thi" : "Bắt đầu luyện"}
              disabled={!selected.length}
              onPress={() =>
                router.replace({
                  pathname: mode === "exam" ? "/exam" : "/practice-runner",
                  params: {
                    testId: p.testId,
                    title: p.title || "Đề thi TOEIC",
                    parts: parts.join(","),
                  },
                })
              }
            />
          )}
          <Copy small muted>
            {parts.length
              ? `${selected.length} câu đã chọn`
              : "Chọn phạm vi để bắt đầu"}
          </Copy>
        </>
      )}
      <TextButton title="Đóng" onPress={() => router.back()} />
    </SheetBody>
  );
}
