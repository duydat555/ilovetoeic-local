# Ghi chú thiết kế: làm lại /listening (v2)

Bản mẫu HTML tương tác, chỉ để tham khảo giao diện và chuyển động. Mở `index.html` qua HTTP. Dữ liệu và chấm điểm là giả lập. Không sửa mã trong `client/`, `server/`, `ai-service/`.

Tệp: `index.html` (mục lục), `library.html` + `library.js` (thư viện), `lesson-unified.html` + `lesson2.js` (bài học thống nhất), `onboarding.html` + `coach.js` + `coach.css` (hướng dẫn lần đầu), `v2.css` (thư viện), `lesson2.css` (bài học, chồng lên `lesson.css`), `shared.css/js`, `icons2.js`, `lesson.css`, `lesson-data.js` (sao chép từ `designs/shadowing-ui`).

Tham số xem nhanh: thư viện `?theme=dark`, `?state=loading|empty`, `?new=1`, `?mode=sh|di|ch|cp|fu`, `?view=grid|list|level`, `?src=ets&part=2`, `?notes=1`, `?filters=1`, `?tour=1..3`. Bài học: `#mode=shadow|dict|watch|choose-meaning|choose-word|check|copy|full`, `?more=1`, `?tour=1..3`.

## 1. Quyết định chính (giải 4 vấn đề)

1. **Một khung bài học duy nhất** cho cả 8 chế độ: cùng thanh trên, cột danh sách câu bên phải, thanh phím tắt ở đáy, cùng kiểu thẻ câu và thẻ phản hồi. Đổi chế độ không tải lại trang, câu đang học được giữ (`#mode=` chỉ để đặt chế độ khi mở).
2. **Phân tầng chế độ**: 3 chế độ chính (Shadowing, Nghe chép, Chỉ xem) là thanh chuyển; 5 chế độ còn lại nằm trong menu **Luyện thêm**, chia nhóm Nghe & chọn / Viết / Nghe liên tục, mỗi mục có tên riêng và một dòng mô tả. Tên mới: legacy `transcribe` thành **Chép cả câu**; dictation giữ **Điền từ** (nhãn phụ của Nghe chép, hiện trong thẻ câu). Khi đang ở chế độ phụ, thanh chuyển bỏ chọn và nút Luyện thêm đổi thành tên chế độ (nền vàng nhạt).
3. **Hiểu chế độ trước khi vào bài**: thư viện có hàng 5 kỹ năng, mỗi kỹ năng có mô tả và hình xem trước bằng CSS. Chọn một kỹ năng thì mọi thẻ bài mở thẳng chế độ đó và thanh tiến độ làm nổi đúng đoạn của nó.
4. **Thẻ đa dạng và có thứ bậc**: 3 kiểu bìa (video có khung cảnh và nút phát, ảnh đề Part 1, sóng âm cho Part 2-4 và podcast), nhãn trạng thái (Hoàn thành, N câu cần ôn), thanh tiến độ 5 đoạn tương ứng 5 kỹ năng, dòng "Gợi ý bắt đầu" thay cho "Chưa bắt đầu Shadowing" lặp lại, nút chính đổi theo trạng thái (Bắt đầu / Tiếp tục vàng / Học lại), nút Lưu và Ghi chú, hàng "Luyện nhanh" khi rê chuột.
5. **Mục tiêu hằng ngày**: thẻ đầu trang có "Tiếp tục" (thẻ navy luôn tối, cả light) cạnh thẻ vòng mục tiêu 20 câu, chuỗi ngày và 7 ngày gần nhất.
6. **Độ khó thành một góc nhìn thật**: nút "Theo độ khó" cho bảng 3 cột Dễ/Vừa/Khó, mỗi cột có mô tả, thanh trung bình và 5 bài đầu; cùng bộ lọc độ khó dạng segmented có biểu tượng vạch.
7. **Hướng dẫn lần đầu nhẹ**: spotlight 3 bước, không chặn, thay driver.js (mục 6).

## 2. Token màu (đều là biến/Tailwind có sẵn)

