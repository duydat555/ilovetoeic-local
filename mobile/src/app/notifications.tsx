import React, { useCallback, useState } from "react";
import { Alert, Text, View } from "react-native";
import Animated from "react-native-reanimated";
import {
  PressableScale as Pressable,
  useListEnter,
} from "../components/motion";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useFocusEffect } from "expo-router";
import {
  CircleAlert,
  CircleCheck,
  Info,
  PartyPopper,
} from "lucide-react-native";
import type { NotificationItem } from "../../../packages/shared/src/types";
import { json } from "../components/detail";
import { Chip, PageScreen, StateBlock } from "../components/sheet-ui";
import { tint, UNREAD_KEY } from "../components/dash";
import { api, errorMessage } from "../core/api";
import { useSession } from "../core/session";
import { colors, fonts } from "../core/theme";
import { openScreen } from "../features/navigation";

const tone = (type: NotificationItem["type"]) => {
  switch (type) {
    case "reminder":
      return { Icon: CircleAlert, bg: tint.yellowSoft, fg: "#8A6100" };
    case "achievement":
      return { Icon: CircleCheck, bg: tint.green, fg: colors.green };
    case "homework":
      return { Icon: PartyPopper, bg: tint.slate, fg: colors.navy };
    default:
      return { Icon: Info, bg: tint.blue, fg: colors.navy };
  }
};

type NotificationsData = { data: NotificationItem[]; unreadCount: number };
type Change =
  | { kind: "read"; id: string }
  | { kind: "read-all" }
  | { kind: "delete"; id: string };
const request = (c: Change) =>
  c.kind === "read-all"
    ? api("/notifications/read-all", json("POST"))
    : c.kind === "read"
      ? api(`/notifications/${c.id}/read`, json("PATCH"))
      : api(`/notifications/${c.id}`, json("DELETE"));
/** Local result of a change, applied before the server answers. */
const applyChange = (d: NotificationsData, c: Change): NotificationsData => {
  if (c.kind === "read-all")
    return { data: d.data.map((n) => ({ ...n, read: true })), unreadCount: 0 };
  const target = d.data.find((n) => n.id === c.id);
  const wasUnread = !!target && !target.read;
  return {
    data:
      c.kind === "read"
        ? d.data.map((n) => (n.id === c.id ? { ...n, read: true } : n))
        : d.data.filter((n) => n.id !== c.id),
    unreadCount: Math.max(0, d.unreadCount - (wasUnread ? 1 : 0)),
  };
};

