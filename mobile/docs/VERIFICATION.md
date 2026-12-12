# Verification — 2026-11-17

## Passed

- Mobile lint: `npm run lint` passes with no warnings.
- Mobile TypeScript: `npm run typecheck`.
- Jest: 3 suites, 22 tests. Covers HTTP token/header injection and API errors, corruption-safe bookmarks, local origin/path validation, login validation/failure UI, batches capped at 50 answers, and retaining attempt identity after a partial synchronization failure. Tests do not log into a real account or write to a database.
- Native iOS development build: Expo SDK 58, React Native 0.88.1, Xcode 27.2, iPhone 13 on iOS 27.2. The project-owned Swift module is compiled and included in the generated Expo module provider.
- Native Android debug APK: `assembleDebug`, JDK 21, Android SDK, arm64/ARMv7/x86/x86_64. The first build reported `BUILD SUCCESSFUL`, 583 tasks, in 11m 51s. This universal development APK requires Metro; it is not a release distribution.
- Both platform JavaScript bundles compile through Expo export.
- Existing web production build passes after the shared extraction; existing Tailwind and chunk-size warnings remain.
- Existing saved-question regression suite: 3 tests pass.
- Backend root responds HTTP 200; public Level and test endpoints return real local data. No production API, schema migration, deployment or database maintenance action was used.

## Device Hub

Directly tested on iPhone 13 in portrait and landscape:

- Initial overview and all five native tabs; real Level summary and test catalogue; guest vocabulary/profile.
- Actual system Liquid Glass and native tab selection.
- Part 1 image, audio playback and position for a 26-second source, answer selection, correctness feedback, explanation and next question.
- Leave-practice confirmation and cancelling it.
- Saving a question, changing screens, finding the saved item, and opening full review with image/audio/options.
- Native login screen. Form validation and failed credentials are tested with mocks; no learner credentials were used.
- White status content on navy, Vietnamese fonts, readable native back labels, automatic detail-scroll insets and landscape safe areas.

These checks caught and fixed a route collision between the practice tab and runner. The runner now uses `/practice-runner`. They also caught content hidden under native headers and an internal tab name appearing in the back button.

## Limits and remaining warnings

- The app contains native screens for timed exams, grammar, listening/Shadowing, Arena, assistant, schedules, rankings and settings; it does not embed the local web app. Their authenticated workflows, microphone capture and account-specific results have not all been verified end-to-end with a real learner account. Presence of a screen is not a claim of complete feature parity.
- No physical phone, Android emulator or iPad runtime was tested. Android compilation and both bundles pass; this does not prove every device/OS combination works.
- Practice drafts remain in memory until submitted. Force-quit recovery is not yet implemented. The leave warning is explicit; saved questions are persistent.
- Bookmarks are account-scoped on this device and do not automatically sync with browser storage or another phone.
- Expo Doctor: 19/20 checks pass. React Native Directory flags `react-native-render-html` as unmaintained. It preserves the existing TOEIC rich-text content and was exercised on the simulator; audit or replace it before production rollout. The project-owned Swift module is excluded from public-package metadata lookup because it is local source. The maintenance warning has not been suppressed.
- The iOS build reports an upstream Expo warning about an internal `CoreModule`; the app and project-owned Swift module compile and run.
- The existing web startup browser suite fails its missing-App-module case: the App chunk is requested twice instead of once. The same failure was reproduced on the changed app at port 5175 and a separately built baseline at port 5176 with the original HTTP/bookmark implementations restored and the original current type definitions. Baseline chunk: `App-s2TK9Qp7.js`. This pre-existing failure is not reported as a pass and was not changed by the mobile task.

## Re-run

See `../README.md`. For web startup regression, serve the production build on port 5175 and run `client/tests/startup.browser.mjs` with Playwright; it injects synthetic failures and API fixtures locally.

## 2026-11-20 — Practice and test-library continuation

