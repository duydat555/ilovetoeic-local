import React from "react";
import { Modal, ScrollView, Text, View } from "react-native";
import { PressableScale as Pressable } from "./motion";
import { colors, fonts, radius } from "../core/theme";
import {
  announcementTypeLabel,
  type Announcement,
} from "../services/announcements";

/** Centered notice from the teacher. `onAction` is only offered when the link can open in the app. */
export function AnnouncementModal({
  announcement,
  onDismiss,
  onAction,
}: {
  announcement: Announcement | null;
  onDismiss: () => void;
  onAction?: () => void;
}) {
  return (
    <Modal
      visible={!!announcement}
      transparent
      animationType="fade"
      onRequestClose={onDismiss}
    >
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          padding: 20,
          backgroundColor: "rgba(17,35,74,0.55)",
        }}
      >
        <Pressable
          accessibilityLabel="Đóng thông báo"
          accessibilityRole="button"
          haptic={false}
          scaleTo={1}
          onPress={onDismiss}
          style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}
        />
        {announcement && (
          <View
            accessibilityViewIsModal
            style={{
              maxHeight: "80%",
              backgroundColor: "white",
              borderRadius: radius.sheet,
              padding: 24,
              gap: 14,
            }}
          >
            <Text
              style={{
                fontFamily: fonts.medium,
                fontSize: 12,
                color: colors.muted,
              }}
            >
              {announcementTypeLabel[announcement.type] ?? "Thông tin"}
            </Text>
            <Text
              accessibilityRole="header"
              style={{
                fontFamily: fonts.bold,
                fontSize: 20,
                lineHeight: 28,
                color: colors.navy,
              }}
            >
              {announcement.title}
            </Text>
            <ScrollView
              style={{ flexGrow: 0 }}
              contentContainerStyle={{ paddingBottom: 4 }}
            >
              <Text
                style={{
                  fontFamily: fonts.regular,
                  fontSize: 15,
                  lineHeight: 24,
                  color: colors.navy,
                }}
              >
                {announcement.content}
              </Text>
            </ScrollView>
            {onAction && (
              <Pressable
                accessibilityRole="button"
                onPress={onAction}
                style={{
                  minHeight: 48,
                  borderRadius: radius.md,
                  backgroundColor: colors.navy,
                  alignItems: "center",
                  justifyContent: "center",
                  paddingHorizontal: 16,
                }}
              >
                <Text
                  style={{
                    fontFamily: fonts.bold,
                    fontSize: 15,
                    color: "white",
                  }}
                >
                  {announcement.actionLabel?.trim() || "Xem ngay"}
                </Text>
              </Pressable>
            )}
            <Pressable
              accessibilityRole="button"
              onPress={onDismiss}
              style={{
                minHeight: 48,
                borderRadius: radius.md,
                backgroundColor: colors.blue,
                alignItems: "center",
                justifyContent: "center",
                paddingHorizontal: 16,
              }}
            >
              <Text
                style={{
                  fontFamily: fonts.bold,
                  fontSize: 15,
                  color: colors.navy,
                }}
              >
                {onAction ? "Để sau" : "Đã hiểu"}
              </Text>
            </Pressable>
          </View>
        )}
      </View>
    </Modal>
  );
}
