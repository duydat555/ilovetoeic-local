# Web → mobile parity plan (2026-12-05)

Source: six read-only audits comparing `client/` (behaviour source of truth) with `mobile/`, field names verified against `server/app/routers/*`. Priorities: **P0** = mobile is wrong today (data lost, wrong score, cannot answer), **P1** = web feature missing, **P2** = polish.

Rules for every package (also in `docs/agents/mobile-app.md`):
- Student-only, no WebView/DOM components, no XP or TOEIC score computed on the device, honour feature flags.
- Use `PressableScale` (imported as `Pressable` from `components/motion`), Vietnamese learner text without IT jargon, touch targets ≥ 44pt, no gradients/sparkles.
- Every new `NativeTabs` icon / symbol needs an Android (`md`) equivalent. Keyboard handling must work on Android (`behavior="height"` or equivalent), not only iOS.
- Do not change the server or web client unless the package says so. Do not commit.
- Each package owns its files exclusively (list below). Need a change in someone else's file → describe it in the final report instead.
- Tests: jest-expo + @testing-library/react-native, style of `mobile/tests/*.test.tsx`, mocks in `tests/setup.ts`. `npm test` must stay green; new routes are covered by `tests/screens.audit.test.tsx` automatically.

Already done before the packages started (shared foundation):
- `features/practice.ts`: `choices(q)` always returns A–C for Part 2 and A–D otherwise, text `"(A)"` when missing; `hidesChoiceText(part)`; `choiceLabel(q, choice, revealed)` → `"Đáp án A"` for Parts 1–2 before checking.
- `components/question-media.tsx`: `QuestionAudio({uri, start?, end?, autoPlay?, locked?, onEnded?})`, 100 ms status updates.
- Installed `expo-keep-awake`, `expo-video`, `expo-image-picker` (native rebuild needed).
- `.github/workflows/mobile-release.yml` + `scripts/release-config.mjs` (release APK / iOS builds).

---

## WP1 — Platform foundation & cross-platform
Files: `src/app/_layout.tsx`, `src/app/(tabs)/_layout.tsx`, `app.json`, `src/core/api.ts`, `src/core/session.tsx`, `src/core/features.ts`, `src/features/student-routes.ts`, `src/components/detail.tsx`, `src/components/auth.tsx`, `src/services/progress.ts`, new `src/core/study-heartbeat.ts`, new `src/core/app-focus.ts`, `tests/ui-rules.test.ts`, new `tests/android-parity.test.ts`, `tests/study-heartbeat.test.ts`, `tests/session.test.tsx`, `tests/shared.test.ts`, `modules/toeic-native/index.ts`, `docs/agents/mobile-app.md`.
- P0 Study time never recorded: heartbeat counts only while AppState `active`, `POST /study-time/ping {seconds≤60, source}` every 30 s, flush on `background` (`source:"app_background"`). Web: `client/src/components/common/ActiveTimeTracker.tsx`. Signed-in only.
- P1 React Query `focusManager` + `onlineManager` wired to AppState/NetInfo-less fetch → refetch on return, pause polling in background.
- P1 Session: delete SecureStore token only on 401; network errors keep the token and expose retry; re-check `/auth/me` on AppState `active` (web `AuthContext.tsx:97-147`).
- P1 `setAudioModeAsync({playsInSilentMode:true, interruptionMode:"duckOthers", allowsRecording:false})` at launch so listening works with the iOS silent switch.
- P1 Android tab icons: distinct `md` selected pairs (`edit`→`edit_square`, `description`→`article`, `menu_book`→`auto_stories`, `person`→`account_circle`; check names in `expo-symbols/build/android/symbols.json`). Extend `ui-rules.test.ts` to check `md` too.
- P1 `app.json`: `android.blockedPermissions` SYSTEM_ALERT_WINDOW, READ/WRITE_EXTERNAL_STORAGE; expo-audio `enableBackgroundPlayback:false`; `android.softwareKeyboardLayoutMode:"resize"`.
- P1 Keyboard on Android: `auth.tsx` KeyboardAvoidingView `behavior` per platform; `Detail` wraps in KeyboardAvoidingView on Android.
- P2 Remove root `<StatusBar style="light"/>` conflict with per-screen styles (keep navy screens light).
- P1 `mediaUrl`: Google Drive `?id=`/`/d/<id>` → `${API_URL}/audio?id=` for audio; images → `https://lh3.googleusercontent.com/d/<id>` (web `client/src/services/api.ts:667-700`). Add `mediaUrl(url, kind?: "audio"|"image")`.
- P2 Routes: `/results?attemptId=` → `/attempt-review?id=`; `/vocabulary/:topicId` → `/vocabulary-library?topicId=`; `/attempt-review` gated by `mock_test` flag like web `/results`.
- Docs: toeic-native has an Android implementation (update the "Swift-only" wording).
Tests: heartbeat (fake timers: 30 s → ping 30; background → flush; inactive → nothing; guest → nothing); session 401 vs network error; AppState active → `/auth/me`; route mapping; android-parity static test (md pairs distinct and valid, blockedPermissions, every `KeyboardAvoidingView` sets a behavior on Android); mediaUrl Drive.