- Replaced the old Practice tab with the Figma practice hub, its original listening banner assets, and feature-aware entry cards.
- Added `/practice-levels`, `/practice-rules`, `/part-status`, and `/test-setup`. Level statistics come from `/practice-by-level/stats`; Part counts and history use existing API contracts. Clear-history actions are scoped to Part/Level and require a user confirmation in the app.
- Test library uses a virtualized native list, search, year filters and account history. The mode sheet selects exam/practice and question scope. Reading is 100 questions/75 minutes for a full source, Listening 100/45; selected Part practice remains separate from a complete Level.
- Verified on Device Hub iPhone 13/iOS 27.2 with the real local API: 75 tests loaded, year filtering, Part 5 Level counts, Reading selection, 100-question runner, timer and leave confirmation. No learner credentials or authenticated delete operations were exercised.
- TypeScript, ESLint and 30 Jest checks passed. The new interaction tests cover scope selection and recovery after a failed source load; countdown checks cover startup and expiry boundaries. Both iOS and Android bundle export passed.
- Fixed native raw-whitespace render warnings and stabilized rich-text props during timer updates. New screens continue to use native navigation and system Liquid Glass tabs. No teacher/admin route is present.
- Not covered in this continuation: all L/D runner, annotation and result variants, force-quit draft restoration, and authenticated end-to-end synchronization. Other student feature tabs still need the remaining Figma batches.

## 2026-11-20 — Vocabulary and profile continuation

- Both remaining tabs now share the Figma header, typography, grouped rows and native tab bar. Vocabulary uses bundled original Figma fox/sticker assets from T-01, node `140:20059`; Profile follows C-01 `147:27297`. No guest streak, due date or learning progress is invented.
- Added searchable `/vocabulary-notebook`, personal topic creation/editing and confirmed deletion, plus `/vocabulary-study` and `/vocabulary-quiz`. Topic editing follows T-07; study setup adapts T-34. Supported modes in this continuation: flashcards, choose meaning and type the English word. Source words are loaded through authenticated API calls, not web embedding.
- Flashcards and quizzes keep a fixed deck while updating remembered status through `PUT /vocabulary/{id}`. Failed writes keep the answered card available to retry. Topic save failures preserve the name, selection and topic ID. Profile saves preserve the family name field.
- Device Hub iPhone 13/iOS 27.2: visually checked both new tabs and the vocabulary banner; pressed guest review action and observed the login screen. Screenshot: `screenshots/iphone13-profile-figma.png`. No learner credentials were supplied; authenticated topic writes/deletion and vocabulary study were exercised with mocks, not a real account.
- TypeScript, ESLint and 36 tests across 9 suites passed. Added checks cover review filtering, stable source order, unique answer options, topic membership, retrying failed recall saves and preserving a topic draft/ID after a failed creation. iOS and Android bundle exports passed. Existing local backend OpenAPI endpoint returned HTTP 200.
- No native dependency/configuration changed, so this continuation did not rebuild native binaries. Existing Swift and native Liquid Glass navigation remain in place. No teacher/admin screen or action was added.
- Remaining T/C work: full library/detail visual variants, topic merge and bulk import/delete, Leitner persistence/intervals, scramble/fill/listen/context/matching/rain games, avatar cropping, text-size/language preferences, account deletion (requires a learner backend contract), and authenticated end-to-end device checks. Notifications/reminder/password/feedback screens remain available through the existing native routes; their complete Figma variants are not claimed finished.

## 2026-11-20 — Overview fidelity correction

