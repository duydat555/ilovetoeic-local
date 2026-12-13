import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { FlatList, Text, View } from "react-native";
import { Image } from "expo-image";
import { router, Stack } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useFeatureFlags } from "../core/features";
import { useSession } from "../core/session";
import { colors, fonts, radius } from "../core/theme";
import { HeaderBack, tint } from "../components/dash";
import { Detail } from "../components/detail";
import {
  ActionButton,
  ActionRow,
  SearchBox,
  SelectField,
} from "../components/actions";
import { ChevronLeft, NotebookPen, RefreshCw } from "lucide-react-native";
import { BoneyardSkeleton, ErrorState, Copy } from "../components/ui";
import {
  ChipScroller,
  LessonCard,
  ProgressBar,
} from "../components/listening/library";
import {
  listeningNative as service,
  type ListeningStatus,
} from "../services/listening-native";
import {
  availableSkills,
  defaultFilters,
  filtersToParams,
  lessonMode,
  nextExclude,
  patchFilters,
  resolveSkill,
  reviewLabel,
  sanitizeForGuest,
  skillStorageKey,
  type LibraryFilters,
  type LibrarySort,
  type SkillKey,
} from "../features/listening-library";
import {
  LESSON_MODES,
  parseLessonMode,
} from "../../../packages/shared/src/listening-modes";
import type { ListeningSet } from "../../../packages/shared/src/types";

const SEARCH_DEBOUNCE_MS = 350;
const statusItems: { value: ListeningStatus; label: string }[] = [
  { value: "all", label: "Tất cả" },
  { value: "learning", label: "Đang học" },
  { value: "new", label: "Chưa học" },
  { value: "done", label: "Đã xong" },
  { value: "review", label: "Cần ôn" },
];
const sortItems: { value: LibrarySort; label: string }[] = [
  { value: "suggested", label: "Gợi ý" },
  { value: "recent", label: "Học gần đây" },
  { value: "difficulty", label: "Độ khó" },
  { value: "title", label: "Theo tên" },
];
const kindItems: { value: LibraryFilters["kind"]; label: string }[] = [
  { value: "all", label: "Tất cả loại" },
  { value: "ets", label: "TOEIC" },
  { value: "podcast", label: "Podcast" },
  { value: "video", label: "Video" },
];
const partItems = [
  { value: 0, label: "Mọi Part" },
  { value: 1, label: "Part 1" },
  { value: 2, label: "Part 2" },
  { value: 3, label: "Part 3" },
  { value: 4, label: "Part 4" },
];