## WP2 — Practice by Level, wrong questions, saved, review
Files: `src/app/practice-runner.tsx`, `src/app/practice-levels.tsx`, `src/app/part-status.tsx`, `src/app/(tabs)/practice.tsx`, `src/app/wrong-questions.tsx`, `src/app/saved.tsx`, `src/app/review.tsx`, `src/services/learning.ts`, `src/services/practice-progress.ts`, `src/components/practice-cards.tsx`, new `src/services/practice-session.ts`, new `src/features/practice-groups.ts`, `src/features/practice.ts` (only below `choiceLabel`; keep `choices/hidesChoiceText/choiceLabel` signatures), tests `practice-runner.test.tsx`, `part-status.test.tsx`, `practice-levels.test.tsx`, `practice-sync.test.ts`.
- P0 Auto-save the result when the summary opens (web `PracticeRunnerPage.tsx:444-449`); button only for retry after an error, same attempt id; block leaving while saving.
- P0 Use `choices()` + `choiceLabel()` (Parts 1–2 hidden before checking) in runner and review.
- P0 After save/delete invalidate the real keys: `level-stats`, `attempts`, `wrong`, `wrong-level`, `dashboard-listening-wrong`, `summary`, `practice-summary`, `level-info`, `level`.
- P1 Wrong-retry metadata like web: `source:"wrong_practice", is_wrong_retry:true, wrong_source, selected_parts, selected_part, selected_level`; test practice `source:"test_practice"`.
- P1 Retry whole wrong queue: runner param `wrongSource=level` loads `/wrong-questions?source_type=level&part&level`, filters the Level set; "N câu sai" button on practice-levels / part-status.
- P1 Activity queue while practising: answers batched (≤50, same attemptId) flushed on AppState background and unmount (web `useQuestionActivityBatch.ts`).
- P1 Resume: `GET/PUT/DELETE /practice-sessions/{key}`, key `toeic-practice:level-{level}:{part}`, body as web (`sessionKey, attemptId, sourceType, level, partScope, currentGroupIndex, secondsSpent, answers, checkedGroupIds`). Not for wrong retries.
- P1 Group passage/audio questions (`test_id:passage_id`) and show transcript / translation / explanation after checking; request `response_format=v2` + merge `passages` as `client/src/services/api.ts:59-80`.
- P2 Round accuracy, Level default 3, average `toFixed(1)`, "Đã đạt" badge, restart button, clear-wrong scope respects the selected chip, scroll reset `key={groupIndex}`, pull-to-refresh.
Tests (given/when/then): auto-save without tapping (batch + PUT, `source:"level_practice"`, `accuracyRate:50`, invalidations); PUT fails → retry sends the same id; Part 2 null options → exactly A/B/C, text hidden before check; wrong retry shows only q2 and metadata `is_wrong_retry:true`; part-status delete confirmed → DELETE `/study-attempts?source_type=level&part=5&level=2` + invalidations; practice-levels with `question_count:0` disables start; resume from `/practice-sessions/toeic-practice:level-2:5` restores group and attemptId.