- Re-read O-01 `29:497` and O-02 `29:594` in Figma. Corrected missing banner dots (bundled original 40×8 SVG), numbered task columns, navy dividers, 80pt task geometry at normal text size, section counts and the “Xem tất cả” action. Kept 192pt header / 152pt sheet overlap / 176pt banner / 28pt section gaps / 168×160 progress cards.
- Overview opts into native system typography (SF Pro on iOS, system sans on Android); other tabs retain their existing bundled fonts. Its header stays fixed above the scrolling sheet so white status content stays on navy. The real Apple Liquid Glass tab bar is unchanged.
- Guest state preserves three tasks and four progress-card slots. Unknown personal values display em dashes; no Figma account name, score, streak or recall counts are copied into runtime data. Practice quantity comes from the selected Part/Level summary; recall and listening counts come from existing notebook/wrong-question APIs.
- Verified on Device Hub iPhone 13/iOS 27.2: first viewport, banner assets, task positions, progress cards, bottom grouped links and pinned header after scrolling. SHA-256 checks confirmed all four existing banner asset files exactly match the Figma downloads. Screenshot: `screenshots/iphone13-overview-figma.png`.
- TypeScript, ESLint, 38 tests (10 suites), and both native bundle exports passed. New dashboard checks exercise guest login actions, API-provided task quantities, real notebook counts, and restricted task visibility. No real learner account was used; signed-in chart rendering is not claimed visually checked in this correction. “Đang học” remains omitted pending a student destination/backend contract.

## 2026-11-20 — UI audit suite, tab icons and motion

- Added `tests/screens.audit.test.tsx` (+ `tests/helpers/ui-audit.ts`): renders every route (55 screens + 5 tabs) as guest and signed-in learner, while data is loading and after a failed request, and fails on React errors, tappable elements without a name/role, touch targets under 44pt, text under 11pt, "undefined"/"NaN" in text, non-hero gradients. `tests/ui-rules.test.ts` statically enforces: no sparkle icons, only the hero gradient, no IT jargon in learner text, shared `PressableScale` instead of bare `Pressable`, and a distinct selected/unselected tab icon. `tests/setup.ts` stubs Reanimated, haptics, audio, storage for Jest.
- Defects found and fixed: banner buttons at 40pt (now 44pt); "Part NaN · Level NaN" on an invalid Part/Level link; stray whitespace string inside a `View` in the microphone control (native crash); unguarded empty API shapes in features, grammar, progress, listening lesson and level questions.
- Tab bar: each tab uses an outline icon when idle and a filled icon when selected (SF Symbols default/selected pair; native Liquid Glass untouched).
- Motion: `components/motion.tsx` is the single contract — `PressableScale` (spring press + light haptic), `ScreenEnter`, `useListEnter` (staggered entrance, fade-out and layout shift when a row is removed). Honors Reduce Motion. Notifications animate in/out; state blocks and page bodies fade in.
- Verified: TypeScript, ESLint, 282 Jest tests (16 suites), iOS + Android bundle export; visually on iPhone 13 / iOS 27.2 simulator (notifications page and Practice tab with the filled selected icon). Press/exit animations were not recorded on video; Android and physical devices were not run.

## 2026-12-11 — Student parity (WP-A..E) + icons

Environment: iPhone 13 simulator, iOS 27.2 (Device Hub), local backend in Docker (`http://127.0.0.1:8000`, `/api/v1/status` 200), Metro on 8081 (stopped afterwards). This pass was limited: the simulator could only be driven by `simctl` (deep links, screenshots); no tap/keyboard automation was available, and no approved learner account existed. Most new flows are therefore NOT verified at runtime.

