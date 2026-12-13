import { NativeTabs } from "expo-router/native-tabs";
import { useFeatureFlags } from "../../core/features";
import { colors } from "../../core/theme";
export default function Tabs() {
  const flags = useFeatureFlags();
  return (
    <NativeTabs
      tintColor={colors.navy}
      iconColor={{ default: colors.textSecondary, selected: colors.navy }}
      backgroundColor={colors.white}
      indicatorColor="#E3E8F4"
      labelVisibilityMode="labeled"
      labelStyle={{ fontSize: 11 }}
    >
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Icon
          sf={{ default: "house", selected: "house.fill" }}
          md={{ default: "home", selected: "home_filled" }}
        />
        <NativeTabs.Trigger.Label>Tổng quan</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="practice" hidden={!flags.allowed("mock_test")}>
        <NativeTabs.Trigger.Icon
          sf={{
            default: "square.and.pencil",
            selected: "square.and.pencil.circle.fill",
          }}
          md={{ default: "edit", selected: "edit_square" }}
        />
        <NativeTabs.Trigger.Label>Luyện tập</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="tests" hidden={!flags.allowed("mock_test")}>
        <NativeTabs.Trigger.Icon
          sf={{ default: "doc.text", selected: "doc.text.fill" }}
          md={{ default: "description", selected: "article" }}
        />
        <NativeTabs.Trigger.Label>Đề thi</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger
        name="vocabulary"
        hidden={!flags.allowed("vocabulary")}
      >
        <NativeTabs.Trigger.Icon
          sf={{ default: "book", selected: "book.fill" }}
          md={{ default: "menu_book", selected: "auto_stories" }}
        />
        <NativeTabs.Trigger.Label>Từ vựng</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="profile">
        <NativeTabs.Trigger.Icon
          sf={{ default: "person", selected: "person.fill" }}
          md={{ default: "person", selected: "account_circle" }}
        />
        <NativeTabs.Trigger.Label>Cá nhân</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}