| Dùng cho | Biến CSS | Tailwind |
|---|---|---|
| Nền trang | `--color-bg-canvas` | `bg-canvas` |
| Thẻ, thanh dưới, sheet | `--color-bg-surface` | `bg-surface` |
| Nền phụ (segmented, skeleton, ô bìa sóng, ô nhập) | `--color-bg-elevated` | `bg-surface-elevated` |
| Hover, vạch tiến độ nền ở dark | `--color-bg-hover` | `bg-surface-hover` |
| Chữ chính / phụ | `--color-text-primary` / `-secondary` | `text-content` / `text-content-muted` |
| Chữ mờ | `--color-text-faint` (mới ở shadowing-ui) | `text-content-faint` |
| Nhấn, nút chính, tiến độ, con trỏ | `--color-brand-primary` | `bg-accent`, `bg-brand-500` |
| Chữ nhấn (từ vựng, nhãn chế độ) | `--color-brand-strong` | `text-accent-strong` |
| Chữ trên nền vàng, chip chọn (light) | `--color-brand-ink` | `text-accent-contrast`, `bg-brand-ink` |
| Đúng / hoàn thành | `--color-accent-green` | `text-positive`, `bg-positive/15` |
| Sai / cần ôn | `--color-accent-red` | `text-negative`, `bg-negative/10` |
| Viền | `--color-border-subtle` | `border-line` |
| Thẻ hero và sân khấu video (luôn tối) | `--color-video` (mới ở shadowing-ui) | `bg-[rgb(var(--color-video))]` |

Không token mới so với `designs/shadowing-ui`. Không gradient ở đâu cả: bóng spotlight là `box-shadow`, vòng và thanh là màu phẳng, bìa "ảnh" dùng họa tiết gạch chéo SVG (`pattern`, không phải gradient).

## 3. Chữ, khoảng cách

| Vai trò | Desktop | Mobile |
|---|---|---|
| H1 trang | 40/1.1, 800, -0.03em | 30 |
| Tiêu đề mục (H2) | 20, 800, -0.02em | 20 |
| Tiêu đề thẻ hero | 26, 800 | 21 |
| Tiêu đề thẻ bài | 16, 700, 2 dòng, `text-wrap:balance` | 16 |
| Mô tả kỹ năng | 12.5 | 12.5 |
| Câu mẫu / câu chép | 30 (Shadowing), 26 (Nghe check), 20 (ô gõ) | 22 / 20 / 17 |
| Đáp án trắc nghiệm | 16 (câu), 20 (từ) | 15 / 18 |
| Nhãn nhỏ (eyebrow) | 11, 700, hoa, +0.08em | giữ |

Lưới 4px. Khung 1200 (thư viện) và 1320 (bài học), padding 24 (16 mobile). Bo: thẻ lớn 24-28, thẻ vừa 20-22, nút 12-16, chip tròn. Vùng bấm >= 40-44px (nút chính thẻ 42, đáp án 48+).

## 4. Danh mục component và primitive shadcn