Verified on the simulator
- `npx expo prebuild --platform ios --clean` and `npx expo run:ios` build succeeded (0 errors, 1 known upstream `CoreModule` warning) with the new `app.json` (icon set, splash image, expo-image-picker plugin). The app installs and launches.
- Home-screen icon (light): new navy/yellow book icon renders correctly (`screenshots/qa-icon-light.png`).
- Splash: navy background with the yellow book mark (`screenshots/qa-splash1.png`).
- Guest launch: Tổng quan (`screenshots/qa-launch-guest.png`).
- Ranking-identity gate (WP-E): a signed-in student left on the simulator with an invalid ranking name was redirected to "Hoàn thiện tên Học sinh" with both fields and the save button laid out correctly (`screenshots/qa-ranking-identity-gate.png`). Guest opening `/ranking-identity` shows the login prompt (`qa-ranking-identity.png`).
- Practice runner as guest (`/practice-runner?part=5&level=1`): question 1/451, options, disabled check button, header not covered (`qa-practice-runner.png`). Practice-levels as guest: no recommendation card (correct, signed-in only) (`qa-practice-levels.png`).
- Guest login walls render correctly (no red box) for: attempt-review, vocabulary-quiz, vocabulary-match, vocabulary-notebook, vocabulary-bulk-add, vocabulary-study, listening, listening-notes, grammar, voice-conversation, account, schedule, wrong-questions (`screenshots/qa-*.png`).
- No red boxes or React errors appeared in the Metro log. Only LogBox warnings "Route X has no presentation option, shown as a modal because a modal screen is below it" appeared; they come from deep-linking several routes in a row on top of a formSheet and were not reproduced from normal navigation.

NOT verified (still open)
- Every signed-in flow: practice-runner evidence panel / key vocabulary save / "Nhờ AI giải thích" / long-press lookup, practice-levels recommendation card, attempt-review, vocabulary-quiz new modes (recall, scramble, fill, cloze, guess), vocabulary-match, notebook multi-select delete, bulk-add sheet, listening library filters / skill picker / mix / notes screen, lesson long-press and shadowing replay, grammar wrong-review / navigator / save word, voice settings sheet, announcement popup, avatar picker, schedule edit, ranking-identity submit. Reason: a throwaway account registered on the LOCAL backend lands in `pending` approval, and approving it needs an admin or direct DB edits, which were not allowed. docs/agents/local-docker.md describes no sanctioned test account. (Throwaway local account `qa.mobile+<timestamp>@example.com` was created and left pending.)
- Any tap, long-press, scroll, keyboard overlap, and the `ranking-identity` Android back block.
- Dark and tinted app icons (`simctl ui appearance dark` did not change the home screen), Android adaptive/monochrome icons, Android runtime, physical devices.
- Typecheck, lint and Jest were not re-run in this pass (no source changes were made); the coordinator's run (57 suites / 532 tests) stands.

Bugs found and fixed in this pass: none (no source files were changed).

### Interactive QA pass 2 (agent #1, 2026-12-11, iPhone 13 simulator, local test student)

Driven by a CGEvent tap tool (Accessibility granted). Screenshots: `screenshots/qa2-*.png`. The pass ended early: the host Mac screen locked at about 01:32, after which synthetic input was swallowed (lock screen showed instead of the simulator). Nothing was typed into the lock screen. Everything after that point is NOT verified.

| Flow | Result |
|---|---|
| Login with approved test student | pass |
| Ranking-identity gate: invalid `Qa` shows "Tên phải đúng cú pháp..."; `Qa_K38` accepted, lands on Tổng quan | pass (`qa2-01..03`) |
| Announcement popup (existing "Đang cập nhật hệ thống XP"), dismiss "Đã hiểu" | pass (`qa2-04`) |
| Account avatar: pick from library, square crop, preview "Ảnh mới chưa được lưu", Hủy restores initials, pick again + "Lưu ảnh đại diện" persists (header avatar updates) | pass (`qa2-05..07`) |
| Schedule: create session, "Sửa buổi học" prefilled inline, minutes `5` disables save (client validation, no message), `45` saves and list shows "45 phút" | pass (`qa2-08..13`); server-400 message path stays Jest-only |
| Practice-levels recommendation card ("Gợi ý cho bạn", Part 1 · Level 1, "Luyện ngay") | pass (`qa2-14`) |
| Practice-runner Part 5: answer, check, explanation, key vocabulary, "Lưu" -> "Đã lưu" | pass (`qa2-15..17`) |
| "Nhờ AI giải thích" with ai-service offline | pass: red "Máy chủ AI chưa sẵn sàng." plus "Thử lại" (`qa2-18`) |
| Evidence panel (needs a question with evidence data), Part 7 passage, long-press lookup, attempt-review | UNVERIFIED (screen locked) |
| Grammar run / wrong-review / navigator / vocab Lưu, voice settings sheet + persistence, voice call failure | UNVERIFIED (screen locked) |
| Keyboard overlap (hardware keyboard was attached, soft keyboard never shown), LogBox "shown as a modal" warning | UNVERIFIED for soft keyboard; no such warning appeared in Metro log during the flows above |