/** Figma O-26 / a / b / c: notifications by type (info, attention, good news, event). */
export default function Notifications() {
  const { user } = useSession();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const key = ["notifications", user?.id];
  const q = useQuery({
    queryKey: key,
    queryFn: () => api<NotificationsData>("/notifications?limit=100"),
    enabled: !!user,
  });
  const refetch = q.refetch;
  useFocusEffect(
    useCallback(() => {
      if (user) void refetch();
    }, [user, refetch]),
  );
  const syncBadge = (count: number) =>
    queryClient.setQueryData([UNREAD_KEY, user?.id], { unreadCount: count });
  const action = useMutation({
    mutationFn: request,
    onMutate: async (change: Change) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<NotificationsData>(key);
      if (previous) {
        const next = applyChange(previous, change);
        queryClient.setQueryData(key, next);
        syncBadge(next.unreadCount);
      }
      return { previous };
    },
    onError: (e, _change, context) => {
      if (context?.previous) {
        queryClient.setQueryData(key, context.previous);
        syncBadge(context.previous.unreadCount);
      }
      Alert.alert("Chưa thể cập nhật", errorMessage(e));
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: key });
      void queryClient.invalidateQueries({ queryKey: [UNREAD_KEY] });
    },
  });
  const unread = q.data?.unreadCount ?? 0;
  const all = q.data?.data ?? [];
  const shown = filter === "unread" ? all.filter((n) => !n.read) : all;
  return (
    <PageScreen
      title="Thông báo"
      subtitle={unread ? `${unread} chưa đọc` : "Bạn đã xem hết thông báo"}
    >
      {!user && (
        <StateBlock kind="empty" message="Đăng nhập để xem thông báo." />
      )}
      {q.isPending && !!user && <StateBlock kind="loading" />}
      {q.isError && (
        <StateBlock
          kind="error"
          message={errorMessage(q.error)}
          onRetry={() => q.refetch()}
        />
      )}
      {q.isSuccess && (
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Chip
            label="Tất cả"
            selected={filter === "all"}
            onPress={() => setFilter("all")}
          />
          <Chip
            label={`Chưa đọc (${unread})`}
            selected={filter === "unread"}
            onPress={() => setFilter("unread")}
          />
        </View>
      )}
      {q.isSuccess && unread > 0 && (
        <Pressable
          accessibilityRole="button"
          onPress={() => action.mutate({ kind: "read-all" })}
          style={{
            alignSelf: "flex-end",
            minHeight: 44,
            justifyContent: "center",
          }}
        >
          <Text
            style={{
              fontFamily: fonts.medium,
              fontSize: 15,
              color: colors.navy,
            }}
          >
            Đánh dấu tất cả đã đọc
          </Text>
        </Pressable>
      )}
      {q.isSuccess && shown.length === 0 && (
        <StateBlock
          kind="empty"
          message={
            filter === "unread"
              ? "Không còn thông báo chưa đọc."
              : "Chưa có thông báo. Thông báo về bài tập và tiến độ học sẽ xuất hiện tại đây."
          }
        />
      )}
      <View style={{ gap: 12 }}>
        {shown.map((n, i) => (
          <Card
            key={n.id}
            n={n}
            index={i}
            onRead={() => action.mutate({ kind: "read", id: n.id })}
            onDelete={() => action.mutate({ kind: "delete", id: n.id })}
          />
        ))}
      </View>
    </PageScreen>
  );
}

function Card({
  n,
  index,
  onRead,
  onDelete,
}: {
  n: NotificationItem;
  index: number;
  onRead: () => void;
  onDelete: () => void;
}) {
  const t = tone(n.type);
  const motionProps = useListEnter(index);
  return (
    <Animated.View
      {...motionProps}
      style={{
        padding: 16,
        gap: 10,
        borderRadius: 20,
        borderCurve: "continuous",
        backgroundColor: t.bg,
        opacity: n.read ? 0.72 : 1,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <t.Icon color={t.fg} size={22} />
        <Text
          style={{
            flex: 1,
            fontFamily: fonts.medium,
            fontSize: 17,
            lineHeight: 22,
            color: colors.navy,
          }}
        >
          {n.title}
        </Text>
        {!n.read && (
          <View
            accessibilityLabel="Chưa đọc"
            style={{
              width: 10,
              height: 10,
              borderRadius: 5,
              backgroundColor: colors.navy,
            }}
          />
        )}
      </View>
      <Text
        style={{
          fontFamily: fonts.regular,
          fontSize: 15,
          lineHeight: 22,
          color: colors.navy,
        }}
      >
        {n.message}
      </Text>
      <Text
        style={{
          fontFamily: fonts.regular,
          fontSize: 13,
          color: colors.textSecondary,
        }}
      >
        {new Date(n.createdAt).toLocaleString("vi-VN")}
      </Text>
      <View style={{ flexDirection: "row", gap: 18, flexWrap: "wrap" }}>
        {n.actionUrl && (
          <Act
            label="Xem nội dung"
            onPress={() => {
              if (!n.read) onRead();
              openScreen(n.actionUrl!);
            }}
          />
        )}
        {!n.read && <Act label="Đã đọc" onPress={onRead} />}
        <Act label="Xóa" danger onPress={onDelete} />
      </View>
    </Animated.View>
  );
}

function Act({
  label,
  onPress,
  danger,
}: {
  label: string;
  onPress: () => void;
  danger?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      hitSlop={4}
      style={{ minHeight: 44, justifyContent: "center" }}
    >
      <Text
        style={{
          fontFamily: fonts.medium,
          fontSize: 15,
          color: danger ? colors.red : colors.navy,
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}