| Component | Primitive / gợi ý |
|---|---|
| Thẻ Tiếp tục + vòng mục tiêu + chuỗi ngày | `Card` + SVG vòng (r=46, dasharray 289) |
| 5 ô kỹ năng (chọn một, bỏ chọn được) | `ToggleGroup type=single` hoặc `RadioGroup` kiểu thẻ (`aria-pressed`) |
| Dải ngang Ôn lại / Video & podcast | `ScrollArea` ngang + `scroll-snap`, nút trước/sau là `Button variant=outline size=icon` |
| Chọn Part (4 thẻ) | `ToggleGroup` kiểu thẻ |
| Thanh lọc (tìm, nguồn, sắp xếp, độ khó, trạng thái) | `Input`, `ToggleGroup`, `Select`, `Tabs` |
| Kiểu xem Lưới / Danh sách / Theo độ khó | `ToggleGroup` có thumb trượt |
| Thẻ bài, hàng bài, thẻ mini | `Card`; nút chính `Button`; Lưu/Ghi chú `Toggle` / `Button size=icon` |
| Thanh tiến độ 5 đoạn | tự dựng (5 `div`, `title` + `aria-label` tổng hợp) |
| Huy hiệu Hoàn thành / N câu cần ôn / độ khó | `Badge` |
| Ghi chú của tôi | `Sheet side=right` (desktop), `Sheet side=bottom` (mobile) |
| Bộ lọc mobile | `Sheet side=bottom` |
| Skeleton | `Skeleton` (nhấp nháy opacity, không shimmer gradient) |
| Trạng thái trống | `Card` viền đứt + `Button` |
| Thanh chế độ chính | `Tabs` (3 tab, thumb trượt) |
| Menu Luyện thêm | `Popover` desktop, `Sheet side=bottom` mobile (cùng nội dung, `role=menu`, mũi tên lên/xuống) |
| Dải nghe (chế độ không video) | tự dựng: nút phát 52px, sóng 44 cột, chip 0,75x/1x |
| Đáp án A-D, Đúng/Sai | `RadioGroup` kiểu nút lớn (`role=radio`) |
| Ô trống trong câu (Chọn từ) | span `gapw` có `aria-live` ở thẻ phản hồi |
| Ô gõ Chép cả câu, khối so sánh | `Textarea`, khối `diff` tự dựng |
| Thẻ phản hồi đúng/sai | `Alert` biến thể |
| Che chữ, Tự cuộn, Dịch | `Switch` |
| Spotlight hướng dẫn | tự dựng (shadcn không có); có thể dùng `Popover` để đặt thẻ |

## 5. Trạng thái

**Thẻ bài**: mặc định (viền line) / hover và focus-within (nâng 4px, `--shadow-pop`, bìa phóng 1.05 trong 700ms, hiện hàng Luyện nhanh) / đang học (nút chính vàng "Tiếp tục") / chưa học (nút trắng "Bắt đầu", dòng "Gợi ý bắt đầu: ...") / hoàn thành (nhãn xanh, nút trắng "Học lại", đoạn tiến độ xanh) / cần ôn (nhãn đỏ "N câu cần ôn", chỉ khi có câu sai và >= 2 ngày chưa luyện) / đã lưu (dấu trang tô vàng) / skeleton.
Cả thẻ bấm được nhờ `a::after` phủ thẻ; nút Lưu, Ghi chú, Luyện nhanh nằm trên (z-index) để vẫn bấm riêng.

**Tiến độ 5 đoạn**: thứ tự Shadowing, Nghe chép, Chọn đáp án, Chép chính tả, Nghe cả bài. Đoạn đầy = xanh; đang dở = vàng theo %; khi đã chọn một kỹ năng, các đoạn khác mờ 28%.

**Ô kỹ năng**: mặc định / hover nâng 3px / chọn (viền vàng 1.5px, nền vàng 10%, dấu tích bật bằng spring).

**Đáp án (Chọn nghĩa, Chọn từ)**: mặc định / hover (viền vàng, nền vàng 8%) / đúng (viền+nền xanh, chữ cái nền xanh, nảy nhẹ) / sai (viền+nền đỏ, lắc 400ms) / mờ (các ô còn lại, 50%) / bị loại bởi Gợi ý (gạch ngang, 40%).

**Đúng/Sai (Nghe check)**: giống trên; từ bị sửa gạch lượn đỏ, kèm nhãn xanh từ đúng trong audio.

**So sánh Chép cả câu**: từ đúng chữ xanh; từ sai = ô đỏ nhạt, chữ bạn gõ gạch ngang, từ đúng xanh phía dưới; từ thiếu = ô viền vàng nét đứt; từ thừa = gạch ngang đỏ. Điểm là % số từ đúng; ngưỡng đạt 50 (như app hiện tại).

**Danh sách câu**: chưa làm = skeleton từng từ; đã làm = chữ + nhãn Đúng/Sai hoặc điểm; Nghe cả bài và Chỉ xem hiện đủ chữ, "Che chữ" làm mờ (blur 6-9px) mọi câu trừ câu đang phát. Từ trong Shadowing giữ nguyên bảng trạng thái ở `designs/shadowing-ui/DESIGN-NOTES.md` mục 5.

## 6. Chuyển động

