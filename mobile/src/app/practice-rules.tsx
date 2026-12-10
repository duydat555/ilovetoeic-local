import React from "react";
import { SheetBody } from "../components/sheet-ui";
import { Copy, Title } from "../components/ui";
import { TextButton } from "../components/figma-ui";
import { router } from "expo-router";
export default function PracticeRules() {
  return (
    <SheetBody title="Cách tính Level">
      <Title small>Vững một mức, tiến thêm một bước</Title>
      <Copy>
        Mỗi Part có 5 mức độ. Hoàn thành toàn bộ bộ câu hỏi và đúng ít nhất 70%
        để được ghi nhận đạt Level.
      </Copy>
      <Copy muted>
        Level của Part là mức cao nhất bạn đã đạt. Level trung bình được tính từ
        những Part đã có kết quả đạt, không tính các Part chưa học.
      </Copy>
      <Copy muted>
        Luyện lại câu sai giúp củng cố kiến thức. Một câu riêng lẻ hoặc một phần
        bộ câu hỏi không được tính là hoàn thành cả Level.
      </Copy>
      <TextButton title="Đã hiểu" onPress={() => router.back()} />
    </SheetBody>
  );
}
