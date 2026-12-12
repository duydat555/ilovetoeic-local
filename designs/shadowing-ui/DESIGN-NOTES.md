# Ghi chú thiết kế: Shadowing, Nghe chép, Chỉ xem, Thư viện, Trợ lý giọng nói

Bản mẫu HTML tĩnh, chỉ để tham khảo giao diện và chuyển động. Mở `index.html` qua HTTP (hoặc `file://`) để xem. Dữ liệu và chấm điểm là giả lập. Không sửa mã trong `client/`, `server/`, `ai-service/`.

Tệp: `shared.css` + `shared.js` (token, nút, chip, segmented, icon), `lesson-data.js` + `lesson.css` + `lesson.js` (3 chế độ bài học, mỗi chế độ 1 tệp html chỉ khác `data-mode`), `library.html`, `assistant-voice.html`.

## 1. Token màu (map về biến CSS và class Tailwind hiện có)

Mọi màu dùng đúng tên biến trong `client/src/index.css`. Chỉ thêm 2 token mới (mục 7).

| Dùng trong bản mẫu | Biến CSS | Class Tailwind |
|---|---|---|
| Nền trang | `--color-bg-canvas` | `bg-canvas` |
| Thẻ, thanh dưới, sheet | `--color-bg-surface` | `bg-surface` |
| Nền phụ (segmented, bong bóng người dùng, skeleton) | `--color-bg-elevated` | `bg-surface-elevated` |
| Hover | `--color-bg-hover` | `bg-surface-hover` |
| Chữ chính / phụ | `--color-text-primary` / `--color-text-secondary` | `text-content` / `text-content-muted` |
| Chữ mờ nhất (nhãn, kbd, thời lượng) | `--color-text-faint` (MỚI, slate-500 / `130 138 152` ở dark) | `text-content-faint` (thêm vào config) |
| Màu nhấn, nút chính, con trỏ karaoke, tiến độ | `--color-brand-primary` | `bg-accent`, `bg-brand-500` |
| Chữ nhấn trên nền sáng/tối (từ vựng, "Khá", XP) | `--color-brand-strong` | `text-accent-strong` |
| Chữ trên nền vàng | `--color-brand-ink` | `text-accent-contrast` |
| Đúng / đạt / Tốt | `--color-accent-green` | `text-positive`, `bg-positive/15` |
| Sai / cần luyện / micro đang thu | `--color-accent-red` | `text-negative`, `bg-negative/10` |
| Viền | `--color-border-subtle` | `border-line` |
| Sân khấu video (luôn tối, cả light) | `--color-video` (MỚI, `20 29 50`) | `bg-[rgb(var(--color-video))]` |

Nguyên tắc dùng màu: nền trung tính, vàng chỉ cho hành động chính và vị trí hiện tại (micro, con trỏ từ, thanh tiến độ, hàng đang chọn), xanh/đỏ chỉ cho đúng/sai. Không có gradient nào (kể cả mask/bóng). Nút phụ là nền trắng viền mảnh.

## 2. Chữ

Font: `Inter` rồi `Be Vietnam Pro` (như app). Số dùng `tabular-nums` (class `num`).

| Vai trò | Desktop | Mobile | Ghi chú |
|---|---|---|---|
| Tiêu đề trang thư viện | 40/1.1, 800, -0.03em | 30 | |
| Câu mẫu (Shadowing) | 30/1.55, 600, -0.015em | 22 | `text-wrap:pretty` |
| Điểm số trong vòng | 32, 800 | 26 | |
| Tiêu đề thẻ, mục | 16-20, 700, -0.01em | giữ | |
| Thân | 14-15, 400-500 | giữ | |
| Phụ đề video | clamp(14px,2vw,20px), 600 | 13 | nền đen 58% |
| Nhãn nhỏ (eyebrow) | 11, 700, hoa, +0.08em | giữ | |
| Chip, tag | 12.5-13, 600-700 | giữ | |

## 3. Khoảng cách và hình khối

Lưới 4px. Khung trang tối đa 1320px (bài học) / 1200px (thư viện), padding 24px (12-16px mobile). Cột chính + cột danh sách 360px, khoảng cách 24px; trong cột, các thẻ cách nhau 16px. Thẻ lớn `rounded-[20px]` (≈ `rounded-3xl`/`rounded-2xl`), nút `rounded-xl` (12px), chip `rounded-full`, thẻ bài thư viện 22px. Viền 1px `border-line`, hầu như không đổ bóng; chỉ hover thẻ và popover dùng `--shadow-pop`. Vùng bấm tối thiểu 40-44px, nút micro 72px (68px mobile).

