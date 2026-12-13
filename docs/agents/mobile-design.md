# Thiết kế giao diện app mobile (Expo, `mobile/`)

Tài liệu này ghi lại **ngôn ngữ thiết kế** của app học viên để mọi màn hình mới (và mọi agent) làm giống nhau. Quy tắc kỹ thuật/API/phát hành nằm ở `docs/agents/mobile-app.md`; kiểm thử thực tế nằm ở `mobile/docs/VERIFICATION.md`. Khi đổi một quy tắc dưới đây, sửa cả file này.

## 1. Nguyên tắc

1. **Thấy nội dung trước, điều khiển sau.** Danh sách, bài học, thẻ phải hiện ngay ở màn đầu tiên (iPhone 13, 390×844). Phần đầu trang (tìm kiếm, lọc, nút) không quá ~200pt.
2. **Một việc chính mỗi màn.** Một nút chính nổi bật; việc phụ, hiếm hoặc nguy hiểm vào menu.
3. **Không lạm dụng một kiểu trình bày.** Không xếp chồng nút to toàn chiều ngang; không biến mọi danh sách thành các hàng kẻ ngang. Chọn kiểu theo nội dung (mục 6).
4. **Giống nhau trên iOS và Android.** Dùng thành phần dùng chung; không bắt chước kính mờ bằng blur (chỉ thanh tab native và pill onboarding dùng Liquid Glass thật).
5. **Tiếng Việt cho người học**, không dùng thuật ngữ kỹ thuật (API, token, server…). Test `tests/ui-rules.test.ts` kiểm tra.
6. **Cho mọi người dùng được:** vùng chạm ≥ 44pt, chữ ≥ 11pt, có `accessibilityRole`/`accessibilityLabel`, tôn trọng Reduce Motion.

## 2. Nền tảng thiết kế (`src/core/theme.ts`)

| Token | Giá trị | Dùng cho |
|---|---|---|
| `colors.navy` | `#1B2A4A` | chữ chính, nút chính, công tắc bật |
| `colors.hero` / `tint.heroEnd` | `#11234A` → `#2C4476` | nền thanh tiêu đề (gradient duy nhất được phép) |
| `colors.yellow` | `#FFC72C` | điểm nhấn, bong bóng chat, mục đang chọn |
| `colors.canvas` / `tint.card` | `#F4F6FA` | nền thẻ, ô nhập |
| `colors.blue` | `#E8F0FB` | thẻ thông tin/gợi ý, tin nhắn |
| `colors.border`, `colors.line` | `#E2E8F0` | viền mảnh |
| `colors.textSecondary`, `colors.muted` | `#475569`, `#59677D` | chữ phụ |
| `colors.red`, `softRed`, `green`, `softGreen` | | lỗi / thành công |
| `colors.trackOff` | `#CBD5E1` | công tắc tắt |

- **Chữ:** Be Vietnam Pro đóng gói sẵn (`fonts.regular | medium | bold`), giống nhau trên mọi nền tảng. Cỡ thường dùng: 28–32 tiêu đề trang, 17 tiêu đề thẻ, 15 nội dung, 13–14 nút gọn, 12 chú thích (tối thiểu 11).
- **Bo góc:** `radius.md 14`, `radius.lg 16`, sheet 32; thẻ lớn 18–20; nút tròn 22.
- **Khoảng cách:** bội số của 4. Khoảng giữa các khối trong trang 20–28; giữa các thẻ trong một danh sách **8** (dùng `CardList`); giữa các ô trong lưới thẻ 12.
- **Không dùng:** gradient khác nền tiêu đề, biểu tượng lấp lánh (sparkle), blur giả kính.
- Hình minh hoạ lấy từ Figma đã tải về `mobile/assets/figma/` (không dùng URL tạm).

## 3. Khung màn hình

