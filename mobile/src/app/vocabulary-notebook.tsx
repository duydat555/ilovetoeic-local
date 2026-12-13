import React, { useMemo, useState } from "react";
import { Alert, FlatList, Text, View } from "react-native";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  FolderOpen,
  ListChecks,
  ListPlus,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react-native";
import { TabScreen } from "../components/dash";
import {
  ActionButton,
  ActionMenu,
  ActionRow,
  SearchBox,
  SelectField,
} from "../components/actions";
import { Segmented, PickRow, StateBlock } from "../components/sheet-ui";
import { GrammarCard } from "../components/grammar-cards";
import { PrimaryButton } from "../components/figma-ui";
import { colors, fonts } from "../core/theme";
import { Copy, ErrorState, BoneyardSkeleton } from "../components/ui";
import {
  BATCH_DELETE_LIMIT,
  deleteWordsBatch,
  getWords,
  type SavedWord,
} from "../services/vocabulary";
import { chunk } from "../features/vocabulary-games";
import {
  getTopics,
  topicWords,
  deleteTopic,
} from "../services/vocabulary-topics";
import { useSession } from "../core/session";
import { useFeatureFlags } from "../core/features";
import { errorMessage } from "../core/api";
export default function Notebook() {
  const params = useLocalSearchParams<{ view?: string; topicId?: string }>();
  const { user } = useSession();
  const flags = useFeatureFlags();
  const cache = useQueryClient();
  const [view, setView] = useState(
    params.view === "topics" ? "topics" : "words",
  );
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const enabled = !!user && flags.allowed("vocabulary");
  const q = useQuery({
    queryKey: ["vocabulary", user?.id],
    queryFn: getWords,
    enabled,
  });
  const topics = useQuery({
    queryKey: ["vocabulary-topics", user?.id],
    queryFn: getTopics,
    enabled,
  });
  const topic = topics.data?.find((t) => t.id === params.topicId);
  const words = useMemo(
    () =>
      params.topicId
        ? topic
          ? topicWords(topic, q.data ?? [])
          : []
        : (q.data ?? []),
    [params.topicId, topic, q.data],
  );
  const visible = words.filter(
    (w) =>
      (filter === "all" ||
        (filter === "known" ? w.remembered : !w.remembered)) &&
      `${w.word} ${w.meaningVi}`
        .toLocaleLowerCase("vi")
        .includes(search.toLocaleLowerCase("vi")),
  );
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  // Only words that are still visible count, so a filter never hides a deletion.
  const chosen = visible.filter((w) => selected.has(w.id));
  const toggleWord = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const stopSelecting = () => {
    setSelecting(false);
    setSelected(new Set());
    setDeleteError("");
  };
  const deleteChosen = async () => {
    if (deleting || !chosen.length) return;
    setDeleting(true);
    setDeleteError("");
    const removed = new Set<string>();
    try {
      for (const group of chunk(
        chosen.map((w) => w.id),
        BATCH_DELETE_LIMIT,
      )) {
        await deleteWordsBatch(group);
        group.forEach((id) => removed.add(id));
      }
      stopSelecting();
    } catch (e) {
      // Words that were deleted leave the selection; the rest stay selected to retry.
      setSelected(
        (prev) => new Set([...prev].filter((id) => !removed.has(id))),
      );
      setDeleteError(errorMessage(e));
    } finally {
      if (removed.size) {
        cache.setQueryData<SavedWord[]>(["vocabulary", user?.id], (prev) =>
          prev?.filter((w) => !removed.has(w.id)),
        );
        void cache.invalidateQueries({ queryKey: ["vocabulary", user?.id] });
        void cache.invalidateQueries({
          queryKey: ["vocabulary-topics", user?.id],
        });
      }
      setDeleting(false);
    }
  };
  const confirmDelete = () => {
    if (!chosen.length || deleting) return;
    Alert.alert(
      `Xóa ${chosen.length} từ?`,
      "Các từ này sẽ bị xóa khỏi Sổ tay và không thể khôi phục.",
      [
        { text: "Giữ lại", style: "cancel" },
        {
          text: "Xóa từ",
          style: "destructive",
          onPress: () => void deleteChosen(),
        },
      ],
    );
  };
  const remove = useMutation({
    mutationFn: () => deleteTopic(topic!.id),
    onSuccess: async () => {
      await cache.invalidateQueries({
        queryKey: ["vocabulary-topics", user?.id],
      });
      await cache.invalidateQueries({ queryKey: ["vocabulary", user?.id] });
      router.back();
    },
  });
  const failure = q.error || topics.error;
  return (
    <>
      <Stack.Screen options={{ headerShown: false, statusBarStyle: "light" }} />
      <TabScreen
        scroll={false}
        title={topic?.name || "Sổ tay"}
        subtitle="Không gian từ vựng của bạn"
        avatarUri={user?.avatar}
        back="Từ vựng"
      >
        <FlatList
          keyboardShouldPersistTaps="handled"
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={{
            paddingHorizontal: 20,
            paddingBottom: 70,
            gap: 8,
          }}
          data={
            enabled &&
            q.isSuccess &&
            topics.isSuccess &&
            !failure &&
            view === "words"
              ? visible
              : []
          }
          keyExtractor={(w) => w.id}
          extraData={[selecting, selected]}
          renderItem={({ item }) => (
            <PickRow
              title={item.word}
              note={`${item.meaningVi}${item.remembered ? " · Đã nhớ" : ""}`}
              selected={selecting && selected.has(item.id)}
              onPress={() =>
                selecting
                  ? toggleWord(item.id)
                  : router.push({ pathname: "/word", params: { id: item.id } })
              }
            />
          )}
          ListHeaderComponent={
            <View style={{ gap: 14 }}>
              {!user ? (
                <PrimaryButton
                  title="Đăng nhập để mở sổ tay"
                  onPress={() => router.push("/login")}
                />
              ) : flags.loading ? (
                <BoneyardSkeleton />
              ) : flags.error ? (
                <ErrorState
                  error={flags.error}
                  onRetry={() => void flags.refetch()}
                />
              ) : !enabled ? (
                <Copy muted>Từ vựng chưa được mở cho tài khoản này.</Copy>
              ) : q.isPending || topics.isPending ? (
                <BoneyardSkeleton />
              ) : failure ? (
                <ErrorState
                  error={failure}
                  onRetry={() => {
                    void q.refetch();
                    void topics.refetch();
                  }}
                />
              ) : params.topicId && !topic ? (
                <StateBlock kind="empty" message="Chủ đề không còn tồn tại." />
              ) : (
                <>
                  {!params.topicId && (
                    <Segmented
                      options={[
                        { key: "words", label: "Sổ tay" },
                        { key: "topics", label: "Chủ đề cá nhân" },
                      ]}
                      value={view}
                      onChange={setView}
                    />
                  )}
                  {view === "words" ? (
                    <>
                      <View style={{ flexDirection: "row", gap: 8 }}>
                        <SearchBox
                          style={{ flex: 1 }}
                          accessibilityLabel="Tìm trong sổ tay"
                          value={search}
                          onChangeText={setSearch}
                          placeholder="Từ tiếng Anh hoặc nghĩa"
                        />
                        <SelectField
                          label="Lọc từ"
                          value={filter}
                          options={[
                            { value: "all", label: "Tất cả" },
                            { value: "review", label: "Cần ôn" },
                            { value: "known", label: "Đã nhớ" },
                          ]}
                          onChange={setFilter}
                        />
                      </View>
                      {selecting ? (
                        <>
                          <ActionRow justify="space-between">
                            <Copy>
                              Đã chọn {chosen.length}/{visible.length} từ
                            </Copy>
                            <ActionRow>
                              <ActionButton
                                title="Chọn hết"
                                disabled={deleting || !visible.length}
                                onPress={() =>
                                  setSelected(new Set(visible.map((w) => w.id)))
                                }
                              />
                              <ActionButton
                                title={deleting ? "Đang xóa…" : "Xóa"}
                                icon={Trash2}
                                variant="danger"
                                accessibilityLabel={`Xóa ${chosen.length} từ đã chọn`}
                                disabled={deleting || !chosen.length}
                                onPress={confirmDelete}
                              />
                              <ActionButton
                                title="Xong"
                                variant="ghost"
                                accessibilityLabel="Thoát chế độ chọn"
                                disabled={deleting}
                                onPress={stopSelecting}
                              />
                            </ActionRow>
                          </ActionRow>
                          {!!deleteError && <Copy>{deleteError}</Copy>}
                        </>
                      ) : (
                        <ActionRow justify="space-between">
                          <Copy small muted>
                            {visible.length} từ
                          </Copy>
                          <ActionRow>
                            <ActionButton
                              title="Ôn tập"
                              icon={BookOpen}
                              variant="primary"
                              accessibilityLabel="Ôn chủ đề này"
                              disabled={!words.length}
                              onPress={() =>
                                router.push({
                                  pathname: "/vocabulary-study",
                                  params: { topicId: topic?.id || "" },
                                })
                              }
                            />
                            <ActionMenu
                              kind="add"
                              accessibilityLabel="Thêm từ"
                              items={[
                                ...(topic
                                  ? []
                                  : [
                                      {
                                        label: "Thêm từ mới",
                                        icon: Plus,
                                        onPress: () => router.push("/word"),
                                      },
                                    ]),
                                {
                                  label: "Thêm nhiều từ",
                                  icon: ListPlus,
                                  onPress: () =>
                                    router.push({
                                      pathname: "/vocabulary-bulk-add",
                                      params: topic
                                        ? { topicId: topic.id }
                                        : {},
                                    }),
                                },
                              ]}
                            />
                            <ActionMenu
                              accessibilityLabel="Thao tác khác"
                              items={[
                                {
                                  label: "Chọn nhiều từ",
                                  icon: ListChecks,
                                  disabled: !visible.length,
                                  onPress: () => setSelecting(true),
                                },
                                ...(topic
                                  ? [
                                      {
                                        label: "Sửa chủ đề",
                                        icon: Pencil,
                                        onPress: () =>
                                          router.push({
                                            pathname: "/vocabulary-topic",
                                            params: { id: topic.id },
                                          }),
                                      },
                                      {
                                        label: remove.isPending
                                          ? "Đang xóa…"
                                          : "Xóa chủ đề",
                                        icon: Trash2,
                                        destructive: true,
                                        onPress: () => {
                                          if (!remove.isPending)
                                            Alert.alert(
                                              "Xóa chủ đề?",
                                              "Các từ vẫn được giữ trong Sổ tay.",
                                              [
                                                {
                                                  text: "Giữ lại",
                                                  style: "cancel",
                                                },
                                                {
                                                  text: "Xóa chủ đề",
                                                  style: "destructive",
                                                  onPress: () =>
                                                    remove.mutate(),
                                                },
                                              ],
                                            );
                                        },
                                      },
                                    ]
                                  : []),
                              ]}
                            />
                          </ActionRow>
                        </ActionRow>
                      )}
                      {remove.error && (
                        <Copy>{errorMessage(remove.error)}</Copy>
                      )}
                    </>
                  ) : (
                    <>
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                        }}
                      >
                        <Text
                          style={{
                            fontFamily: fonts.bold,
                            fontSize: 18,
                            lineHeight: 26,
                            color: colors.navy,
                          }}
                        >
                          {topics.data?.length
                            ? `${topics.data.length} chủ đề của bạn`
                            : "Chủ đề của bạn"}
                        </Text>
                        <ActionButton
                          title="Tạo chủ đề"
                          icon={Plus}
                          variant="primary"
                          onPress={() => router.push("/vocabulary-topic")}
                        />
                      </View>
                      <View style={{ gap: 8 }}>
                        {(topics.data ?? []).map((t, i) => (
                          <GrammarCard
                            key={t.id}
                            index={i}
                            icon={FolderOpen}
                            title={t.name}
                            note={t.description || undefined}
                            count={`${topicWords(t, q.data ?? []).length} từ`}
                            onPress={() =>
                              router.push({
                                pathname: "/vocabulary-notebook",
                                params: { topicId: t.id },
                              })
                            }
                          />
                        ))}
                      </View>
                      {!topics.data?.length && (
                        <StateBlock
                          kind="empty"
                          message="Tạo chủ đề đầu tiên để sắp xếp từ của bạn."
                        />
                      )}
                      <GrammarCard
                        icon={BookOpen}
                        title="Thư viện từ vựng"
                        note="Khám phá bộ từ có sẵn"
                        onPress={() => router.push("/vocabulary-library")}
                      />
                    </>
                  )}
                </>
              )}
            </View>
          }
          ListEmptyComponent={
            enabled &&
            view === "words" &&
            q.isSuccess &&
            topics.isSuccess &&
            !failure ? (
              <View style={{ paddingVertical: 20 }}>
                <StateBlock
                  kind="empty"
                  message={
                    search
                      ? "Không có từ phù hợp."
                      : "Chưa có từ trong bộ lọc này."
                  }
                />
              </View>
            ) : undefined
          }
        />
      </TabScreen>
    </>
  );
}
