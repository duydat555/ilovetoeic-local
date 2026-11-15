# UI motion consistency

- Mọi modal dialog dạng centered phải dùng chung motion contract trong `client/src/components/common/modalMotion.ts`.
- Không tạo animation duration/easing/offset/scale riêng cho từng modal.
- Modal dismissal (nút close, Cancel, Escape, click backdrop) phải chạy cùng animation exit trước khi unmount.
- Motion phải tôn trọng `prefers-reduced-motion`.
- Không được sử dụng màu gradient.
- Drawer và anchored popover được phép có motion riêng phù hợp với kiểu tương tác, nhưng mở/đóng phải đối xứng.
- Khi sửa motion của 1 modal, phải audit các modal khác dùng cùng pattern để đồng bộ.
- Mọi chỉnh sửa liên quan đến giao diện phải dùng taste skills để chỉnh sửa.
- Phải sử dụng và áp dụng lại boneyard skeleton mỗi khi chỉnh sửa giao diện
- Giao diện phải được thiết kế hiện đại, đẹo và trông có gu và phải nhất quán.
- Không được sử dụng các từ chỉ thuật ngữ IT trên giao diện.
- Không được dùng biểu tượng ngôi sao lấp lánh (sparkle icon) – hình ngôi sao 4 cánh nhọn kèm 2 dấu "+" nhỏ (tựa giống icon của Gemmini).
- Hạn chế không sử dụng highlight tiêu đề nếu không cần thiết, ưu tiên sự tối giản sử dụng định dạng chữ thay vì lạm dụng màu sắc gây rối mắt.
- Kết hợp sử dụng các svg có trên mạng hoặc thư viện svgs hoặc iconify, iconify-react để tạo ra các icon đẹp, độc lạ và hiện đại.
- Tối ưu cho các thiết bị di động (ios, android) và cả máy tính.

## UI primitives (shadcn/ui + Radix)

- Trang mới và các trang AI dùng primitives trong `client/src/components/ui` (shadcn/ui trên Radix, Tailwind v3). Import qua alias `@/components/ui/...`, hàm `cn()` ở `@/lib/utils`.
- Có sẵn: `button`, `card`, `badge`, `input`, `textarea`, `label`, `tabs`, `popover`, `dropdown-menu`, `select`, `tooltip`, `scroll-area`, `separator`, `calendar` (react-day-picker v8, locale `vi`), `dialog`, `sheet`.
- `Dialog` và `Sheet` đã bọc sẵn `getModalMotion(useReducedMotion())` + `AnimatePresence` (`forceMount`), nên đóng bằng nút X, Escape, click overlay hay nút Cancel đều chạy animation exit. Không tự viết lại motion cho modal mới; `Dialog` là controlled (`open` + `onOpenChange`). `Sheet` là drawer trái/phải/dưới với slide đối xứng và hỗ trợ reduced-motion.
- Màu shadcn (`bg-primary`, `bg-card`, `text-muted-foreground`, `border-border`, `ring-ring`...) được map lên token sẵn có qua biến CSS trong `index.css`: primary = `brand-600` (cặp `bg-brand-600 text-white` của nút chính), background = canvas, card/popover = surface, border/input = line, foreground = content, muted-foreground = content-muted, ring = brand-500. Không thêm bảng màu mới. `accent` giữ nguyên token cũ của app (component dùng `surface-elevated` cho trạng thái hover).
- Không restyle các trang cũ bằng primitives này; chỉ dùng cho trang/tính năng mới. Vẫn áp dụng các quy tắc ở trên: không gradient, không icon sparkle, không thuật ngữ IT trên giao diện.