| Loại | Component | Ghi chú |
|---|---|---|
| Tab chính | `TabScreen` (`components/dash.tsx`) | nền tiêu đề gradient 192pt, tờ trắng bo góc đè lên 40pt; có tìm kiếm, chuông, avatar |
| Trang con đầy đủ | `PageScreen` (`components/sheet-ui.tsx`) hoặc `TabScreen back="…"` | tiêu đề có **nút quay lại ở góc trái** |
| Trang chi tiết/biểu mẫu | `Detail` (`components/detail.tsx`) | dùng tiêu đề native của Stack (nút back native); tự xử lý bàn phím, đăng nhập, cờ tính năng |
| Sheet | route `formSheet` trong `_layout.tsx` | có thanh kéo, các mốc 0.4–1; Android tự thành modal |
| Chat | `/assistant` (formSheet 0.85/1) | mở từ bong bóng nổi |
| Gọi giọng nói | `/voice-conversation` (`voice-conversation.tsx`) | toàn màn hình nền navy: quả cầu `VoiceOrb` đổi màu/nhịp theo trạng thái, chip chọn chế độ, nút vàng "Bắt đầu trò chuyện"; khi gọi có 3 nút tròn (tắt micro, kết thúc đỏ, phụ đề) và phụ đề dạng bong bóng; cuối buổi là màn tổng kết (lượt, phút, câu nên sửa, từ mới, gợi ý) |
| Chat cộng đồng | `/community` (`community.tsx`) | header gọn cố định + nút back tròn; bong bóng gộp theo người gửi (avatar chữ cái, tên ở tin đầu nhóm, giờ ở tin cuối), tin của mình màu navy bên phải; vạch ngày; chạm tin → khay cảm xúc/Trả lời/Xóa; ô nhập dính đáy; ẩn bong bóng trợ lý |
| Tab Luyện tập | `(tabs)/practice.tsx` | banner vàng đầu trang là lối vào "Tìm Level phù hợp" (khách → đăng nhập); bên dưới là thẻ mềm một cột `PracticeTile` (icon, tên, mô tả, mũi tên; cả thẻ là một vùng bấm) và `ContinueCard` (thẻ vàng + một nút gọn "Luyện tiếp"). Không xếp nút to hay liên kết chữ trong thẻ |
| Nghe & Shadowing | `/listening` (`listening.tsx`) | header gradient cố định + nút back "Luyện tập"; tờ trắng là `FlatList`: thẻ tiến độ hôm nay (thanh `ProgressBar`, chuỗi ngày), chip chọn kỹ năng (Tự gợi ý / Shadowing / Nghe chép…), Học tiếp, Cần ôn, Gợi ý cho bạn, rồi **Tất cả bài nghe** có tìm kiếm + bộ lọc. Mỗi bài là `LessonCard` ngang (ảnh 64pt hoặc icon tai nghe, tên 2 dòng, một dòng phụ, thanh tiến độ); phân trang gọn "Trước · Trang x/y · Sau" |
| Ngữ pháp | `/grammar` (`grammar.tsx`) | `PageScreen` (header gradient + nút "‹ Luyện tập"), `Segmented` 3 tab (Chuyên đề / Kho đề / Độ khó), thẻ mềm `GrammarCard` (icon, tên, mô tả 2 dòng, viên số câu, mũi tên; độ khó dùng `LevelDots`). Trong chuyên đề: thẻ giới thiệu, `Segmented` Trong sách/Bổ sung, một nút chính "Luyện cả chuyên đề", rồi danh sách chủ điểm. "Ôn câu sai" là thẻ vàng nhạt, thao tác xóa nằm trong menu ⋯. Màn tự tắt header native bằng `Stack.Screen` (thêm `statusBarStyle: "light"`), nếu không tiêu đề native hiện mờ chồng lên nút back |
| Chủ đề cá nhân | tab trong `vocabulary-notebook.tsx` + sheet `/vocabulary-topic` (`vocabulary-topic.tsx`) | Tab: dòng "N chủ đề của bạn" + nút gọn "Tạo chủ đề" (＋), mỗi chủ đề là thẻ mềm `GrammarCard` (icon thư mục, tên, mô tả, viên "N từ"), cuối là thẻ "Thư viện từ vựng". Sheet tạo/sửa: thẻ nhập tên + mô tả, tiêu đề "Từ trong chủ đề" kèm viên đếm "N từ" (vàng khi >0), ô tìm (theo từ hoặc nghĩa) + nút "Đã chọn" để lọc, mỗi từ là hàng có ô tròn ✓ (`WordPick`, role checkbox) và nhãn "Từ gốc"; nút lưu **dính đáy**, khóa đến khi có tên. Sheet dùng header native nên ScrollView để `contentInsetAdjustmentBehavior="automatic"` |
| Thêm từ mới / Chi tiết từ (`/word`) | `word.tsx` | header gradient cố định (nút "‹ Từ vựng") + tờ trắng gồm form cuộn và **thanh lưu dính đáy** (có xóa dạng icon ở chế độ sửa). Đầu form là thẻ xanh nhạt với ô "Từ tiếng Anh" cỡ lớn, nút "Tự điền" (chính) + "Nghe phát âm" + chọn giọng; thông báo (trùng từ, tên riêng, lỗi tra) là `Notice` có icon. Nhóm "Nghĩa và cách dùng" luôn mở; "Ví dụ" và "Của riêng bạn" là `Fold` gập lại (tự mở khi đã có nội dung). Ô nhập trong thẻ xám để nền trắng. Nút Lưu khóa đến khi có từ + nghĩa và nói rõ còn thiếu gì. Bong bóng trợ lý ẩn ở màn này |
| Bài học nghe (`/listening-lesson`) | `listening-lesson.tsx` | header gradient cố định (tên bài, danh mục) + tờ trắng gồm `ScrollView` và **thanh điều hướng dính đáy** ("Câu trước · x / y · Câu tiếp"). Chip chế độ cuộn ngang, dải `SentenceSegments` (xanh = đã đạt, navy = câu hiện tại), công tắc **Karaoke** (Chỉ xem / Nghe cả bài / Shadowing; nhớ lựa chọn). Trình phát có `Equalizer` nhảy khi phát; khi phát, từng từ của câu sáng theo giọng (`KaraokeText`, mốc từng từ thật hoặc ước lượng theo độ dài chữ như web). Mọi từ **cùng độ đậm** để dòng không xô lệch. Shadowing: nút micro tròn có vòng nhịp + sóng khi thu, `ScoreRing` chạy 1 giây và đếm số. Bong bóng trợ lý ẩn ở màn này |
| Các chế độ luyện nghe | `components/listening/modes.tsx` | mọi chế độ dùng chung: dòng hướng dẫn có icon (`Instruction`), thẻ câu cỡ chữ 19-20, viên thuốc trạng thái (`StatusPill`: gợi ý đã dùng, x/y từ · điểm), nút phụ gọn trong `ActionRow` (Gợi ý, Xem câu mẫu, Làm lại), chỉ nút chính ("Kiểm tra", "Hoàn thành") là nút to. Đáp án trắc nghiệm có huy hiệu A/B/C/D, dấu ✓/✗ và rung nhẹ khi chọn sai; kết quả là banner xanh/đỏ có icon, hiện dần (`Feedback`). Nghe check có thanh tiến độ từ |

