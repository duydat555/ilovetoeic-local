import React from "react";
import { Alert, View } from "react-native";
import { router } from "expo-router";
import { Image } from "expo-image";
import {
  Bell,
  Bookmark,
  Bot,
  CalendarDays,
  Flag,
  Gamepad2,
  History,
  MessageCircle,
  Settings,
  Trophy,
  UserRound,
  BookOpen,
} from "lucide-react-native";
import {
  TabScreen,
  Block,
  ListGroup,
  SectionHeader,
} from "../../components/dash";
import {
  Card,
  Title,
  Copy,
  BoneyardSkeleton,
  ErrorState,
} from "../../components/ui";
import { PrimaryButton, TextButton } from "../../components/figma-ui";
import { colors } from "../../core/theme";
import { useSession } from "../../core/session";
import { useFeatureFlags } from "../../core/features";
import { errorMessage } from "../../core/api";
export default function Profile() {
  const { user, logout } = useSession();
  const flags = useFeatureFlags();
  const open = (path: string) => router.push((user ? path : "/login") as never);
  const extras = [
    {
      feature: "dashboard" as const,
      icon: Trophy,
      title: "Hành trình tiến bộ",
      detail: "Thời gian học, năng lực và XP",
      onPress: () => open("/progress"),
    },
    {
      feature: "dashboard" as const,
      icon: MessageCircle,
      title: "Cộng đồng",
      detail: "Trao đổi cùng bạn học",
      onPress: () => open("/community"),
    },
    {
      feature: "ai_voice" as const,
      icon: Bot,
      title: "Trợ lý tiếng Anh",
      detail: "Hỏi bài, luyện nói và lập lịch học",
      onPress: () => open("/assistant"),
    },
    {
      feature: "ai_voice" as const,
      icon: CalendarDays,
      title: "Thời khóa biểu",
      detail: "Giữ nhịp học mỗi ngày",
      onPress: () => open("/schedule"),
    },
    {
      feature: "history" as const,
      icon: History,
      title: "Lịch sử học tập",
      onPress: () => open("/history"),
    },
    {
      feature: "mock_test" as const,
      icon: BookOpen,
      title: "Câu sai cần ôn",
      onPress: () => open("/wrong-questions"),
    },
    {
      feature: "ai_voice" as const,
      icon: Bookmark,
      title: "Ôn từ câu sai",
      onPress: () => open("/ai-flashcards"),
    },
    {
      feature: "arena" as const,
      icon: Gamepad2,
      title: "Thách đấu Arena",
      onPress: () => open("/arena"),
    },
    {
      feature: "ranking" as const,
      icon: Trophy,
      title: "Bảng xếp hạng",
      onPress: () => open("/ranking"),
    },
  ].filter((item) => flags.allowed(item.feature));
  return (
    <TabScreen
      title="Cá nhân"
      subtitle={
        user
          ? `${user.name}${user.targetScore ? ` · Mục tiêu ${user.targetScore}` : ""}`
          : "Một hành trình mang dấu ấn của bạn"
      }
      avatarUri={user?.avatar}
    >
      <Block>
        <Card color={colors.paper} style={{ gap: 14 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
            <View
              style={{
                width: 56,
                height: 56,
                borderRadius: 20,
                backgroundColor: colors.softYellow,
                alignItems: "center",
                justifyContent: "center",
                overflow: "hidden",
              }}
            >
              {user?.avatar && !/\.svg|\/svg(\?|$)/i.test(user.avatar) ? (
                <Image
                  accessibilityLabel="Ảnh đại diện"
                  source={{ uri: user.avatar }}
                  style={{ width: 56, height: 56 }}
                  contentFit="cover"
                />
              ) : (
                <UserRound color={colors.navy} size={28} />
              )}
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <Title small>{user?.name || "Người bạn ham học"}</Title>
              <Copy small muted>
                {user?.email || "Sẵn sàng cho một ngày học mới"}
              </Copy>
            </View>
          </View>
          {!!user?.targetScore && (
            <Copy small muted>
              Mục tiêu {user.targetScore}
              {user.examDate ? ` · Thi ${user.examDate.slice(0, 10)}` : ""}
            </Copy>
          )}
          {!user && (
            <PrimaryButton
              title="Đăng nhập tài khoản"
              onPress={() => router.push("/login")}
            />
          )}
        </Card>
        <ListGroup
          items={[
            {
              icon: UserRound,
              title: "Hồ sơ",
              detail: "Tên, email và mục tiêu",
              onPress: () => open("/account"),
            },
            {
              icon: Flag,
              title: "Mục tiêu",
              detail: user?.targetScore
                ? `${user.targetScore} điểm`
                : "Đặt đích đến của bạn",
              onPress: () => open("/set-goal"),
            },
            {
              icon: Bell,
              title: "Thông báo",
              detail: "Cập nhật dành cho bạn",
              onPress: () => open("/notifications"),
            },
            {
              icon: Bookmark,
              title: "Câu hỏi đã lưu",
              detail: "Ôn lại những câu muốn nhớ kỹ",
              onPress: () => open("/saved"),
            },
            ...(flags.allowed("feedback")
              ? [
                  {
                    icon: MessageCircle,
                    title: "Góp ý",
                    detail: "Gửi và xem phản hồi",
                    onPress: () => open("/feedback"),
                  },
                ]
              : []),
            {
              icon: Settings,
              title: "Cài đặt",
              detail: "Bảo mật và nhắc học",
              onPress: () => open("/settings"),
            },
          ]}
        />
        <SectionHeader title="Học theo cách của bạn" />
        {flags.loading ? (
          <BoneyardSkeleton />
        ) : flags.error ? (
          <ErrorState
            error={flags.error}
            onRetry={() => void flags.refetch()}
          />
        ) : (
          <ListGroup items={extras} />
        )}
        {user && (
          <TextButton
            title="Đăng xuất"
            onPress={() =>
              Alert.alert(
                "Đăng xuất tài khoản?",
                "Câu hỏi đã lưu được giữ riêng cho tài khoản của bạn.",
                [
                  { text: "Ở lại", style: "cancel" },
                  {
                    text: "Đăng xuất",
                    style: "destructive",
                    onPress: () =>
                      void logout().catch((e) =>
                        Alert.alert("Chưa đăng xuất được", errorMessage(e)),
                      ),
                  },
                ],
              )
            }
          />
        )}
        <Copy small muted>
          ILOVETOEIC · Bản trải nghiệm
        </Copy>
      </Block>
    </TabScreen>
  );
}