Bug found and fixed: on the schedule screen the week card and the add/edit form card used the canvas colour while `Field` inputs and unselected `Chips` also use canvas, so inputs, the notes box and unselected chips (Tuần trước/Tuần sau, activity chips) were invisible (`qa2-09` before, `qa2-10` after). Both cards now use a white surface with a border. The same Field/Chips-on-canvas-Card pattern may exist on other screens; check them in the next pass.

Observations (not fixed): after choosing an avatar the account page scrolls about 100pt so the preview sits partly under the header until pulled down; the profile card on Cá nhân shows a generic icon while the header shows the avatar. Tooling note: the macOS Vietnamese input method (OpenKey, Telex) rewrites synthetic key events ("ex" becomes a tilde e); typing `exx` yields `ex`.

### Interactive QA pass 3 (agent #2, 2026-12-12, iPhone 13 simulator, local test student)

Driven by the CGEvent tool (Accessibility granted); text was pasted through the sim pasteboard (long-press, Paste) because OpenKey rewrites typed text. Screenshots: `screenshots/qa3-*.png` (20 files, downscaled). Metro had no red errors; ai-service was offline.

| Flow | Result |
|---|---|
| WP-A Part 7 passage: answer, check, evidence panel ("Dẫn chứng", paraphrase), key vocabulary list | pass (`qa3-02`) |
| WP-A long-press on passage -> dictionary with word chips | pass (`qa3-01`) |
| Practice set (Part 6, 16 q) finish -> result "6/16" saved; History row -> "Xem lại bài" attempt-review (Part breakdown, "Luyện 10 câu sai", filters) | pass (`qa3-03`, `qa3-04`) |
| attempt-review "Nhờ AI giải thích" with ai-service offline -> "Máy chủ AI chưa sẵn sàng." + "Thử lại" | pass (`qa3-05`) |
| attempt-review evidence panel inside the review list | UNVERIFIED (only the explanation text and AI button were seen) |
| WP-D grammar: wrong/right answers, vocab "Lưu" -> "Đã lưu", navigator sheet (filters, jump to Câu 8) | pass (`qa3-06`) |
| Grammar leave and return: answered state kept ("Đúng 1/3"); it reopens at Câu 1, not at the last position | pass, minor observation |
| Grammar "Ôn câu sai": count drops after a correct re-answer; "Xóa lịch sử câu sai" confirm dialog then cleared | pass (`qa3-07`) |
| Voice settings sheet: persona, style, speed 1.2x, subtitles toggle; kept after leaving the screen and after an app restart | pass (`qa3-08`) |
| Voice call start / failure with ai-service offline | FAIL in simulator: see "Native crash" below. Offline-server message UNVERIFIED |
| WP-B bulk add: paste 5 lines, translate (one line "Từ điển đang bận" shown with edit/retry), "Lưu 4 từ vào sổ tay" | pass (`qa3-09`, `qa3-10`) |
| Vocabulary modes recall (wrong path), scramble (tiles, correct path), fill (correct), cloze (wrong path), guess (hint + "Mình chưa nhớ") | pass (`qa3-12`, `qa3-13`) |
| Vocabulary-match full game 6/6 incl. a wrong pair (streak reset) and summary | pass (`qa3-14`) |
| Notebook multi-select: "Chọn nhiều từ", select 3, confirm "Xóa 3 từ?", list shows 3 left (only words added by this test deleted) | pass (`qa3-15`) |
| WP-C listening: TOEIC chip shows Part chips + "Đề thi" test picker, Test 3 + Part 2 filters, "Đổi bài khác" reshuffles the random mix, skill picker (Shadowing) persists across app restart, difficulty sort shows "Dễ" first | pass (`qa3-16`) |
| Listening: category picker ("Đề ETS 2026 (40)") | pass; "Cần ôn" status chip and the Cần ôn row UNVERIFIED (no due lessons for this account) |
| "Ghi chú của tôi": note added in a lesson ("Đã lưu ghi chú."), listed on the notes screen, tapping it opens the lesson at the sentence | pass (`qa3-17`) |
| Lesson long-press on the English sentence -> dictionary | pass |
| Shadowing "Bắt đầu nói" / "Nghe lại giọng mình" | FAIL in simulator (same native crash); replay UNVERIFIED |
| Schedule: invalid minutes now shows "Số phút phải từ 10 đến 180." (inputs and chips visible) | pass after fix (`qa3-19`) |
| Profile tab card shows the avatar | pass after fix (`qa3-18`) |
| Soft keyboard covering inputs (bulk-add, grammar, schedule) | UNVERIFIED: Device Hub kept the hardware keyboard attached; cmd+K and cmd+shift+K did not show the software keyboard |
| Content under native headers | pass on every screen seen (no content hidden under headers at rest) |
| Account page: preview hidden under the header after picking a photo | NOT FIXED (see below) |