**Nút quay lại:** nằm **góc trên bên trái** thanh tiêu đề: viên thuốc mờ "‹ Tên màn trước" (`HeaderBack`, 44pt). Không đặt nút/liên kết "‹ …" ở giữa trang. Bước "lên một cấp" trong cùng một màn (ví dụ Ngữ pháp: chuyên đề → danh sách) dùng `BackLink` căn trái. Khi không có lịch sử (mở bằng liên kết), nút đưa về tab chính.

Quy ước trong tab: mỗi tab và route chi tiết phải có đường dẫn riêng (runner là `/practice-runner`, không phải `/practice`). Tab bar là `expo-router/native-tabs`, không thay bằng blur giả.

## 4. Điều khiển gọn (`src/components/actions.tsx`)

Dùng thay cho chồng nút to toàn chiều ngang:

- `ActionButton` — nút 44pt (icon + nhãn ngắn), biến thể `primary | secondary | ghost | danger`, `iconOnly` cho nút tròn.
- `ActionRow` — hàng bọc dòng (gap 8) giữ các thao tác liên quan trên một dòng.
- `ActionMenu` — một nút (“＋” hoặc “⋯”, hoặc có nhãn) mở danh sách thao tác ở dưới màn hình. Dùng cho thao tác **phụ, hiếm, phá huỷ**; mục phá huỷ `destructive: true` và vẫn xác nhận bằng `Alert`. Hành động chạy sau khi sheet đóng (test dùng `findBy`).
- `SelectField` — dropdown chọn một giá trị (bộ lọc, sắp xếp, phạm vi). Dùng khi có >3 lựa chọn hoặc dãy chip chiếm hơn một dòng.
- `SearchBox` — ô tìm một dòng có icon, đặt **cùng hàng** với bộ lọc.
- `Segmented compact` (44pt) cho 2–3 lựa chọn ngang; `Field compact` / `lines` cho biểu mẫu dày (ô ngắn xếp 2 cột).
- Nút lớn toàn chiều ngang (`Button`, `PrimaryButton`) chỉ dành cho **bước tiếp theo duy nhất** của màn.

