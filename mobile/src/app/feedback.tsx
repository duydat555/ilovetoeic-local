import React, { useState } from "react";
import { Alert, ScrollView, View } from "react-native";
import { Image } from "expo-image";
import { X } from "lucide-react-native";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Detail, Field, Chips, LoadState } from "../components/detail";
import { Button, Card, Title, Copy } from "../components/ui";
import { PressableScale as Pressable } from "../components/motion";
import {
  feedbackService,
  pickFeedbackImages,
  MAX_FEEDBACK_IMAGES,
  type FeedbackType,
} from "../services/feedback";
import { errorMessage } from "../core/api";
import { useSession } from "../core/session";
import { colors } from "../core/theme";

const STATUS: Record<string, string> = {
  pending: "Đang tiếp nhận",
  in_progress: "Đang xử lý",
  resolved: "Đã hoàn thành",
  rejected: "Chưa phù hợp",
};

function Thumb({
  uri,
  index,
  onRemove,
}: {
  uri: string;
  index: number;
  onRemove?: () => void;
}) {
  return (
    <View style={{ width: 88, height: 88 }}>
      <Image
        source={{ uri }}
        style={{ width: 88, height: 88, borderRadius: 14 }}
        contentFit="cover"
        accessibilityLabel={`Ảnh đính kèm ${index + 1}`}
      />
      {onRemove && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Bỏ ảnh ${index + 1}`}
          onPress={onRemove}
          hitSlop={8}
          style={{
            position: "absolute",
            top: -6,
            right: -6,
            width: 32,
            height: 32,
            borderRadius: 16,
            backgroundColor: colors.navy,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <X color="white" size={16} />
        </Pressable>
      )}
    </View>
  );
}

export default function Feedback() {
  const { user } = useSession();
  const [type, setType] = useState<FeedbackType>("suggestion");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const [imageError, setImageError] = useState("");
  const q = useQuery({
    queryKey: ["feedback", user?.id],
    queryFn: () => feedbackService.getMyFeedback(),
    enabled: !!user,
  });
  const send = useMutation({
    mutationFn: () =>
      feedbackService.submitFeedback({
        type,
        title: title.trim(),
        description: description.trim(),
        images,
      }),
    onSuccess: () => {
      setTitle("");
      setDescription("");
      setImages([]);
      void q.refetch();
      Alert.alert("Cảm ơn bạn đã góp ý");
    },
  });
  const addImages = async () => {
    setImageError("");
    setPicking(true);
    try {
      const picked = await pickFeedbackImages(
        MAX_FEEDBACK_IMAGES - images.length,
      );
      setImages((old) =>
        [...old, ...picked.images].slice(0, MAX_FEEDBACK_IMAGES),
      );
      if (picked.skipped)
        setImageError(
          "Có ảnh quá lớn nên chưa thêm được. Hãy chọn ảnh nhỏ hơn.",
        );
    } catch {
      setImageError("Chưa mở được thư viện ảnh. Hãy thử lại.");
    } finally {
      setPicking(false);
    }
  };
  return (
    <Detail title="Góp ý & phản hồi" auth>
      <Copy muted>
        Ý kiến của bạn giúp không gian học tập tốt hơn mỗi ngày.
      </Copy>
      <Chips
        items={[
          { value: "suggestion", label: "Góp ý" },
          { value: "feature_request", label: "Tính năng mới" },
        ]}
        value={type}
        onChange={setType}
      />
      <Field
        label="Tiêu đề"
        value={title}
        onChangeText={setTitle}
        maxLength={500}
      />
      <Field
        label="Nội dung"
        value={description}
        onChangeText={setDescription}
        multiline
      />
      <View style={{ gap: 12 }}>
        <Copy muted small>
          Ảnh minh họa (không bắt buộc) · {images.length}/{MAX_FEEDBACK_IMAGES}
        </Copy>
        {images.length > 0 && (
          <View
            style={{
              flexDirection: "row",
              flexWrap: "wrap",
              gap: 14,
              paddingTop: 6,
            }}
          >
            {images.map((uri, i) => (
              <Thumb
                key={`${i}-${uri.length}`}
                uri={uri}
                index={i}
                onRemove={() =>
                  setImages((old) => old.filter((_, j) => j !== i))
                }
              />
            ))}
          </View>
        )}
        {images.length < MAX_FEEDBACK_IMAGES && (
          <Button
            title={picking ? "Đang mở thư viện ảnh…" : "Thêm ảnh"}
            secondary
            disabled={picking || send.isPending}
            onPress={() => void addImages()}
          />
        )}
        {!!imageError && <Copy>{imageError}</Copy>}
      </View>
      {send.error && <Copy>{errorMessage(send.error)}</Copy>}
      <Button
        title={send.isPending ? "Đang gửi…" : "Gửi góp ý"}
        disabled={
          send.isPending || picking || !title.trim() || !description.trim()
        }
        onPress={() => send.mutate()}
      />
      <Title small>Góp ý của bạn</Title>
      <LoadState
        query={q}
        empty={!q.data?.length}
        emptyText="Các góp ý của bạn sẽ xuất hiện tại đây."
      >
        {q.data?.map((item) => (
          <Card key={item.id} style={{ gap: 10 }}>
            <Title small>{item.title}</Title>
            <Copy>{item.description}</Copy>
            {!!item.images?.length && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <View style={{ flexDirection: "row", gap: 10 }}>
                  {item.images.map((uri, i) => (
                    <Thumb key={i} uri={uri} index={i} />
                  ))}
                </View>
              </ScrollView>
            )}
            <Copy muted>{STATUS[item.status] ?? "Đang tiếp nhận"}</Copy>
            {item.adminResponse && <Copy>{item.adminResponse}</Copy>}
          </Card>
        ))}
      </LoadState>
    </Detail>
  );
}