| Hiệu ứng | Thời lượng, easing |
|---|---|
| Hover nút, nhấn | 180ms `--ease-out`; nhấn `scale(.97)` |
| Thẻ bài xuất hiện | `rise` 450ms, trễ 35ms mỗi thẻ (tối đa 12 thẻ) |
| Thẻ hover | nâng 4px 300ms; bìa phóng 700ms |
| Vòng mục tiêu | `stroke-dashoffset` 1.2s sau 200ms |
| Thanh tiến độ | `width` 900ms |
| Thumb thanh chế độ | 280ms; mờ về 0 khi đang ở chế độ phụ |
| Menu Luyện thêm | vào/ra 180-240ms (fade + `translateY(6px) scale(.98)`); mobile trượt từ đáy 240ms; đóng bằng Esc, bấm ra ngoài, nút X |
| Đổi chế độ | thẻ câu `flip` 350ms (mờ + trượt lên 8px) |
| Drawer Ghi chú | 350ms `translateX`; bottom sheet mobile 350ms `translateY` |
| Sheet lọc, sheet danh sách câu | 220-300ms |
| Spotlight | vùng sáng trượt 450ms giữa các bước; thẻ vào/ra 220-320ms; Esc/X/Bỏ qua đều có animation ra |
| Phản hồi đúng/sai | biểu tượng nảy spring 400ms; hàng kết quả mở `grid-template-rows` 450ms; sai lắc 400ms |
| Dải nghe | cột sóng đổi màu theo tiến độ phát (cập nhật mỗi frame) |
| Skeleton | nhấp nháy opacity 1.4s |

`prefers-reduced-motion`: toàn bộ transition/animation về 0,01ms (đã có trong `shared.css`); JS dùng `matchMedia` để bỏ `smooth scroll`. Mọi overlay (menu, sheet, drawer, spotlight) có hoạt ảnh vào và ra, `visibility` được hoãn để không giữ focus khi đóng. Phím tắt: giữ nguyên bộ phím của shadowing-ui; thêm `1-4` (chọn đáp án), `1/2` (Đúng/Sai), `H` (gợi ý), `M` (che chữ), `L` (lặp câu ở Nghe cả bài), `/` (tìm trong thư viện).

## 7. Mới so với `designs/shadowing-ui`

Tái sử dụng nguyên: `shared.css/js` (token, nút, chip, segmented, switch, toast), `lesson.css` (thanh trên, video, thẻ câu, kết quả, danh sách, thanh dưới, sheet), `lesson-data.js`, các hàm Shadowing/Nghe chép.
CSS mới: `v2.css` (hero, ô kỹ năng, dải, thẻ Part, thanh lọc, thẻ/hàng/mini, bảng độ khó, skeleton, trống, drawer, sheet lọc), `lesson2.css` (thanh chế độ + Luyện thêm, dải nghe, đáp án, Đúng/Sai, ô gõ, so sánh, phản hồi, che chữ), `coach.css`. Không thêm biến màu. Thêm biến? Không. Icon mới trong `icons2.js` đều theo bộ lucide (layers, bookmark, note, target, check-circle, list-checks, keyboard, filter...), không có biểu tượng lấp lánh/sao.
Lưu ý bắt buộc khi làm thật: lớp video `.sub` (phụ đề) trùng tên với mọi lớp `.sub` mới; đã đặt `swap` cho khối so sánh. Nên đặt tiền tố hoặc dùng module CSS.

## 8. Cần từ API (có thể chưa có)