**Công cụ phụ trên màn làm bài** (danh sách câu hỏi, xem lời thoại/bản dịch, nhờ AI giải thích, phát lại, bỏ lưu…) dùng icon (`iconOnly`) hoặc `ActionButton` gọn trong `ActionRow`, đặt cạnh dòng trạng thái ("Câu 3/20") — không bao giờ là nút to toàn chiều ngang. Nút `Button` to chỉ dành cho bước tiếp theo duy nhất. Đáp án trắc nghiệm dùng `OptionButton` (`components/option-button.tsx`) ở mọi màn.

**Màn có hộp thoại "Rời bài?" (`usePreventRemove`: làm bài luyện, thi thử, cuộc gọi giọng nói):** không dùng nút Quay lại native của iOS. Khi JS từ chối thoát ("Học tiếp") sau khi UIKit đã bắt đầu pop, thanh header bị mất hẳn (không nút quay lại, không tiêu đề) — lỗi đã gặp ở màn luyện tập. Dùng `guardedBackOptions(guard)` (`components/guarded-back.tsx`): nút Quay lại tự vẽ gọi `router.back()` từ JS, và tắt vuốt-quay-lại khi đang chặn. Hoặc ẩn header native (`headerShown: false`) rồi dùng `HeaderBack`. `tests/guarded-back.test.tsx` quét mã và đỏ nếu một màn có `usePreventRemove` mà thiếu một trong hai cách.

Mẫu tham khảo: Sổ tay (`vocabulary-notebook.tsx`), Thời khóa biểu (`schedule.tsx`).

## 5. Biểu mẫu và công tắc

- Nhóm ô nhập theo **thẻ có tiêu đề** (xem `word.tsx`: Từ vựng / Nghĩa và cách dùng / Ví dụ / Của riêng bạn). Ô một dòng cao 46, ô nhiều dòng 2 dòng (`lines={2}`).
- Công tắc dùng `ToggleRow` (`components/toggle.tsx`): cả dòng là vùng bấm, nền navy khi bật. **Không dùng** `@expo/ui` `Switch` (lỗi khoảng cách).
- Mọi `KeyboardAvoidingView` đặt `behavior` chạy được trên Android (`"height"`).

## 6. Danh sách hay thẻ?

| Nội dung | Trình bày | Component |
|---|---|---|
| Có **ảnh bìa** hoặc nhiều thuộc tính (bộ từ, đề thi, phòng) | **Lưới thẻ 2 cột**, ảnh 16:10 trên cùng, tên + dòng phụ bên dưới | `CardGrid` + `CoverCard` (`components/cards.tsx`) |
| Mục có tiêu đề + mô tả + số liệu, không ảnh (chuyên đề, chủ đề, lịch sử) | **Thẻ mềm một cột**, cách nhau 8pt | `CardList` + `ListCard`/`Row`/`PickRow` |
| Danh sách dài, đồng nhất, chủ yếu chữ (từ trong sổ tay, nhật ký) | thẻ mềm mỏng hoặc hàng gọn; **không** kẻ ngang dày đặc | `PickRow` |
| Cài đặt/liên kết nhóm (Hồ sơ, Khám phá) | **một thẻ bo góc, các dòng ngăn bằng đường mảnh** (kiểu iOS grouped) — chỉ trường hợp này dùng đường kẻ | `ListGroup` |

- Nhãn đè lên ảnh bìa bị che chữ trong ảnh: đặt danh mục xuống dòng phụ (“TOEIC · 788 từ”), không phủ lên ảnh.
- Ảnh từ Google Drive đi qua `mediaUrl(url, "image")`; luôn có màu nền dự phòng khi ảnh chưa tải.

## 6b. Số liệu

- Thời lượng học: `formatMinutes` / `wholeMinutes` (`features/format-duration.ts`) — làm tròn phút nguyên, “2 giờ 5 phút”. Không in số thập phân.
- XP, điểm dự đoán và độ khó do server tính; app chỉ hiển thị.

## 7. Trợ lý nổi (bong bóng chat)