## 4. Danh mục component và primitive shadcn

| Component trong bản mẫu | Primitive / gợi ý triển khai |
|---|---|
| Thanh trên (Thoát, tiêu đề, chế độ, số câu đạt, XP, SFX, theme) | tự dựng; `Button variant=ghost` cho Thoát |
| Segmented 3 chế độ, "Từng câu / Cả bài", độ khó, phụ đề | `Tabs` hoặc `ToggleGroup type=single`; thumb trượt (xem 6) |
| Chip tốc độ, Tự lặp, chủ đề | `ToggleGroup` kiểu chip (`aria-pressed`) |
| Công tắc Dịch, cài đặt | `Switch`; cài đặt là `Popover` |
| Khung video + phụ đề + thanh tiến độ có vạch ngăn câu | tự dựng quanh player YouTube |
| Thẻ câu hiện tại (từ karaoke, micro, kết quả) | `Card` + tự dựng |
| Vòng điểm | SVG 2 vòng tròn (r=46, dasharray 289) |
| Chip điểm "73 · Tốt" | `Badge` |
| Popover từ vựng khi bấm từ gạch chân | `Popover` |
| Thẻ "Từ vựng nên học" + nút Tạo thẻ | `Card`, `Button size=sm` |
| Danh sách câu (skeleton đến khi đạt) | `ScrollArea` + `button` |
| Thanh dưới (phím tắt, trước/sau, "6/14") | tự dựng, `kbd` có sẵn |
| Lưới chọn câu | `Dialog` desktop, `Sheet side=bottom` mobile (có animation vào và ra) |
| Thẻ bài thư viện, dải Tiếp tục, vòng tiến độ | `Card`, SVG |
| Ô nhập chat, micro, nút Chế độ giọng nói, gửi | `Textarea` + `Button` |
| Thanh sóng khi đọc chính tả | div cột, cập nhật mỗi 70ms |
| Màn hình Chế độ giọng nói | `Dialog` toàn màn hình (focus trap, Esc) |
| Thẻ tóm tắt giọng nói trong chat | `Card`, phần bản ghi là `Collapsible` |
| Ngăn lịch sử trò chuyện (mobile) | `Sheet side=left` |

## 5. Trạng thái từ (Shadowing)

| Trạng thái | Class | Kiểu |
|---|---|---|
| Chờ (đang thu, chưa tới) | mặc định trong `.listening` | chữ `text-faint` |
| Đang đọc (con trỏ) | `.cur` | nền `brand-primary/50` (dark /32), bo 7px |
| Đạt | `.ok` | chữ xanh; nhảy lên 3px, 350ms spring |
| Sai | `.bad` | chữ đỏ, nền đỏ/10, gạch lượn đỏ (`underline wavy`, offset 6px), lắc ngang 400ms |
| Đang chọn xem lỗi | `.bad.sel` | thêm viền đỏ/45 2px |
| Mẫu đã phát | `.said` | chữ chính (chưa phát = faint) |
| Từ vựng | `.vocab-w` | gạch chấm `brand-strong/60` 2px, bấm mở popover |

Phụ đề trên video: chưa phát trắng 55%, đã phát trắng, đang phát vàng `brand-primary`.

Luồng: Nghe mẫu (karaoke theo thời gian từng từ / tốc độ) -> bấm micro hoặc `R` (con trỏ chạy từng từ, từ xong tự chuyển xanh/đỏ, sóng âm đỏ, nút micro thành nút dừng đỏ có 2 vòng xung) -> kết quả (hàng trượt mở 450ms, vòng điểm chạy 1s, số đếm lên 0,9s) -> bấm từ đỏ hiện hộp: âm chuẩn, âm bạn nói, mẹo tiếng Việt. Đạt khi từ 50 điểm: Tốt >= 70, Khá 50-69, Cần luyện < 50. Đạt lần đầu cộng XP (+10, +15 nếu >= 85), chip XP nảy, hàng danh sách mở chữ (blur rồi rõ, 600ms). Lần thử lại ít lỗi hơn (demo: lần 1 hai từ sai, lần 2 một, lần 3 không).

Nghe chép: ô trống `input.blank` (nền elevated, gạch chân; focus vàng; đúng xanh; sai đỏ + lắc + nhãn đáp án xanh). Gợi ý thêm một chữ cái. Ctrl/Cmd + Enter kiểm tra, Enter nhảy ô tiếp. Từ vựng khóa đến khi kiểm tra.