## WP3 — Mock tests, exam, results, history, placement
Files: `src/app/exam.tsx`, `src/app/attempt-review.tsx`, `src/app/(tabs)/tests.tsx`, `src/app/placement.tsx`, `src/app/test-setup.tsx`, `src/app/history.tsx`, `src/features/test-scope.ts`, new `src/features/exam-draft.ts`, tests `exam.test.tsx`, `attempt-review.test.tsx`, `placement.test.tsx`, `test-scope.test.ts`, `test-setup.test.tsx`.
- P0 Submit with the real `user_id` (web `api.ts:417-427`), reuse returned `attempt_id` for `PUT /study-attempts/{id}`; guests cannot start an exam (sign-in prompt like web).
- P0 Full test = 7 parts **and** 200 questions; otherwise partial (no total score, `is_partial`).
- P0 Use `choices()`/`choiceLabel()`.
- P1 Auto-submit once at 0; keep-awake during exam (`expo-keep-awake`).
- P1 Draft in AsyncStorage `toeic_mobile_exam_draft:v1:${userId}:${testId}:${scope}` (answers, startedAt, attemptId), restored on mount, cleared after save.
- P1 Listening rules in full test: `QuestionAudio autoPlay locked onEnded` → next group; no going back during Listening; at 45 min jump to Part 5.
- P1 Group navigation (passage shown once) + question palette (answered / flagged), scroll to top on change.
- P1 Result + review: Listening/Reading correct & scores, correct/wrong/skipped, time, per-Part breakdown (`attempt.metadata.part_breakdown`), status filter, FlatList, one audio per group, "Luyện câu sai".
- P1 History: total score per row, mode filter, best/average, retake.
- P1 Placement: show `last.correct` / `correct_answer` feedback and "Làm lại".
- P2 `parseParts("listening"|"reading")` aliases; single-Part allowed in exam mode; one query key for test source.
Tests: submit body `user_id:"u1"` and PUT `/study-attempts/uuid-1`; 7 parts/150 items → partial; Part 2 empty options → A/B/C answerable; auto-submit exactly once after 61 s; draft restore; listening lock + `onEnded` advances; placement feedback "Chưa đúng, đáp án là C"; review filter "Sai" shows 1 card; Android back during exam asks to confirm (`usePreventRemove`).

## WP4 — Listening & Grammar
Files: `src/app/listening.tsx`, `src/app/listening-lesson.tsx`, new `src/components/listening/*`, `src/components/segment-audio.tsx`, `src/components/shadowing.tsx`, `src/services/listening-native.ts`, `src/app/grammar.tsx`, `src/app/grammar-runner.tsx`, `src/services/grammar.ts`, new `packages/shared/src/listening-modes.ts` (pure port of `client/src/components/listening/modes/modeLogic.ts`; do NOT edit the client), tests `listening-lesson.test.tsx`, `grammar-runner.test.tsx`, `listening-modes.test.ts`.
- P0 Transcribe: hide text until checked; ≥70% words → pass, score `max(1, round(ratio*10))`, word diff.
- P0 Meaning select: `buildMeaningOptions` (fill to 4 from other sentences, shuffle, fallback text); wrong pick saves nothing.
- P0 Word select: hide one target word (`pickTargetWord`/`maskWord`), ≤4 options from `wordsToFill` + common distractors.
- P0 Listen-check: web word-by-word fill, score `max(3, 10 - min(7, hints))`; never read `checkOptions`.
- P0 Dictation: blanks from `wordsToFill` (fallback first word), complete only when all blanks right, score `max(1, 10 - hints)`; "Xem câu mẫu" counts as hint and cannot give full score.
- P0 Grammar: answer on tap, colour correct/chosen, "Đáp án đúng là X", show `answer_translation_vi` and vocabulary.
- P1 Reset mode (`DELETE /listening/sets/{id}/progress?mode=`) and redo sentence (`reset:true`); notes list (`GET /sets/{id}/notes`); sentence vocabulary (`POST /listening/sentence-vocab {sentenceId}`); "Chỉ xem" mode.
- P1 Video: cover image (`coverImage`) on list and lesson; YouTube → thumbnail + "Xem trên YouTube" via `Linking.openURL("https://www.youtube.com/watch?v=ID&t=<start>s")` (no WebView); uploaded file (`videoSourceType==="file"`, mp4/webm/mov/m4v) → `expo-video` `VideoView` seek to `startTime`, pause at `endTime`.
- P1 SegmentAudio: one player per lesson (`player.replace` on URI change), `updateInterval:100`, speed 0.5/0.75/1/1.25, disable until loaded.
- P1 Shadowing: show returned `xp`, Vietnamese error texts (`feature_off`, `already_active`, `ai_unavailable`), hide chip when `ai_voice` flag off; `setAudioModeAsync({allowsRecording:true})` before recording and back to false after.
- P1 Grammar catalog: subtopics, `source_category` default `book` when `book_question_count>0`, tests in a bank (`test_id`).
- P2 List: cover, summary/resume, status filter & sort, debounced search; prev/next buttons (not Chips); save position only on real move.
Tests: listed in the audit — transcribe hidden & partial score 8; meaning 3 options shuffled; dictation hint score 9 + wrong blank no save; listen-check no Đúng/Sai; notes listed; grammar wrong answer marks + batch body; topic with book questions → `sourceCategory:"book"`; shadowing "+3 XP".