- `AssistantBubble` (mount một lần trong `_layout.tsx`): nút tròn vàng 56pt ở góc phải, nằm trên thanh tab ở 5 tab; chỉ hiện với học viên đăng nhập có cờ `ai_voice`. Ẩn trên màn làm bài (thi, luyện tập, ngữ pháp, flashcard, quiz, trận đấu), cuộc gọi giọng nói, đăng nhập/giới thiệu (`bubbleHidden`).
- Bấm → mở `/assistant` dạng sheet: tiêu đề (lịch sử, cuộc trò chuyện mới, đóng), bong bóng tin nhắn (bạn: navy, phải; trợ lý: xám, trái; lỗi: đỏ), câu hỏi gợi ý, ô nhập dán đáy (gọi giọng nói, micro, nhập, gửi/dừng).
- Sheet chứa ScrollView: giữ `collapsable={false}` cho khung ngoài và tiêu đề, và `contentInsetAdjustmentBehavior="never"`, nếu không tiêu đề bị đè.

## 8. Chuyển động và trợ năng

- Dùng `PressableScale`, `ScreenEnter`, `useListEnter` (`components/motion.tsx`); không dùng `Pressable` trần (test `ui-rules` kiểm tra). Mọi animation tôn trọng Reduce Motion.
- Mỗi icon tab có biến thể chọn/không chọn khác nhau.
- Mỗi màn mới trong `src/app/` được `tests/screens.audit.test.tsx` kiểm tự động (khách/học viên × đang tải/lỗi): không “undefined”/“NaN”, vùng chạm ≥ 44pt, chữ ≥ 11pt.

## 9. Việc cần làm khi thêm/sửa màn hình

1. Chọn khung (mục 3) và nút quay lại đúng chỗ.
2. Đặt tìm kiếm + lọc cùng một hàng; thao tác phụ vào `ActionMenu` (mục 4).
3. Chọn kiểu trình bày danh sách theo bảng mục 6.
4. Dùng token màu/chữ/bo góc, không viết cứng giá trị lặp lại.
5. Chạy `cd mobile && npm run typecheck && npm run lint && npm test` (và `npm run bundle:check` nếu thêm import native).
6. Xem thực tế trên iPhone 13 simulator (và Android nếu có); ghi vào `mobile/docs/VERIFICATION.md` phần đã kiểm / chưa kiểm.

## 10. Bản đồ file

| File | Nội dung |
|---|---|
| `src/core/theme.ts` | màu, bo góc, font |
| `src/components/ui.tsx` | `Button`, `Card`, `Copy`, `Title`, skeleton, `ui` styles |
| `src/components/figma-ui.tsx`, `auth.tsx` | nút/ô nhập theo Figma cho đăng nhập và onboarding |
| `src/components/dash.tsx` | `TabScreen`, `HeaderBack`, thẻ tổng quan, `ListGroup` |
| `src/components/sheet-ui.tsx` | `PageScreen`, `SheetBody`, `PickRow`, `Segmented`, `StateBlock` |
| `src/components/detail.tsx` | `Detail`, `Field`, `Chips`, `Row`, `CardList`, `BackLink` |
| `src/components/actions.tsx` | `ActionButton`, `ActionRow`, `ActionMenu`, `SelectField`, `SearchBox` |
| `src/components/cards.tsx` | `CardGrid`, `CoverCard`, `ListCard` |
| `src/components/toggle.tsx` | `ToggleRow`, `SwitchTrack` |
| `src/components/assistant-bubble.tsx`, `src/app/assistant.tsx` | bong bóng và màn chat |
| `src/components/motion.tsx` | `PressableScale`, `ScreenEnter` |

## Kiểm chứng giao diện (không đoán)

Một màn hình chỉ được coi là xong khi: (1) mỗi nút có test bấm thật, (2) lỗi đã sửa có test đỏ khi bỏ bản sửa (kiểm tra đột biến), (3) đã chạy trên máy ảo, chụp ảnh và không có crash mới. Chi tiết ở mục "Quy tắc kiểm chứng" trong `docs/agents/mobile-app.md`. Bẫy đã gặp: lớp trang trí (quả cầu, vòng tròn lan toả) phải có `pointerEvents="none"` để không chặn chạm vào nút ở dưới; nút quay lại không được chỉ gọi `router.back()` vì màn mở bằng liên kết không có lịch sử.
