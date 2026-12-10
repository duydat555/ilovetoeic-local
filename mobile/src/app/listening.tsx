import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { FlatList, View } from "react-native";
import { Image } from "expo-image";
import { router, Stack } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useFeatureFlags } from "../core/features";
import { useSession } from "../core/session";
import { colors } from "../core/theme";
import { Detail, Field, Chips } from "../components/detail";
import {
  BoneyardSkeleton,
  ErrorState,
  Card,
  Title,
  Copy,
  Button,
} from "../components/ui";
import {
  ChipScroller,
  SetCard,
  SetRow,
  Cover,
  coverOf,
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
      { value: null as number | null, label: "Mọi đề" },
      ...(tests.data?.tests || []).map((t) => ({
        value: t.testNumber as number | null,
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
  return (
    <>
      <Stack.Screen options={{ title: "Nghe & Shadowing" }} />
      <FlatList
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 20, paddingBottom: 60, gap: 16 }}
        data={q.data?.sets || []}
        keyExtractor={(s) => s.id}
        ListHeaderComponent={
          <View style={{ gap: 20 }}>
            <Card
              color={colors.blue}
              style={{ flexDirection: "row", alignItems: "center" }}
            >
              <View style={{ flex: 1, gap: 8 }}>
                <Title small>Nghe rõ hơn. Nói tự tin hơn.</Title>
                <Copy muted>
                  {summary.data
                    ? `Hôm nay: ${summary.data.todayDone}/${summary.data.dailyGoal} câu · Chuỗi ${summary.data.streakDays} ngày`
                    : "Luyện từng câu, tiến bộ từng ngày."}
                </Copy>
              </View>
              <Image
                source={require("../../assets/brand/listening-fox.png")}
                style={{ width: 135, height: 160 }}
                contentFit="contain"
              />
            </Card>
            {resume && (
              <Card
                style={{ gap: 10 }}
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
              >
                <Copy muted>Học tiếp</Copy>
                <Cover uri={coverOf(resume.coverImage)} />
                <Title small>{resume.title}</Title>
                <Copy muted>
                  {LESSON_MODES[parseLessonMode(resume.mode)].label} · Câu{" "}
                  {Math.min(resume.total, resume.sentenceIndex + 1)}/
                  {resume.total} · {Math.round(resume.rate || 0)}%
                </Copy>
              </Card>
            )}
            {user && (
              <Button
                title="Ghi chú của tôi"
                secondary
                onPress={() => router.push("/listening-notes")}
              />
            )}
            <View style={{ gap: 8 }}>
              <Copy muted>Kỹ năng muốn luyện</Copy>
              <Chips
                items={skillItems}
                value={activeSkill ?? "auto"}
                onChange={(v) =>
                  chooseSkill(v === "auto" ? null : (v as SkillKey))
                }
              />
            </View>
            {user && showRows && reviewSets.length > 0 && (
              <View style={{ gap: 10 }}>
                <Title small>Cần ôn</Title>
                {reviewSets.map((s) => (
                  <SetRow
                    key={s.id}
                    set={s}
                    detail={`${reviewLabel(s)} · ${s.categoryName}`}
                    onPress={() => open(s)}
                  />
                ))}
              </View>
            )}
            {showRows && mixSets.length > 0 && (
              <View style={{ gap: 10 }}>
                <Title small>Bài nghe ngẫu nhiên</Title>
                {mixSets.map((s) => (
                  <SetRow key={s.id} set={s} onPress={() => open(s)} />
                ))}
                <Button
                  title={mix.isFetching ? "Đang đổi bài…" : "Đổi bài khác"}
                  secondary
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
            )}
            <Field
              label="Tìm bài nghe"
              value={searchInput}
              onChangeText={onSearch}
              autoCorrect={false}
            />
            <Chips
              items={[
                { value: "all", label: "Tất cả" },
                { value: "ets", label: "TOEIC" },
                { value: "podcast", label: "Podcast" },
                { value: "video", label: "Video" },
              ]}
              value={filters.kind}
              onChange={(v) => patch({ kind: v as LibraryFilters["kind"] })}
            />
            {filters.kind === "ets" && (
              <>
                <Chips
                  items={partItems}
                  value={filters.part}
                  onChange={(v) => patch({ part: v })}
                />
                {testItems.length > 1 && (
                  <ChipScroller
                    label="Đề thi"
                    items={testItems}
                    value={filters.test}
                    onChange={(v) => patch({ test: v })}
                  />
                )}
              </>
            )}
            {categoryItems.length > 1 && (
              <ChipScroller
                label="Chủ đề"
                items={categoryItems}
                value={filters.category}
                onChange={(v) => patch({ category: v })}
              />
            )}
            {user && (
              <Chips
                items={statusItems}
                value={filters.status}
                onChange={(v) => patch({ status: v })}
              />
            )}
            <Chips
              items={sortItems}
              value={filters.sort}
              onChange={(v) => patch({ sort: v })}
            />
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
          <SetCard set={s} signedIn={!!user} onPress={() => open(s)} />
        )}
        ListFooterComponent={
          q.data ? (
            <View style={{ gap: 12 }}>
              <Copy muted>
                Trang {effective.page}/{q.data.totalPages || 1}
              </Copy>
              <View style={{ flexDirection: "row", gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Button
                    title="Trang trước"
                    secondary
                    disabled={effective.page <= 1}
                    onPress={() => patch({ page: effective.page - 1 })}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Button
                    title="Trang tiếp"
                    disabled={effective.page >= (q.data.totalPages || 1)}
                    onPress={() => patch({ page: effective.page + 1 })}
                  />
                </View>
              </View>
            </View>
          ) : undefined
        }
      />
    </>
  );
}