## WP5 — Vocabulary & dictionary
Files: `src/app/(tabs)/vocabulary.tsx`, `src/app/vocabulary-*.tsx`, `src/app/flashcards.tsx`, `src/app/ai-flashcards.tsx`, `src/app/dictionary.tsx`, `src/app/word.tsx`, `src/services/vocabulary.ts`, `src/services/vocabulary-topics.ts`, `src/services/systemVocabulary.ts`, new `src/services/pronunciation.ts`, `src/features/vocabulary-study.ts`, `src/components/html-content.tsx`, `packages/shared/src/types.ts` (additive only: `audioUk?`, `word_type?`, `translated_items?`; then run `cd client && npm run build`), tests `vocabulary-*.test.tsx`, new `dictionary.test.tsx`, `pronunciation.test.ts`.
- P0 Saving an existing word reuses its id and keeps remembered/note/topic (case-insensitive lookup in `["vocabulary"]`).
- P0 Dictionary save keeps phonetic, part of speech, definition, first example, synonyms; `aiSource:"gemini"`.
- P0 Topic membership includes `GET /vocabulary/topic-overrides` (web `vocabularyTopics.ts:316-329`).
- P0 System topics studyable: flashcards / quiz accept `systemTopicId`, words from `/vocabulary/topics/{id}/words`, save via `PUT /vocabulary/{systemWordId}`.
- P0 Recorded audio first (`audioUrl`/`audioUk`, `/translate` `audio_us`/`audio_uk`) then `expo-speech` fallback; US/UK toggle; rate 0.9; `onError` everywhere.
- P0 Bookmark toggle invalidates `["vocabulary", userId]`.
- P1 `word_type` proper_noun / invalid_selection → no save; `translated_items`; 429 `Retry-After` hint; wordFamily without dangling " · ".
- P1 "Thêm từ mới" AI autofill (`/translate`).
- P1 Listen-and-write study mode; AI flashcards reveal highlights `question.correct`, URI-encode ids.
- P1 "Tra từ" from question / passage text: long-press on HTML text → `/dictionary?text=&context=`.
- P2 Quiz restart keeps `topicId`; library category tabs (`?category=`); default topic name "Từ đã tra bằng AI".
Tests: duplicate save → PUT `/vocabulary/w1` with remembered/note kept; dictionary save fields; overrides membership; audio URL then Speech fallback; bookmark invalidation; proper noun no save; system topic flashcard PUT; quiz restart params; AI flashcard reveal.