Native crash (not fixed): in the simulator, "Bắt đầu trò chuyện" (voice) and "Bắt đầu nói" (shadowing) terminate the app right after microphone permission is granted: `NSException ... required condition is false: IsFormatSampleRateAndChannelCountValid(format)` from expo-audio's `AudioStream.start()` (`inputNode.installTap` with the hardware input format, which has 0 Hz when the simulator has no usable input). It reproduced three times. It cannot be caught from JavaScript. Real devices have a valid input, but the same exception can occur on a device while a phone call or another app holds the microphone. Suggested follow-up (not done here, needs a decision): patch expo-audio or guard `useAudioStream` start behind a native check of the input format. The shadowing/voice mic path therefore has NOT been exercised at runtime.

Bugs found and fixed
1. Inputs and unselected chips were invisible on any canvas-coloured Card (the pattern from pass 2 exists in many screens because `Field`/`Chips` use the canvas colour). Fixed at the source: `ui.input` and `ui.chip` now have a 1 px `colors.border` border (selected chips use navy). Regression test in `tests/schedule-contrast.test.ts`. Commit `13919bf`.
2. LogBox "Route X has no presentation option, so it is shown as a modal because a modal screen is below it" appeared during normal use: `vocabulary-quiz`, `vocabulary-match` (and `flashcards`) are only opened from the `vocabulary-study` formSheet. They are now declared `presentation: "modal"` with a visible "Đóng" button (before, the only way out was swiping the sheet). Regression test added. Commit `13919bf`.
3. Schedule form: invalid or empty fields silently disabled the save button. A message now explains the first problem (`features/schedule-validation.ts`, `tests/schedule-validation.test.ts`). Commit `fdc4c2e`.
4. Cá nhân profile card showed a generic icon instead of the avatar; it now shows the avatar when one exists. Commit `fdc4c2e`.