- **Tiến độ theo từng chế độ** cho mỗi bộ bài: `progress: {shadowing, dictation, choose, copy, full}` mỗi giá trị 0-100 (số câu đạt/tổng), kèm `last_mode`, `last_sentence_index`, `last_activity_at`. Hiện thư viện chỉ có một vòng tiến độ nên cần endpoint tổng hợp, đừng gọi N lần.
- **"Ôn lại"**: định nghĩa đề xuất: bộ bài có >= 1 câu mà lần làm gần nhất < 50 điểm (hoặc trả lời sai) VÀ lần luyện cuối cách đây >= 2 ngày. Trả `weak_count` và `last_activity_at`. Sắp xếp theo ngày lâu nhất.
- **Mục tiêu và chuỗi ngày**: `daily_goal` (số câu, mặc định 20, sửa được), `sentences_today`, `streak_days`, `last_7_days: boolean[]`. Chuỗi ngày đã có ở thanh trên của app (đã tính 1 ngày), nên dùng chung nguồn.
- **Phân loại nguồn**: `source: 'ets'|'studio'`, `kind: 'video'|'podcast'` (suy ra từ có `video_url` hay chỉ audio), `part` cho ETS, `duration_sec`, `channel`/`series` cho bộ Studio.
- **Bìa**: ảnh bìa Part 1 (đã có ảnh trong đề), `thumbnail_url` cho video; Part 2-4 và podcast dùng sóng giả sinh từ id (không cần dữ liệu).
- **Lưu bài** và **ghi chú**: `saved` theo người dùng; ghi chú đã có, cần danh sách gộp theo người dùng kèm tiêu đề bộ bài (drawer "Ghi chú của tôi") và `note_count` mỗi bộ bài.
- **Gợi ý chế độ** (`recommended_mode`): có thể tính ở client theo kiểu bài như bản mẫu (Part 1 → chọn đáp án, Part 2 → Shadowing, Part 3 → Nghe chép, Part 4 và podcast → Nghe cả bài).
- **Điểm Chép cả câu**: server hiện chấm thế nào cần đối chiếu; bản mẫu chấm theo % từ đúng bằng LCS theo từ (bỏ dấu câu, không phân biệt hoa thường). Có thể làm hoàn toàn ở client.
- Mỗi chế độ vẫn ghi điểm theo từng câu như hiện nay; chỉ cần cộng dồn để tính 5 giá trị tiến độ ở trên.

## 9. Thứ tự triển khai đề xuất

1. Token/CSS dùng chung (`text-faint`, `video`, easing, `shadow-pop`) + bộ icon; chuyển `lesson.css` thành module hoặc tiền tố lớp.
2. **Khung bài học thống nhất**: thanh chế độ + menu Luyện thêm + dải nghe; chuyển 3 chế độ shadowing-ui vào khung (đã có), gắn lại 5 chế độ legacy vào cùng khung, bỏ trang cũ `ListeningPracticePage` layout cũ. Đổi nhãn "Nghe Chép (transcribe)" thành "Chép cả câu". Đây là phần giải được vấn đề lớn nhất nên làm trước.
3. Các chế độ Luyện thêm theo thứ tự: Chọn nghĩa, Chọn từ, Nghe check (cùng thành phần đáp án) → Chép cả câu (diff) → Nghe cả bài (che chữ, lặp câu).
4. Thư viện phase A (không cần API mới): hero + hàng kỹ năng + thẻ mới với dữ liệu hiện có, thanh lọc mới, kiểu xem Lưới/Danh sách/Theo độ khó, skeleton và trạng thái trống.
5. API: tiến độ 5 chế độ, mục tiêu/chuỗi ngày, "Ôn lại"; bật thanh tiến độ 5 đoạn, dải Ôn lại, vòng mục tiêu thật.
6. Dải Video & podcast, thẻ ETS theo Part, Ghi chú của tôi và Lưu bài.
7. Thay hướng dẫn: gỡ driver.js ở thư viện và bài học, thêm `Tour` nhẹ (3 bước), ghi nhớ đã xem ở localStorage hoặc hồ sơ người dùng, nút "?" mở lại.
8. Kiểm tra: bàn phím (menu Luyện thêm có mũi tên, Esc), screen reader (`role=radio`, `aria-live` ở phản hồi, `aria-label` tổng cho thanh 5 đoạn), `prefers-reduced-motion`, 390px và 1280px, light và dark.

## 10. Chưa kiểm chứng

- Chưa phát âm thanh thật; thời gian karaoke là mô phỏng. Video là hình minh họa SVG, thật là player YouTube.
- Font Inter tải từ Google Fonts; app thật dùng font có sẵn.
- Chưa thử trên thiết bị thật (chỉ Chromium headless 390 và 1280), chưa thử bàn phím ảo che ô gõ Chép cả câu trên điện thoại (nên đặt `scrollIntoView` khi focus).
- Cạnh thư viện thật là thanh sidebar của app; bản mẫu chỉ thiết kế vùng nội dung và dùng thanh trên đơn giản.
