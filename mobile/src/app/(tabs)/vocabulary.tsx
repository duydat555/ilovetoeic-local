import React from "react";
import { View } from "react-native";
import { router } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import {
  BookOpen,
  Library,
  Languages,
  Plus,
  FolderOpen,
} from "lucide-react-native";
import {
  TabScreen,
  Block,
  Banner,
  ListGroup,
  SectionHeader,
} from "../../components/dash";
import { StatTile } from "../../components/sheet-ui";
import { Copy, BoneyardSkeleton, ErrorState } from "../../components/ui";
import { PrimaryButton } from "../../components/figma-ui";
import { getWords } from "../../services/vocabulary";
import { useSession } from "../../core/session";
import { useFeatureFlags } from "../../core/features";
export default function Vocabulary() {
  const { user } = useSession();
  const flags = useFeatureFlags();
  const enabled = !!user && flags.allowed("vocabulary");
  const q = useQuery({
    queryKey: ["vocabulary", user?.id],
    queryFn: getWords,
    enabled,
  });
  const words = q.data ?? [];
  const pending = words.filter((w) => !w.remembered).length;
  const open = (path: string) => router.push((user ? path : "/login") as never);
  return (
    <TabScreen
      title="Từ vựng"
      subtitle={
        q.data
          ? `${pending} từ cần ôn · Một chút mỗi ngày`
          : "Gom từ mới, mở thêm cơ hội"
      }
      avatarUri={user?.avatar}
    >
      {(flags.allowed("vocabulary") || !user) && (
        <Banner
          variant="vocabulary"
          line1="Tích lũy từng từ,"
          line2="tự tin từng ngày"
          action="Ôn từ vựng"
          onPress={() => open("/vocabulary-study")}
        />
      )}
      <Block>
        {flags.loading ? (
          <BoneyardSkeleton />
        ) : flags.error ? (
          <ErrorState
            error={flags.error}
            onRetry={() => void flags.refetch()}
          />
        ) : !flags.allowed("vocabulary") ? (
          <Copy muted>Từ vựng chưa được mở cho tài khoản này.</Copy>
        ) : (
          <>
            {!user ? (
              <>
                <Copy muted>
                  Đăng nhập để mở sổ tay, tạo chủ đề và đồng bộ các từ đã lưu.
                </Copy>
                <PrimaryButton
                  title="Mở sổ tay cá nhân"
                  onPress={() => router.push("/login")}
                />
              </>
            ) : q.isPending ? (
              <BoneyardSkeleton />
            ) : q.isError ? (
              <ErrorState error={q.error} onRetry={() => void q.refetch()} />
            ) : (
              <View style={{ flexDirection: "row", gap: 12 }}>
                <StatTile label="Trong sổ tay" value={String(words.length)} />
                <StatTile label="Cần ôn" value={String(pending)} />
              </View>
            )}
            <SectionHeader title="Không gian từ vựng" />
            <ListGroup
              items={[
                {
                  icon: BookOpen,
                  title: "Sổ tay",
                  detail: q.data
                    ? `${words.length} từ · ${words.filter((w) => w.remembered).length} đã nhớ`
                    : "Từ đã lưu của bạn",
                  onPress: () => open("/vocabulary-notebook"),
                },
                {
                  icon: FolderOpen,
                  title: "Chủ đề cá nhân",
                  detail: "Sắp xếp từ theo cách của bạn",
                  onPress: () => open("/vocabulary-notebook?view=topics"),
                },
                {
                  icon: Plus,
                  title: "Thêm từ mới",
                  detail: "Phiên âm, ví dụ và ghi chú",
                  onPress: () => open("/word"),
                },
                {
                  icon: Languages,
                  title: "Từ điển",
                  detail: "Tra nghĩa và cách dùng trong ngữ cảnh",
                  onPress: () => open("/dictionary"),
                },
                {
                  icon: Library,
                  title: "Thư viện từ vựng",
                  detail: "Bộ từ theo chủ đề",
                  onPress: () => router.push("/vocabulary-library"),
                },
              ]}
            />
          </>
        )}
      </Block>
    </TabScreen>
  );
}