Not fixed / observations
- Account page scroll after picking a photo: the page is at offset 0 (about 100 pt too far) when the picker closes. A programmatic `scrollTo({y: -inset})` is clamped by React Native to the unadjusted content inset, so two attempts (scroll after 400 ms, Keyboard.dismiss) did not help and were reverted. Needs a different approach (for example render the avatar editor outside the scrolled content or use `contentOffset` through a native inset).
- History shows `completedAt` in UTC on the screens that format server timestamps without a time zone (for example "13:53" for a 20:53 local attempt): the API returns naive UTC strings and the app parses them as local time. Not fixed; affects `history.tsx`, `progress.tsx`, `xp-history.tsx`, `notifications.tsx`, `community.tsx`, `ranking.tsx`, `tests.tsx`. Needs a shared `parseServerDate` that appends `Z` when no offset is present, plus a check against what the API returns for each field.
- `usePreventRemove` dev warning ("`repeat` ... `preventRemove` is still `true`") appears when leaving an exam/practice/voice screen through the "Rời bài" dialog. The screen does leave; only the dev warning is noisy.
- Deep links opened while a formSheet is on top (for example `vocabulary-notebook` over `vocabulary-bulk-add`) render the new route as a modal with the route name as a header (`qa3-11`). Only reachable through deep links.
- Bulk add (`SheetBody` + `KeyboardAvoidingView`) and other formSheets do not use `automaticallyAdjustKeyboardInsets`; with the soft keyboard they may need a manual scroll. Not verifiable here.
- First tap after a screenshot or a scroll is sometimes dropped by the injection tool (re-send); not an app bug.

Test data left on the local account: one saved Part 6 practice attempt ("Test 1", 6/16), notebook words Error / order / schedule, one listening note ("street"), grammar local progress cleared, ranking name `Qa_K38`, schedule sessions from pass 2.

Checks: `npm run typecheck`, `npm run lint`, `npm test` (59 suites / 538 tests) green after the fixes.

2026-12-13: removed the account approval flow from mobile (register signs in directly via `session.register`, account-status/guard only for frozen/expired). Verified with Jest only (`npm run typecheck`, `npm run lint`, `npm test` 61 suites / 550 tests, `npm run bundle:check`); not run on a device or simulator, and not tested against the updated server.

## 2026-12-13 — Word form redesign and shared switch

- `/word` ("Thêm từ mới" / "Chi tiết từ vựng") is regrouped into four cards (Từ vựng, Nghĩa và cách dùng, Ví dụ, Của riêng bạn). `Field` gained `compact`, `lines` and `containerStyle`, so multiline inputs are 2 lines tall instead of 120pt; Phiên âm and Từ loại sit side by side.
- The `@expo/ui` `Host`/`Switch` (which stacked the two rows with broken padding) is replaced by `components/toggle.tsx` (`ToggleRow`, `SwitchTrack`): the whole row is the touch target, navy track when on, `colors.trackOff` when off, same look on iOS and Android, honours Reduce Motion. Also used in `/settings`.
- Verified on iPhone 13 / iOS 27.2 simulator (screenshots `word-redesign-1..3.png`): the layout and both switches toggling by tap. Jest: 62 suites / 553 tests, lint and typecheck clean. Android was not run; the edit form (`/word?id=…`) and `/settings` were not opened on a device.

## 2026-12-13 — Study-time display fix

- Overview showed "47 giờ 14.0999999999909 phút" because the server sums seconds into fractional minutes and the screens only did integer maths on them. New `features/format-duration.ts` (`formatMinutes`, `wholeMinutes`) rounds first and is used by the Overview weekly card and `/study-today`. The weekly-card header now wraps (`flexWrap`, `flexShrink`) so "/ goal" cannot overflow the card.
- Verified on iPhone 13 simulator (`overview-duration-fix.png`): "47 giờ 37 phút / 3 giờ 30 phút" on one line. Jest 63 suites / 557 tests, lint and typecheck clean. Android not run.

## 2026-12-13 — Back control moved to the header