## WP6 — Dashboard, ranking, Arena, notifications, community
Files: `src/app/(tabs)/index.tsx`, `src/app/progress.tsx`, `src/app/prediction.tsx`, `src/app/set-goal.tsx`, `src/app/ranking.tsx`, `src/app/arena.tsx`, `src/app/arena-match.tsx`, `src/services/arena.ts`, `src/app/notifications.tsx`, `src/components/dash.tsx`, `src/app/community.tsx`, `src/services/ai-types.ts`, new `src/services/ai-review.ts`, tests `ranking.test.tsx`, `arena.test.tsx`, `ai-review.test.tsx`, `community.test.tsx`, `notifications.test.tsx`, `dashboard.test.tsx`.
- P0 Ranking: rank = index+1 (server sends no `rank`); full name with `familyMiddleName`; accuracy only ≥20 questions; top-3 + top-10 + own row with XP to top 10; FlatList.
- P0 Arena listening mode (`options:[]`): TextInput maxLength 160, submit `answer.trim()`.
- P0 Arena audio uses `QuestionAudio start={audioStart} end={audioEnd}`.
- P1 Arena: countdown from `serverTime/endsAt`, disable while counting/feedback, backoff polling (1 s playing, 2.5 s otherwise, up to 15 s on errors), "Đang kết nối lại", refresh lobby on finish; join code uppercase/strip `[A-Z2-9]{6}`; wager 10–1000 ≤ balance.
- P1 AI review card (`POST /ai/review`, flag `ai_voice`; 422/403/503 messages) on prediction screen.
- P1 Notifications: header bell unread badge (`/notifications/unread-count`, "9+"), 60 s poll + refetch on focus, "Chưa đọc" filter, optimistic read.
- P1 Community: WebSocket `/community-chat/ws` with `new_message`/`reaction_update`/`delete_message`, reconnect 3–5 s, poll 5 s while disconnected; reaction `userReacted`; 6 emojis; newest at bottom.
- P1 set-goal invalidates `prediction`; unify query keys `level`/`level-info`, `radar`/`skills-radar`.
Tests: ranking no "undefined", "1. An"; arena typed answer body `{round:2, answer:"bought"}`; join code uppercased; wager disabled; countdown enables after 6 s; AI review success/422/flag off; badge "9+"; community `userReacted` + WS append once; set-goal invalidates prediction.

## WP7 — Account, AI assistant, voice, schedule, feedback
Files: `src/app/assistant.tsx`, `src/services/assistant.ts`, `src/services/ndjson.ts`, `src/app/voice-conversation.tsx`, `src/audio/use-native-mic.ts`, `src/app/schedule.tsx`, `src/services/schedule.ts`, `src/app/account.tsx`, `src/app/register.tsx`, `src/app/account-status.tsx`, `src/app/feedback.tsx`, `src/services/feedback.ts`, `src/app/(tabs)/profile.tsx`, `src/app/settings.tsx`, tests `assistant.test.tsx`, `voice-conversation.test.tsx`, `schedule.test.tsx`, `profile-tab.test.tsx`, `account.test.tsx`, `feedback.test.tsx`.
- P0 Assistant errors: map 429/404/403/503/0/5xx to Vietnamese (web `AssistantPage.tsx:23-28`), restore draft, remove empty bubble.
- P0 Save AI plan with `replaceActive:true` default + switch, show warnings, sessions count, open `/schedule`.
- P0 Voice: react only to AppState `background`; request mic permission before `connect`; `usePreventRemove` confirm while live, then send `{type:"end"}`. Android interim: mute uplink while AI speaks.
- P1 Assistant entry in Profile extras (flag `ai_voice`); rename/delete conversations; 2000-char cap; speech appends to draft.
- P1 Schedule: `.ics` export via `exportFile("/schedule/export.ics","ilovetoeic-lich-hoc.ics","text/calendar")`; AI adjust banner/apply; skip session (`status:"skipped"`); archive plan; ids are strings; all activity kinds; Chips highlight follows selection.
- P1 Profile: `family_middle_name` field, name hint `Đạt_K38`, exam date picker.
- P1 Feedback: up to 4 images via `expo-image-picker` (compressed JPEG data URLs, `images` field) and show `item.images`.
- P2 Register adopts returned token (no second login), target score; account-status `rejected` text and `accessExpiresAt`.
Tests: as in the audit (assistant 429 message & draft restore; plan `replaceActive:true`; NDJSON split chunks; voice permission + inactive stays connecting; schedule export / adjust / skip; profile shows assistant only with flag; account PUT keeps `family_middle_name`; feedback sends ≤4 images).

---

## Not in scope / needs the owner
- **Security (server, affects web production):** `POST /tests/{id}/submit` has no authentication and trusts `user_id` from the body (`server/app/routers/submissions.py:14,120`) — anyone can write attempts/XP for any user. Fix server-side (derive user from token) in a separate reviewed change.
- Web bug: `audioUkUrl` vs server `audioUk` — the web UK pronunciation button never plays the recording.
- Server: system bookmark inserts `ai_source='system'` outside the allowed values.
- Android voice echo cancellation needs Kotlin capture with `VOICE_COMMUNICATION` + `AcousticEchoCanceler` — must be tested on a real Android device.
- Adaptive Android icon (transparent padded foreground + monochrome) needs design assets.
- Password-reset backend routes still not implemented.
