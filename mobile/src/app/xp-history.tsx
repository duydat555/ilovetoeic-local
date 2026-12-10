import React from "react";
import { Text, View } from "react-native";
import { PressableScale as Pressable } from "../components/motion";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { SheetBody, StateBlock } from "../components/sheet-ui";
import { colors, fonts } from "../core/theme";
import { useSession } from "../core/session";
import { gamificationService } from "../services/progress";

/** Figma O-09 / O-09a: XP history sheet. */
export default function XpHistory() {
  const { user } = useSession();
  const level = useQuery({
    queryKey: ["level", user?.id],
    queryFn: gamificationService.getLevelInfo,
    enabled: !!user,
  });
  const q = useQuery({
    queryKey: ["xp-history", user?.id],
    queryFn: () => gamificationService.getXpHistory(30),
    enabled: !!user,
  });
  const items = q.data?.data ?? [];
  return (
    <SheetBody title="Lịch sử XP">
      {level.data && (
        <Text
          style={{
            fontFamily: fonts.bold,
            fontSize: 30,
            lineHeight: 36,
            color: colors.navy,
          }}
        >
          {level.data.data.currentXp.toLocaleString("vi-VN")} XP
        </Text>
      )}
      {!user && (
        <StateBlock kind="empty" message="Đăng nhập để xem lịch sử XP." />
      )}
      {q.isPending && !!user && <StateBlock kind="loading" />}
      {q.isError && <StateBlock kind="error" onRetry={() => q.refetch()} />}
      {q.isSuccess && items.length === 0 && (
        <StateBlock
          kind="empty"
          message="Chưa có XP nào. Hoàn thành một bài luyện để bắt đầu."
        />
      )}
      <View>
        {items.map((it) => (
          <View
            key={it.id}
            style={{
              flexDirection: "row",
              alignItems: "center",
              paddingVertical: 12,
              borderBottomWidth: 1,
              borderBottomColor: colors.border,
              gap: 12,
            }}
          >
            <View style={{ flex: 1, gap: 4 }}>
              <Text
                numberOfLines={1}
                style={{
                  fontFamily: fonts.medium,
                  fontSize: 15,
                  color: colors.navy,
                }}
              >
                {it.description || it.activityType}
              </Text>
              <Text
                style={{
                  fontFamily: fonts.regular,
                  fontSize: 13,
                  color: colors.textSecondary,
                }}
              >
                {new Date(it.createdAt).toLocaleString("vi-VN")}
              </Text>
            </View>
            <Text
              style={{
                fontFamily: fonts.medium,
                fontSize: 15,
                color: colors.green,
              }}
            >
              {it.xpAmount > 0 ? "+" : ""}
              {it.xpAmount} XP
            </Text>
          </View>
        ))}
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push("/xp-rules")}
        style={{ alignSelf: "center", minHeight: 44, justifyContent: "center" }}
      >
        <Text
          style={{ fontFamily: fonts.medium, fontSize: 17, color: colors.navy }}
        >
          Cách tính XP
        </Text>
      </Pressable>
    </SheetBody>
  );
}
