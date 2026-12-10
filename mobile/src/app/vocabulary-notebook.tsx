import React, { useMemo, useState } from "react";
import { Alert, FlatList, View } from "react-native";
import { Stack, router, useLocalSearchParams } from "expo-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { BookOpen, FolderOpen } from "lucide-react-native";
import { TabScreen, ListGroup } from "../components/dash";
import { Field } from "../components/detail";
import { Segmented, PickRow, StateBlock } from "../components/sheet-ui";
import { PrimaryButton, TextButton } from "../components/figma-ui";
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
              <TextButton
                title="Quay lại"
                onPress={() =>
                  router.canGoBack()
                    ? router.back()
                    : router.replace("/(tabs)/vocabulary")
                }
              />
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
                      <Field
                        label="Tìm trong sổ tay"
                        value={search}
                        onChangeText={setSearch}
                        placeholder="Từ tiếng Anh hoặc nghĩa"
                      />
                      <Segmented
                        options={[
                          { key: "all", label: "Tất cả" },
                          { key: "review", label: "Cần ôn" },
                          { key: "known", label: "Đã nhớ" },
                        ]}
                        value={filter}
                        onChange={setFilter}
                      />
                      <Copy small muted>
                        {visible.length} từ
                      </Copy>
                      {selecting ? (
                        <>
                          <Copy>
                            Đã chọn {chosen.length} từ. Chạm vào từ để chọn hoặc
                            bỏ chọn.
                          </Copy>
                          <TextButton
                            title="Chọn tất cả từ đang hiển thị"
                            disabled={deleting || !visible.length}
                            onPress={() =>
                              setSelected(new Set(visible.map((w) => w.id)))
                            }
                          />
                          {!!deleteError && <Copy>{deleteError}</Copy>}
                          <PrimaryButton
                            title={`Xóa ${chosen.length} từ đã chọn`}
                            loading={deleting}
                            disabled={!chosen.length}
                            onPress={confirmDelete}
                          />
                          <TextButton
                            title="Thoát chế độ chọn"
                            disabled={deleting}
                            onPress={stopSelecting}
                          />
                        </>
                      ) : (
                        <TextButton
                          title="Chọn nhiều từ"
                          disabled={!visible.length}
                          onPress={() => setSelecting(true)}
                        />
                      )}
                      <PrimaryButton
                        title="Ôn chủ đề này"
                        disabled={!words.length}
                        onPress={() =>
                          router.push({
                            pathname: "/vocabulary-study",
                            params: { topicId: topic?.id || "" },
                          })
                        }
                      />
                      {topic ? (
                        <>
                          <TextButton
                            title="Sửa chủ đề"
                            onPress={() =>
                              router.push({
                                pathname: "/vocabulary-topic",
                                params: { id: topic.id },
                              })
                            }
                          />
                          <TextButton
                            title={
                              remove.isPending ? "Đang xóa…" : "Xóa chủ đề"
                            }
                            onPress={() => {
                              if (!remove.isPending)
                                Alert.alert(
                                  "Xóa chủ đề?",
                                  "Các từ vẫn được giữ trong Sổ tay.",
                                  [
                                    { text: "Giữ lại", style: "cancel" },
                                    {
                                      text: "Xóa chủ đề",
                                      style: "destructive",
                                      onPress: () => remove.mutate(),
                                    },
                                  ],
                                );
                            }}
                          />
                          {remove.error && (
                            <Copy>{errorMessage(remove.error)}</Copy>
                          )}
                        </>
                      ) : (
                        <TextButton
                          title="Thêm từ mới"
                          onPress={() => router.push("/word")}
                        />
                      )}
                      <TextButton
                        title="Thêm nhiều từ"
                        onPress={() =>
                          router.push({
                            pathname: "/vocabulary-bulk-add",
                            params: topic ? { topicId: topic.id } : {},
                          })
                        }
                      />
                    </>
                  ) : (
                    <>
                      <PrimaryButton
                        title="Tạo chủ đề"
                        onPress={() => router.push("/vocabulary-topic")}
                      />
                      <ListGroup
                        items={(topics.data ?? []).map((t) => ({
                          icon: FolderOpen,
                          title: t.name,
                          detail: `${topicWords(t, q.data ?? []).length} từ · ${t.description || "Chủ đề cá nhân"}`,
                          onPress: () =>
                            router.push({
                              pathname: "/vocabulary-notebook",
                              params: { topicId: t.id },
                            }),
                        }))}
                      />
                      {!topics.data?.length && (
                        <StateBlock
                          kind="empty"
                          message="Tạo chủ đề đầu tiên để sắp xếp từ của bạn."
                        />
                      )}
                      <ListGroup
                        items={[
                          {
                            icon: BookOpen,
                            title: "Thư viện từ vựng",
                            detail: "Khám phá bộ từ có sẵn",
                            onPress: () => router.push("/vocabulary-library"),
                          },
                        ]}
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