export default function Listening() {
  const flags = useFeatureFlags();
  const { user } = useSession();
  const allowed = flags.allowed("listening");
  const aiVoice = flags.allowed("ai_voice");
  const [filters, setFilters] = useState<LibraryFilters>(defaultFilters);
  const [searchInput, setSearchInput] = useState("");
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [skill, setSkillState] = useState<SkillKey | null>(null);
  const [seen, setSeen] = useState<string[]>([]);
  const patch = useCallback(
    (p: Partial<LibraryFilters>) => setFilters((f) => patchFilters(f, p)),
    [],
  );
  useEffect(
    () => () => {
      if (searchTimer.current) clearTimeout(searchTimer.current);
    },
    [],
  );
  const onSearch = (value: string) => {
    setSearchInput(value);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(
      () => patch({ search: value }),
      SEARCH_DEBOUNCE_MS,
    );
  };

  // The chosen skill is remembered per account.
  const storageKey = skillStorageKey(user?.id);
  useEffect(() => {
    let live = true;
    AsyncStorage.getItem(storageKey)
      .then((v) => live && setSkillState(resolveSkill(v, aiVoice)))
      .catch(() => live && setSkillState(null));
    return () => {
      live = false;
    };
  }, [storageKey, aiVoice]);
  const chooseSkill = (next: SkillKey | null) => {
    setSkillState(next);
    (next
      ? AsyncStorage.setItem(storageKey, next)
      : AsyncStorage.removeItem(storageKey)
    ).catch(() => undefined);
  };
  const activeSkill = resolveSkill(skill, aiVoice);

  const effective = user ? filters : sanitizeForGuest(filters);
  const q = useQuery({
    queryKey: ["listening", "sets", user?.id ?? null, effective],
    queryFn: () => service.sets({ ...filtersToParams(effective) }),
    enabled: allowed,
  });
  const summary = useQuery({
    queryKey: ["listening-summary", user?.id],
    queryFn: () => service.summary(),
    enabled: allowed && !!user,
  });
  const categories = useQuery({
    queryKey: ["listening-categories"],
    queryFn: () => service.categories(),
    enabled: allowed,
    staleTime: 5 * 60_000,
  });
  const tests = useQuery({
    queryKey: ["listening-tests"],
    queryFn: () => service.testsSummary(),
    enabled: allowed && filters.kind === "ets",
    staleTime: 5 * 60_000,
  });
  const reviewRow = useQuery({
    queryKey: ["listening", "review-row", user?.id],
    queryFn: () =>
      service.sets({
        page: 1,
        pageSize: 5,
        search: "",
        kind: "all",
        status: "review",
        sort: "recent",
      }),
    enabled: allowed && !!user,
  });
  const mix = useQuery({
    queryKey: ["listening-mix", seen.join(",")],
    queryFn: () => service.mixRandom(seen),
    enabled: allowed,
    placeholderData: keepPreviousData,
    staleTime: Infinity,
  });
  const categoryItems = useMemo(
    () => [
      { value: "all", label: "Tất cả chủ đề" },
      ...(categories.data?.categories || [])
        .filter((c) => c.id !== "all" && c.set_count > 0)
        .map((c) => ({ value: c.id, label: `${c.name} (${c.set_count})` })),
    ],
    [categories.data],
  );
  const testItems = useMemo(
    () => [
      { value: "all", label: "Mọi đề" },
      ...(tests.data?.tests || []).map((t) => ({
        value: String(t.testNumber),
        label: t.title,
      })),
    ],
    [tests.data],
  );
  if (!allowed) return <Detail title="Nghe & Shadowing" />;
  const resume = summary.data?.resume;
  const open = (s: ListeningSet) =>
    router.push({
      pathname: "/listening-lesson",
      params: { id: s.id, mode: lessonMode(s, activeSkill, aiVoice) },
    });
  const reviewSets = reviewRow.data?.sets || [];
  const mixSets = mix.data?.sets || [];
  const showRows = effective.page === 1 && !effective.search.trim();
  const skillItems = [
    { value: "auto", label: "Tự gợi ý" },
    ...availableSkills(aiVoice).map((k) => ({ value: k.key, label: k.label })),
  ];
  const goal = summary.data?.dailyGoal || 0;
  const todayPct = goal ? ((summary.data?.todayDone || 0) / goal) * 100 : 0;
  const totalPages = q.data?.totalPages || 1;
  return (
    <View style={{ flex: 1, backgroundColor: "white" }}>
      <Stack.Screen options={{ headerShown: false, statusBarStyle: "light" }} />
      <View
        style={{
          height: 210,
          paddingHorizontal: 20,
          paddingTop: 56,
          experimental_backgroundImage: `linear-gradient(to right, ${colors.hero}, ${tint.heroEnd})`,
          backgroundColor: colors.hero,
        }}
      >
        <HeaderBack label="Luyện tập" fallback="/(tabs)/practice" />
        <Text
          accessibilityRole="header"
          style={{
            marginTop: 6,
            fontFamily: fonts.bold,
            fontSize: 28,
            lineHeight: 36,
            color: "white",
          }}
        >
          Nghe & Shadowing
        </Text>
        <Text
          style={{
            marginTop: 6,
            fontFamily: fonts.regular,
            fontSize: 15,
            lineHeight: 20,
            color: "#DDE5F2",
          }}
        >
          Nghe rõ hơn, nói tự tin hơn
        </Text>
      </View>
      <FlatList
        style={{
          flex: 1,
          marginTop: -40,
          backgroundColor: "white",
          borderTopLeftRadius: radius.sheet,
          borderTopRightRadius: radius.sheet,
          borderCurve: "continuous",
          overflow: "hidden",
        }}
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: 20,
          paddingTop: 24,
          paddingBottom: 120,
          gap: 8,
        }}
        data={q.data?.sets || []}
        keyExtractor={(s) => s.id}
        ListHeaderComponent={
          <View style={{ gap: 20, marginBottom: 8 }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
                padding: 14,
                borderRadius: radius.lg,
                borderCurve: "continuous",
                backgroundColor: colors.blue,
              }}
            >
              <View style={{ flex: 1, gap: 8 }}>
                <Text
                  style={{
                    fontFamily: fonts.bold,
                    fontSize: 17,
                    lineHeight: 24,
                    color: colors.navy,
                  }}
                >
                  {summary.data
                    ? `Hôm nay: ${summary.data.todayDone}/${summary.data.dailyGoal} câu`
                    : "Luyện từng câu mỗi ngày"}
                </Text>
                {summary.data ? (
                  <>
                    <ProgressBar value={todayPct} />
                    <Text
                      style={{
                        fontFamily: fonts.regular,
                        fontSize: 13,
                        color: colors.textSecondary,
                      }}
                    >
                      Chuỗi {summary.data.streakDays} ngày liên tiếp
                    </Text>
                  </>
                ) : (
                  <Text
                    style={{
                      fontFamily: fonts.regular,
                      fontSize: 14,
                      lineHeight: 20,
                      color: colors.textSecondary,
                    }}
                  >
                    Đăng nhập để lưu tiến độ và chuỗi ngày học.
                  </Text>
                )}
              </View>
              <Image
                source={require("../../assets/brand/listening-fox.png")}
                style={{ width: 64, height: 76 }}
                contentFit="contain"
              />
            </View>
            {resume && (
              <View style={{ gap: 8 }}>
                <Text style={sectionTitle}>Học tiếp</Text>
                <LessonCard
                  set={
                    {
                      id: resume.setId,
                      title: resume.title,
                      coverImage: resume.coverImage,
                      categoryName: "",
                      sentenceCount: resume.total,
                      completionRate: resume.rate,
                      progressStatus: "in_progress",
                    } as unknown as ListeningSet
                  }
                  meta={`${LESSON_MODES[parseLessonMode(resume.mode)].label} · Câu ${Math.min(resume.total, resume.sentenceIndex + 1)}/${resume.total}`}
                  signedIn
                  onPress={() =>
                    router.push({
                      pathname: "/listening-lesson",
                      params: {
                        id: resume.setId,
                        mode: resume.mode,
                        sentence: String(resume.sentenceIndex),
                      },
                    })
                  }
                />
              </View>
            )}
            <View style={{ gap: 10 }}>
              <Text style={sectionTitle}>Bạn muốn luyện gì?</Text>
              <ChipScroller
                label=""
                items={skillItems}
                value={activeSkill ?? "auto"}
                onChange={(v) =>
                  chooseSkill(v === "auto" ? null : (v as SkillKey))
                }
              />
              {user && (
                <ActionRow>
                  <ActionButton
                    title="Ghi chú của tôi"
                    icon={NotebookPen}
                    onPress={() => router.push("/listening-notes")}
                  />
                </ActionRow>
              )}
            </View>
            {user && showRows && reviewSets.length > 0 && (
              <View style={{ gap: 8 }}>
                <Text style={sectionTitle}>Cần ôn</Text>
                {reviewSets.map((s) => (
                  <LessonCard
                    key={s.id}
                    set={s}
                    meta={`${reviewLabel(s)} · ${s.categoryName}`}
                    onPress={() => open(s)}
                  />
                ))}
              </View>
            )}
            {showRows && mixSets.length > 0 && (
              <View style={{ gap: 8 }}>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <Text style={sectionTitle}>Gợi ý cho bạn</Text>
                  <ActionButton
                    title={mix.isFetching ? "Đang đổi…" : "Đổi bài"}
                    icon={RefreshCw}
                    variant="ghost"
                    disabled={mix.isFetching}
                    onPress={() =>
                      setSeen((old) =>
                        nextExclude(
                          old,
                          mixSets.map((m) => m.id),
                        ),
                      )
                    }
                  />
                </View>
                {mixSets.map((s) => (
                  <LessonCard key={s.id} set={s} onPress={() => open(s)} />
                ))}
              </View>
            )}
            <View style={{ gap: 10 }}>
              <Text style={sectionTitle}>Tất cả bài nghe</Text>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <SearchBox
                  style={{ flex: 1 }}
                  accessibilityLabel="Tìm bài nghe"
                  placeholder="Tìm bài nghe"
                  value={searchInput}
                  onChangeText={onSearch}
                />
                <SelectField
                  label="Loại bài"
                  value={filters.kind}
                  options={kindItems}
                  onChange={(v) => patch({ kind: v })}
                />
              </View>
              <ActionRow>
                {filters.kind === "ets" && (
                  <SelectField
                    label="Part"
                    value={filters.part}
                    options={partItems}
                    onChange={(v) => patch({ part: v })}
                  />
                )}
                {filters.kind === "ets" && testItems.length > 1 && (
                  <SelectField
                    label="Đề thi"
                    value={filters.test == null ? "all" : String(filters.test)}
                    options={testItems}
                    onChange={(v) =>
                      patch({ test: v === "all" ? null : Number(v) })
                    }
                  />
                )}
                {categoryItems.length > 1 && (
                  <SelectField
                    label="Chủ đề"
                    value={filters.category}
                    options={categoryItems}
                    onChange={(v) => patch({ category: v })}
                  />
                )}
                {user && (
                  <SelectField
                    label="Trạng thái"
                    value={filters.status}
                    options={statusItems}
                    onChange={(v) => patch({ status: v })}
                  />
                )}
                <SelectField
                  label="Sắp xếp"
                  value={filters.sort}
                  options={sortItems}
                  onChange={(v) => patch({ sort: v })}
                />
              </ActionRow>
            </View>
          </View>
        }
        ListEmptyComponent={
          q.isPending ? (
            <BoneyardSkeleton />
          ) : q.error ? (
            <ErrorState error={q.error} onRetry={() => q.refetch()} />
          ) : (
            <Copy muted>Chưa có bài nghe phù hợp.</Copy>
          )
        }
        renderItem={({ item: s }) => (
          <LessonCard set={s} signedIn={!!user} onPress={() => open(s)} />
        )}
        ListFooterComponent={
          q.data && totalPages > 1 ? (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                marginTop: 8,
              }}
            >
              <ActionButton
                title="Trước"
                icon={ChevronLeft}
                disabled={effective.page <= 1}
                onPress={() => patch({ page: effective.page - 1 })}
              />
              <Text
                style={{
                  fontFamily: fonts.medium,
                  fontSize: 14,
                  color: colors.textSecondary,
                  fontVariant: ["tabular-nums"],
                }}
              >
                Trang {effective.page}/{totalPages}
              </Text>
              <ActionButton
                title="Sau"
                disabled={effective.page >= totalPages}
                onPress={() => patch({ page: effective.page + 1 })}
              />
            </View>
          ) : undefined
        }
      />
    </View>
  );
}
const sectionTitle = {
  fontFamily: fonts.bold,
  fontSize: 18,
  lineHeight: 26,
  color: colors.navy,
} as const;