Chỉ xem: phụ đề song ngữ, 4 chế độ (Song ngữ / English / Tiếng Việt / Tắt); phát liên tục qua các câu; bản ghi lời hiện đủ EN + VI, bấm để nhảy.

## 6. Chuyển động

| Hiệu ứng | Thời lượng, easing |
|---|---|
| Hover/nhấn nút | 180ms `cubic-bezier(.22,1,.36,1)`; nhấn `scale(.97)` |
| Thumb segmented trượt | 280ms ease-out-expo (`translateX` + `width`) |
| Công tắc | thumb 250ms spring `(.34,1.56,.64,1)` |
| Hàng kết quả mở/đóng | `grid-template-rows 0fr -> 1fr`, 450ms |
| Vòng điểm | `stroke-dashoffset` 1s ease-out |
| Popover | 180-220ms, vào `translateY(6px) scale(.98)` -> 0, ra ngược lại |
| Dialog chọn câu | vào/ra 220-300ms; mobile trượt từ dưới lên |
| Thẻ thư viện | hover nâng 4px + ảnh phóng 1.05 (600ms); xuất hiện `rise` 450ms, trễ 40ms mỗi thẻ |
| Màn hình giọng nói | mở/đóng 350-450ms (fade + scale 1.03 -> 1); quả cầu cập nhật mỗi frame |
| Quả cầu | biến `--amp` (0-1) làm lõi `scale(.8 + amp*.14)`, vòng 1 `1.08 + amp*.3`, vòng 2 `1.25 + amp*.5`; suy nghĩ: lõi thở 1,6s; tắt micro: chuyển xám |
| Thẻ tóm tắt | `rise` 450ms; bản ghi mở bằng `grid-template-rows` 350ms |
| Drawer lịch sử (mobile) | 350ms `translateX` |

Reduced motion: `@media (prefers-reduced-motion: reduce)` ép thời lượng animation/transition về 0,01ms; mã JS cũng đọc `matchMedia` để giảm nhịp (quả cầu đứng yên, sóng chậm, chữ hiện nhanh). Mọi modal/sheet/popover đều có animation vào và ra.

Bàn phím: Bài học: `Space` Nghe/Dừng, `R` Nói/Dừng nói, `L` Tự lặp, `Enter` Câu tiếp, `‹ ›` Câu trước/sau, `Esc` đóng. Nghe chép: `Ctrl/Cmd+Enter` kiểm tra. Giọng nói: `M` tắt/bật micro, `Esc` kết thúc, Tab bị giữ trong 2 nút.

## 7. CSS mới cần thêm

- Biến: `--color-text-faint` (light `100 116 139`, dark `130 138 152`) và `--color-video` (`20 29 50`); thêm `content.faint` vào `tailwind.config.js`.
- Biến easing: `--ease-out: cubic-bezier(.22,1,.36,1)`, `--ease-spring: cubic-bezier(.34,1.56,.64,1)`, `--shadow-pop`.
- Keyframes: `shake`, `okpop`, `ring` (vòng xung micro), `reveal`, `rise`, `breathe`, `xppop`, `blink`. Tiện ích `.skel` (skeleton từng từ), `.blank`, `.w.*` (trạng thái từ).
- Không dùng `linear-gradient` ở bất cứ đâu (đã bỏ cả mask làm mờ sóng âm). `.app-shell` hiện có trong `index.css` dùng radial-gradient: nên bỏ ở các trang này, dùng nền `bg-canvas` phẳng.
- Màu mô tả "Khá": nền `brand-primary/22`, chữ `brand-strong` (đủ tương phản cả light và dark).

## 8. Điểm cần lưu ý khi làm thật

- Dữ liệu giả: thời gian từng từ (`timing`) tính theo số chữ cái; thật sự cần timestamp từ phụ đề/forced alignment. Danh sách `BAD` (âm chuẩn, âm nói, mẹo) cần từ điển hoặc backend chấm phát âm trả về.
- Video là minh họa SVG; thật là player YouTube với overlay phụ đề giữ nguyên cấu trúc `.sub`.
- Chưa phát âm thanh thật (Nghe mẫu, Nghe lại giọng mình, đọc to của trợ lý); chỉ mô phỏng thời gian.
- Font load từ Google Fonts; app thật dùng font đã có.
- Mobile: danh sách câu thu vào nút "6/14" mở sheet; thanh phím tắt ẩn.