- The centred "‹ Luyện tập" link/button (full-page screens, Practice levels, Notebook, two Grammar steps) is replaced by a top-left back pill inside the hero header (`HeaderBack`; `PageScreen` header 230pt, `TabScreen back` header 236pt). Grammar's in-page steps use a left-aligned `BackLink`.
- Verified on iPhone 13 simulator (`back-levels/prediction/notifications/notebook.png`). Jest 64 suites / 561 tests, lint and typecheck clean. Not opened on a device: Community, Activity, Skills (same `PageScreen`), the Grammar steps, Android.
- Metro showed a Reanimated "opacity may be overwritten by a layout animation" warning; it comes from existing entrance animations, not this change.

## 2026-12-13 — Assistant redesigned as a chat sheet with a floating bubble

- New floating `AssistantBubble` (one tap opens the assistant anywhere it is allowed) and a rewritten `/assistant`: chat bubbles, suggestion chips, history list with rename/delete icons, docked composer (voice call, compact mic, input, send/stop). Chat logic (streaming, abort, plan card, history) is unchanged. `SpeechInput` got a `compact` icon variant.
- Verified on iPhone 13 simulator (screenshots `chat-*.png`, `step1-2.png`): bubble on Overview above the tab bar; tap → sheet; tapping a suggestion sends it and shows the user bubble plus the red "Máy chủ AI chưa sẵn sàng." reply (ai-service offline). Fixed on the way: a formSheet laid the header under the scroll content (RNScreens "FormSheet with ScrollView" warning) → `collapsable={false}` + no automatic content insets.
- Jest: 65 suites / 575 tests (bubble visibility rules, suggestion send, send/stop button), lint and typecheck clean.
- Not verified: Android (modal fallback, keyboard `height` behaviour), soft keyboard over the composer (simulator used the hardware keyboard), voice dictation and voice call (the simulator crashes on microphone start, see 2026-12 QA notes), a real AI reply, history list/rename/delete, plan card inside the new bubbles.

## 2026-12-13 — Compact controls (stop stacking full-width buttons)

- New `components/actions.tsx` (`ActionButton`, `ActionRow`, `ActionMenu`, `SelectField`, `SearchBox`), `Segmented compact`. Applied to Notebook (reference), Schedule (16 buttons → header menu, week icon buttons, one row per session), Account, Part status, Listening library, Tests tab, Practice levels, History, Wrong questions, Vocabulary library/study/bulk-add/topic, AI flashcards, Dictionary, Word, Arena lobby. Behaviour, API calls and Alert confirmations unchanged; runner screens untouched.
- Verified on iPhone 13 simulator (screenshots `compact-*.png`): Notebook (+ the "+" menu), Schedule, Listening, Vocabulary study sheet, Tests tab, Practice levels, Vocabulary library. Jest 67 suites / 582 tests, lint and typecheck clean.
- Not seen on a device: Account, Part status, History, Wrong questions, AI flashcards, Dictionary, Bulk add, Vocabulary topic, Arena lobby (flag off for the QA account), Listening filter rows below the fold, Android. The floating chat bubble can sit over the right edge of list rows.

## 2026-12-13 — Cards instead of divider lists

- New `components/cards.tsx` (`CardGrid`, `CoverCard`, `ListCard`) and `CardList` in `detail.tsx`. `Row` and `PickRow` are now soft cards (no hairline dividers); `ListGroup` keeps its dividers (iOS grouped-settings pattern). Vocabulary library: 2-column cover-card grid (all 18 sets have covers) and, inside a set, a cover hero + numbered topic cards. Grammar, Arena history, Progress use `CardList`. Progress weekly total uses `formatMinutes`.
- Verified on iPhone 13 simulator (`cards-library.png`, `cards-set.png`, `cards-grammar.png`): library grid, set page, grammar topic cards. Jest 67 suites / 582 tests (the Overview audit test flaked once under load, passed on two reruns and a full rerun), lint and typecheck clean.
- Not seen on a device: Arena history/leaders, Progress cards after the change, Notebook word cards after the padding fix, Android.
- Design notes for contributors: `docs/agents/mobile-design.md`.
