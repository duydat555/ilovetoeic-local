# ILOVETOEIC mobile — React Native + Swift

Ứng dụng local cho iOS và Android, dùng Expo SDK 58, React Native 0.88, TypeScript và Swift. Thiết kế lấy hệ màu navy/vàng, linh vật và 5 tab từ Figma ILOVETOEIC iOS. Không dùng Flutter.

## Chạy trên iPhone 13

Backend local đang dùng cổng 8000, website local dùng cổng 5173.

```sh
cd mobile
npm ci
npx expo prebuild
npm run ios -- --device 334B67DC-9B6E-4036-A519-AE13CA3DB6CA
```

Để mở lại app đã build:

```sh
cd mobile
npm start -- --localhost
```

Mở ILOVETOEIC trong Device Hub. Swift module cần development build; Expo Go không chứa module riêng của dự án.

## Android

```sh
cd mobile
npm ci
npx expo prebuild
npm run android
```

Máy hiện đã cài JDK 21 và Android SDK. Nếu shell chưa nhận SDK/JDK:

```sh
export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home
export ANDROID_HOME=/Users/spiderboy/Library/Android/sdk
npm run android
```

Build APK debug không cần emulator:

```sh
cd mobile/android
./gradlew assembleDebug
```

APK: `android/app/build/outputs/apk/debug/app-debug.apk`. Đây là APK debug nhiều kiến trúc, cần Metro khi chạy, không phải bản phát hành.

## Cấu hình local

Mặc định iOS Simulator gọi `127.0.0.1`; Android Emulator gọi `10.0.2.2`. Có thể khai báo `.env.local` từ `.env.example`, rồi khởi động lại Metro:

```dotenv
EXPO_PUBLIC_API_URL=http://127.0.0.1:8000/api/v1
```

Các biến `EXPO_PUBLIC_*` nằm trong app; tuyệt đối không đặt secret vào đó. App từ chối origin bên ngoài loopback/mạng riêng. Để thử điện thoại Android qua USB, dùng `adb reverse tcp:8000 tcp:8000`, `adb reverse tcp:5173 tcp:5173` và cấu hình URL `127.0.0.1`. Thiết bị thật khác cần địa chỉ máy phát triển có thể truy cập trong LAN; không thay bằng server production.

## Phần đã triển khai

| Luồng | Cách triển khai |
|---|---|
| 5 tab Tổng quan / Luyện tập / Đề thi / Từ vựng / Cá nhân | React Native, điều hướng native; Liquid Glass hệ thống trên iOS hỗ trợ |
| Thư viện đề, tìm theo tên/năm | API local hiện có, danh sách ảo hóa |
| Luyện Part 1–7, Level 1–5 và luyện đề | Câu hỏi thật từ backend; giữ đoạn văn, hình, âm thanh và giải thích |
| Chọn đáp án, kiểm tra, chuyển câu, kết quả | React Native; phản hồi Swift trên iOS |
| Lưu và xem lại câu hỏi | Lưu riêng theo tài khoản trên thiết bị; có hình, audio và đáp án khi xem lại |
| Đăng nhập / khôi phục phiên / đăng xuất | API chung với web, token trong SecureStore |
| Sổ tay và flashcards | Đọc sổ tay tài khoản; phát âm và lưu trạng thái đã nhớ qua API |
| Ghi kết quả luyện tập | API activity + study attempt hiện có, batch tối đa 50, retry cùng mã lượt làm |
| Thi thử, Grammar, Shadowing, Arena, trợ lý, lịch học, BXH, cài đặt | Màn React Native gọi API trực tiếp; các luồng có đăng nhập chưa được kiểm chứng toàn bộ |

Mobile chỉ dành cho học viên, không có route giáo viên/admin và không nhúng web. Các luồng cần tài khoản, dịch vụ AI hay micro vẫn phụ thuộc backend và quyền của tài khoản. Xem giới hạn kiểm thử trong `docs/VERIFICATION.md`.

## Cấu trúc

```text
mobile/
  src/app/                 # Route layouts, 5 tab và các màn chi tiết
  src/components/          # Design primitives, Boneyard, audio, kính native
  src/core/                # Theme, session, HTTP adapter, bookmarks, feature flags
  src/services/            # API ngân hàng câu hỏi và sổ tay
  src/features/            # Ghép đề, ghi bài luyện, điều hướng web local
  modules/toeic-native/ios/# Swift: trợ năng và phản hồi trả lời
  plugins/                 # Cấu hình native được giữ qua prebuild
  assets/brand/            # Linh vật Figma và app icon mới
  assets/fonts/            # Be Vietnam Pro + giấy phép OFL
  tests/                   # Kiểm tra API dùng chung, bookmark, URL, đăng nhập
  docs/                    # Kiến trúc, nguồn tham khảo và kiểm chứng
packages/shared/src/       # Hợp đồng TypeScript, HTTP, bookmarks dùng chung với web
```

`ios/` và `android/` là kết quả Expo prebuild, không commit. Sửa Swift tại `modules/`, sửa cấu hình qua `app.json`/`plugins/`, rồi build lại native. Web React 18 và mobile React 19 có cây dependency độc lập; không ép hai app dùng cùng bản React.

## Kiểm tra

```sh
cd mobile
npm run lint
npm run typecheck
npm test
npm run bundle:check
npx expo-doctor
cd ../client
npm run build
node --test tests/saved-questions.test.mjs
```

Kết quả và giới hạn cụ thể nằm trong [docs/VERIFICATION.md](docs/VERIFICATION.md). Nguồn Figma, API Apple và tham khảo developer nằm trong [docs/DESIGN-AND-NATIVE.md](docs/DESIGN-AND-NATIVE.md).

Từ vựng/Cá nhân đã dùng khung Figma chung. Sổ tay mới: `/vocabulary-notebook`; tạo/sửa chủ đề: `/vocabulary-topic`; chọn lượt ôn: `/vocabulary-study`. Ba chế độ hiện có là thẻ ghi nhớ, chọn nghĩa và gõ từ. Các màn này gọi API trực tiếp và giữ bản nháp/câu hiện tại để thử lại khi lưu lỗi. Xem `docs/VERIFICATION.md` để phân biệt phần đã kiểm tra và phần còn thiếu.
