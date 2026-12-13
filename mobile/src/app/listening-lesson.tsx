import React, { useCallback, useEffect, useRef, useState } from "react";
import { Alert, ScrollView, Text, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  ChevronLeft,
  CircleCheck,
  RotateCcw,
  Subtitles,
} from "lucide-react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import {
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { Detail, LoadState } from "../components/detail";
import { HeaderBack, tint } from "../components/dash";
import { ActionButton, ActionRow } from "../components/actions";
import {
  PressableScale as Pressable,
  Reveal,
  ScreenEnter,
} from "../components/motion";
import { ChipScroller } from "../components/listening/library";
import {
  useWordTimings,
  type KaraokeInfo,
} from "../components/listening/karaoke";
import { Shadowing } from "../components/shadowing";
import { Button, Card, Copy } from "../components/ui";
import { SegmentAudio } from "../components/segment-audio";
import { QuestionImage } from "../components/question-media";
import {
  CoverImage,
  LessonVideo,
  YouTubeCard,
} from "../components/listening/lesson-media";
import {
  DictationMode,
  ListenCheckMode,
  MeaningMode,
  ReadAlong,
  TranscribeMode,
  WordMode,
} from "../components/listening/modes";
import {
  LookupText,
  NotesPanel,
  SentenceVocab,
} from "../components/listening/notes";
import {
  listeningNative as service,
  type Lesson,
} from "../services/listening-native";
import { mediaUrl, errorMessage } from "../core/api";
import { useSession } from "../core/session";
import { useFeatureFlags } from "../core/features";
import { colors, fonts, radius } from "../core/theme";
import {
  LESSON_MODES,
  LESSON_MODE_ORDER,
  completeBody,
  getYouTubeId,
  isPlayableVideoFile,
  parseLessonMode,
  positionBody,
  resetSentenceBody,
  resolveStartIndex,
  shouldSavePosition,
  type LessonMode,
} from "../../../packages/shared/src/listening-modes";
import type { UserListeningProgress } from "../../../packages/shared/src/types";

const POSITION_DEBOUNCE_MS = 800;
const KARAOKE_KEY = "listening_karaoke_enabled";
type ProgressMap = Record<string, UserListeningProgress>;
const emptyProgress = (index: number): UserListeningProgress => ({
  currentSentenceIndex: index,
  completedSentences: [],
  sentenceScores: {},
  completionRate: 0,
  totalScore: 0,
  totalHintsUsed: 0,
});
const refreshLists = (client: QueryClient) => {
  void client.invalidateQueries({ queryKey: ["listening"] });
  void client.invalidateQueries({ queryKey: ["listening-summary"] });
};

export default function ListeningLesson() {
  const { id, mode, sentence, sentenceId } = useLocalSearchParams<{
    id: string;
    mode?: string;
    sentence?: string;
    sentenceId?: string;
  }>();
  const { user, ready } = useSession();
  const flags = useFeatureFlags();
  const open = ready && !!user && !flags.loading && flags.allowed("listening");
  const q = useQuery({
    queryKey: ["listening-lesson", id],
    queryFn: () => service.detail(id),
    enabled: !!id && open,
  });
  // Not signed in / feature closed / still checking: the shared gate explains it.
  if (!open) return <Detail title="Bài nghe" auth />;
  const set = q.data?.set;
  return (
    <View style={{ flex: 1, backgroundColor: "white" }}>
      <Stack.Screen options={{ headerShown: false, statusBarStyle: "light" }} />
      <View
        style={{
          height: 200,
          paddingHorizontal: 20,
          paddingTop: 56,
          experimental_backgroundImage: `linear-gradient(to right, ${colors.hero}, ${tint.heroEnd})`,
          backgroundColor: colors.hero,
        }}
      >
        <HeaderBack label="Bài nghe" fallback="/listening" />
        <Text
          accessibilityRole="header"
          numberOfLines={2}
          style={{
            marginTop: 4,
            fontFamily: fonts.bold,
            fontSize: 20,
            lineHeight: 26,
            color: "white",
          }}
        >
          {set?.title || "Bài nghe"}
        </Text>
        {!!set && (
          <Text
            style={{
              marginTop: 2,
              fontFamily: fonts.regular,
              fontSize: 13,
              color: "#DDE5F2",
            }}
          >
            {set.categoryName} · {set.sentenceCount} câu
          </Text>
        )}
      </View>
      <View
        style={{
          flex: 1,
          marginTop: -32,
          backgroundColor: "white",
          borderTopLeftRadius: radius.sheet,
          borderTopRightRadius: radius.sheet,
          borderCurve: "continuous",
          overflow: "hidden",
        }}
      >
        {q.isPending || q.error || !q.data?.sentences?.length ? (
          <View style={{ padding: 20 }}>
            <LoadState
              query={q}
              empty={!q.data?.sentences?.length}
              emptyText="Bài này chưa có câu nào để luyện."
            >
              {null}
            </LoadState>
          </View>
        ) : (
          <LessonContent
            key={id}
            id={id}
            lesson={q.data}
            initialMode={mode}
            initialSentence={sentence}
            initialSentenceId={sentenceId}
          />
        )}
      </View>
    </View>
  );
}

export function LessonContent({
  id,
  lesson,
  initialMode,
  initialSentence,
  initialSentenceId,
}: {
  id: string;
  lesson: Lesson;
  initialMode?: string;
  initialSentence?: string;
  /** Opens at this sentence (used by "Ghi chú của tôi"); wins over `initialSentence`. */
  initialSentenceId?: string;
}) {
  const { user } = useSession();
  const client = useQueryClient();
  const flags = useFeatureFlags();
  const aiVoice = flags.allowed("ai_voice");
  const total = lesson.sentences.length;
  const [mode, setMode] = useState<LessonMode>(() =>
    parseLessonMode(initialMode),
  );
  // Shadowing needs the AI voice feature: without it the lesson opens Nghe chép.
  const activeMode: LessonMode =
    mode === "shadowing" && !aiVoice ? "dictation" : mode;
  const def = LESSON_MODES[activeMode];
  const [progress, setProgress] = useState<ProgressMap>(
    () => lesson.progress || {},
  );
  const [index, setIndex] = useState(() => {
    const byId = initialSentenceId
      ? lesson.sentences.findIndex((s) => s.id === initialSentenceId)
      : -1;
    if (byId >= 0) return byId;
    return resolveStartIndex(
      total,
      initialSentence,
      lesson.progress?.[LESSON_MODES[parseLessonMode(initialMode)].progressMode]
        ?.currentSentenceIndex,
    );
  });
  const [attempt, setAttempt] = useState(0);
  // Sentences finished during this visit keep showing their result card.
  const [fresh, setFresh] = useState<Set<string>>(() => new Set());
  const sentence = lesson.sentences[Math.min(index, total - 1)];
  const modeProgress = progress[def.progressMode];
  const completed = new Set(modeProgress?.completedSentences || []);
  const freshKey = `${activeMode}:${sentence.id}`;
  const done =
    !def.continuous &&
    activeMode !== "shadowing" &&
    completed.has(sentence.id) &&
    !fresh.has(freshKey);

  /* ---------- position (debounced, only on a real move) ---------- */
  const lastSaved = useRef<number | null>(index);
  const pending = useRef<{
    timer: ReturnType<typeof setTimeout>;
    send: () => void;
  } | null>(null);
  const flush = useCallback(() => {
    const p = pending.current;
    if (!p) return;
    clearTimeout(p.timer);
    pending.current = null;
    p.send();
  }, []);
  useEffect(() => flush, [flush]);
  const move = (next: number) => {
    const target = Math.max(0, Math.min(total - 1, next));
    if (target === index) return;
    setIndex(target);
    setFresh(new Set());
    if (!user || !shouldSavePosition(activeMode, target, lastSaved.current))
      return;
    lastSaved.current = target;
    if (pending.current) clearTimeout(pending.current.timer);
    const body = positionBody(id, activeMode, target);
    pending.current = {
      timer: setTimeout(flush, POSITION_DEBOUNCE_MS),
      send: () => void service.saveProgress(body).catch(() => undefined),
    };
  };

  /* ---------- results ---------- */
  const markDone = (
    pm: string,
    sentenceId: string,
    score: number,
    hints: number,
  ) =>
    setProgress((prev) => {
      const old = prev[pm] || emptyProgress(index);
      const list = new Set(old.completedSentences);
      list.add(sentenceId);
      return {
        ...prev,
        [pm]: {
          ...old,
          completedSentences: Array.from(list),
          sentenceScores: {
            ...old.sentenceScores,
            [sentenceId]: {
              score,
              hints,
              completedAt: new Date().toISOString(),
            },
          },
          completionRate: Math.min(100, (list.size / Math.max(1, total)) * 100),
        },
      };
    });
  const save = useMutation({
    mutationFn: (v: {
      mode: LessonMode;
      sentenceId: string;
      index: number;
      score: number;
      hints: number;
    }) =>
      service.saveProgress(
        completeBody(id, v.mode, v.sentenceId, v.index, v.score, v.hints),
      ),
    onSuccess: (_r, v) => {
      markDone(
        LESSON_MODES[v.mode].progressMode,
        v.sentenceId,
        v.score,
        v.hints,
      );
      refreshLists(client);
    },
  });
  const onComplete = (score: number, hints: number) => {
    setFresh((prev) => new Set(prev).add(freshKey));
    if (!user) return;
    save.mutate({
      mode: activeMode,
      sentenceId: sentence.id,
      index,
      score,
      hints,
    });
  };
  const resetSentence = useMutation({
    mutationFn: (v: { mode: LessonMode; sentenceId: string; index: number }) =>
      service.saveProgress(
        resetSentenceBody(id, v.mode, v.sentenceId, v.index),
      ),
    onSuccess: (_r, v) => {
      const pm = LESSON_MODES[v.mode].progressMode;
      setProgress((prev) => {
        const old = prev[pm];
        if (!old) return prev;
        const scores = { ...old.sentenceScores };
        delete scores[v.sentenceId];
        const list = old.completedSentences.filter((s) => s !== v.sentenceId);
        return {
          ...prev,
          [pm]: {
            ...old,
            completedSentences: list,
            sentenceScores: scores,
            completionRate: Math.min(
              100,
              (list.length / Math.max(1, total)) * 100,
            ),
          },
        };
      });
      refreshLists(client);
    },
  });
  const redo = () => {
    save.reset();
    setFresh((prev) => {
      const next = new Set(prev);
      next.delete(freshKey);
      return next;
    });
    if (user && completed.has(sentence.id))
      resetSentence.mutate({
        mode: activeMode,
        sentenceId: sentence.id,
        index,
      });
    setAttempt((a) => a + 1);
  };
  const resetMode = useMutation({
    mutationFn: () => service.resetMode(id, def.progressMode),
    onSuccess: () => {
      setProgress((prev) => {
        const next = { ...prev };
        delete next[def.progressMode];
        return next;
      });
      setFresh(new Set());
      setAttempt((a) => a + 1);
      lastSaved.current = 0;
      setIndex(0);
      refreshLists(client);
    },
    onError: (e) => Alert.alert("Chưa làm mới được", errorMessage(e)),
  });
  const confirmResetMode = () =>
    Alert.alert(
      "Làm lại từ đầu?",
      `Toàn bộ tiến độ "${def.label}" của bài này sẽ được xóa. Ghi chú từ vựng vẫn được giữ.`,
      [
        { text: "Hủy", style: "cancel" },
        {
          text: "Làm lại",
          style: "destructive",
          onPress: () => resetMode.mutate(),
        },
      ],
    );

  /* ---------- karaoke ---------- */
  const wt = useWordTimings(sentence);
  const [karaokeOn, setKaraokeOn] = useState(true);
  useEffect(() => {
    AsyncStorage.getItem(KARAOKE_KEY)
      .then((v) => v === "false" && setKaraokeOn(false))
      .catch(() => undefined);
  }, []);
  const setKaraoke = (on: boolean) => {
    setKaraokeOn(on);
    AsyncStorage.setItem(KARAOKE_KEY, String(on)).catch(() => undefined);
  };
  const [audioTime, setAudioTime] = useState({ time: 0, playing: false });
  // Only karaoke modes need the clock; other modes never re-render on audio ticks.
  const wantsClock =
    karaokeOn &&
    (activeMode === "watch" ||
      activeMode === "listen_full" ||
      activeMode === "shadowing");
  const onTime = useCallback(
    (time: number, playing: boolean) => {
      if (!wantsClock) return;
      setAudioTime((old) =>
        old.time === time && old.playing === playing ? old : { time, playing },
      );
    },
    [wantsClock],
  );

  /* ---------- media ---------- */
  const youTubeId = getYouTubeId(sentence.videoUrl);
  const videoFile =
    !youTubeId &&
    sentence.videoUrl &&
    (lesson.set.videoSourceType === "file" ||
      isPlayableVideoFile(sentence.videoUrl))
      ? mediaUrl(sentence.videoUrl)
      : undefined;
  const audioUri = mediaUrl(sentence.audioUrl || lesson.set.audioUrl);
  const picture = sentence.imageUrl || lesson.set.coverImage;
  const pool = lesson.sentences
    .filter((s) => s.id !== sentence.id)
    .map((s) => s.translationVi || "");
  const modeKey = `${activeMode}:${sentence.id}:${attempt}`;
  const modeProps = { sentence, onComplete, onRedo: redo };
  const shownText =
    def.continuous || activeMode === "shadowing" || done || fresh.has(freshKey);
  const savedScore = modeProgress?.sentenceScores?.[sentence.id]?.score;
  const modes = LESSON_MODE_ORDER.filter((m) => m !== "shadowing" || aiVoice);

  const karaokeEligible =
    karaokeOn &&
    !videoFile &&
    !youTubeId &&
    (activeMode === "watch" ||
      activeMode === "listen_full" ||
      activeMode === "shadowing");
  const karaoke: KaraokeInfo | undefined = karaokeEligible
    ? {
        words: wt.words,
        timings: wt.timings,
        time: audioTime.time,
        playing: audioTime.playing,
      }
    : undefined;
  const showKaraokeToggle =
    !videoFile &&
    !youTubeId &&
    (activeMode === "watch" ||
      activeMode === "listen_full" ||
      activeMode === "shadowing");

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={{
          padding: 20,
          paddingTop: 24,
          paddingBottom: 24,
          gap: 16,
          alignItems: "center",
        }}
      >
        <View style={{ width: "100%", maxWidth: 800, gap: 16 }}>
          <ChipScroller
            label=""
            items={modes.map((m) => ({
              value: m,
              label: LESSON_MODES[m].label,
            }))}
            value={activeMode}
            onChange={(m) => {
              flush();
              save.reset();
              lastSaved.current = index;
              setMode(m);
            }}
          />
          <View style={{ gap: 8 }}>
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <Text
                style={{
                  fontFamily: fonts.medium,
                  fontSize: 14,
                  color: colors.textSecondary,
                  fontVariant: ["tabular-nums"],
                }}
              >
                Câu {index + 1}/{total}
                {!def.continuous && activeMode !== "watch"
                  ? ` · Đã đạt ${completed.size}/${total}`
                  : ""}
              </Text>
              {showKaraokeToggle && (
                <Pressable
                  accessibilityRole="switch"
                  accessibilityLabel="Karaoke"
                  accessibilityState={{ checked: karaokeOn }}
                  onPress={() => setKaraoke(!karaokeOn)}
                  style={{
                    minHeight: 44,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    paddingHorizontal: 12,
                    borderRadius: 22,
                    backgroundColor: karaokeOn ? colors.navy : colors.canvas,
                  }}
                >
                  <Subtitles
                    size={16}
                    color={karaokeOn ? "white" : colors.navy}
                  />
                  <Text
                    style={{
                      fontFamily: fonts.medium,
                      fontSize: 13,
                      color: karaokeOn ? "white" : colors.navy,
                    }}
                  >
                    Karaoke
                  </Text>
                </Pressable>
              )}
            </View>
            <SentenceSegments
              total={total}
              index={index}
              done={completed}
              ids={lesson.sentences.map((x) => x.id)}
            />
          </View>

          <ScreenEnter
            key={`${activeMode}:${sentence.id}`}
            soft
            style={{ gap: 16 }}
          >
            {videoFile ? (
              <LessonVideo
                uri={videoFile}
                start={sentence.startTime}
                end={sentence.endTime}
              />
            ) : youTubeId ? (
              <YouTubeCard id={youTubeId} start={sentence.startTime} />
            ) : picture ? (
              sentence.imageUrl ? (
                <QuestionImage uri={mediaUrl(sentence.imageUrl, "image")!} />
              ) : (
                <CoverImage uri={mediaUrl(picture, "image")!} />
              )
            ) : null}
            {!videoFile &&
              (audioUri ? (
                <SegmentAudio
                  uri={audioUri}
                  start={sentence.startTime}
                  end={sentence.endTime}
                  onTime={onTime}
                />
              ) : (
                <Copy muted>
                  {youTubeId
                    ? "Bài này nghe trên YouTube."
                    : "Bài này chưa có âm thanh."}
                </Copy>
              ))}

            {activeMode === "shadowing" ? (
              <Shadowing
                key={`shadowing:${sentence.id}`}
                text={sentence.text}
                setId={id}
                sentenceId={sentence.id}
                index={index}
                karaoke={karaoke}
                onSaved={(score) => {
                  if (score >= 70) markDone("shadowing", sentence.id, score, 0);
                  refreshLists(client);
                }}
              />
            ) : activeMode === "watch" ? (
              <ReadAlong sentence={sentence} karaoke={karaoke} />
            ) : activeMode === "listen_full" ? (
              <ReadAlong sentence={sentence} maskable karaoke={karaoke} />
            ) : done ? (
              <Reveal
                style={{
                  gap: 10,
                  padding: 18,
                  borderRadius: 18,
                  borderCurve: "continuous",
                  backgroundColor: colors.softGreen,
                }}
              >
                <View
                  style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
                >
                  <CircleCheck color={colors.green} size={22} />
                  <Text
                    style={{
                      flex: 1,
                      fontFamily: fonts.bold,
                      fontSize: 17,
                      color: colors.navy,
                    }}
                  >
                    Bạn đã hoàn thành câu này
                  </Text>
                </View>
                {savedScore != null && <Copy>Điểm: {savedScore}/10</Copy>}
                <LookupText sentence={sentence.text} />
                {!!sentence.translationVi && (
                  <Copy muted>{sentence.translationVi}</Copy>
                )}
                <ActionRow>
                  <ActionButton
                    title="Làm lại câu này"
                    icon={RotateCcw}
                    disabled={resetSentence.isPending}
                    onPress={redo}
                  />
                </ActionRow>
              </Reveal>
            ) : activeMode === "dictation" ? (
              <DictationMode key={modeKey} {...modeProps} />
            ) : activeMode === "transcribe" ? (
              <TranscribeMode key={modeKey} {...modeProps} />
            ) : activeMode === "mean_select" ? (
              <MeaningMode key={modeKey} {...modeProps} pool={pool} />
            ) : activeMode === "word_select" ? (
              <WordMode key={modeKey} {...modeProps} />
            ) : (
              <ListenCheckMode key={modeKey} {...modeProps} />
            )}
          </ScreenEnter>

          {save.isPending && <Copy muted>Đang lưu kết quả…</Copy>}
          {save.isSuccess && <Copy muted>Đã lưu kết quả.</Copy>}
          {save.error && (
            <Card color={colors.softRed} style={{ gap: 10 }}>
              <Copy>Chưa lưu được kết quả: {errorMessage(save.error)}</Copy>
              <Button
                title="Thử lưu lại"
                onPress={() => save.variables && save.mutate(save.variables)}
              />
            </Card>
          )}
          {!user && fresh.has(freshKey) && (
            <Copy muted>Đăng nhập để lưu tiến độ của bạn.</Copy>
          )}

          {shownText && <Copy muted>Nhấn giữ câu tiếng Anh để tra từ.</Copy>}
          {aiVoice && shownText && (
            <SentenceVocab
              key={`vocab:${sentence.id}`}
              sentenceId={sentence.id}
            />
          )}

          {user && activeMode !== "watch" && (
            <ActionRow>
              <ActionButton
                title={`Làm lại chế độ ${def.label} từ đầu`}
                icon={RotateCcw}
                disabled={resetMode.isPending}
                onPress={confirmResetMode}
              />
            </ActionRow>
          )}

          {user && <NotesPanel setId={id} sentenceId={sentence.id} />}
        </View>
      </ScrollView>
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          paddingHorizontal: 20,
          paddingTop: 10,
          paddingBottom: 28,
          borderTopWidth: 1,
          borderTopColor: colors.line,
          backgroundColor: "white",
        }}
      >
        <ActionButton
          title="Câu trước"
          icon={ChevronLeft}
          disabled={index === 0}
          onPress={() => move(index - 1)}
        />
        <Text
          style={{
            fontFamily: fonts.medium,
            fontSize: 14,
            color: colors.textSecondary,
            fontVariant: ["tabular-nums"],
          }}
        >
          {index + 1} / {total}
        </Text>
        <ActionButton
          title="Câu tiếp"
          variant="primary"
          disabled={index >= total - 1}
          onPress={() => move(index + 1)}
        />
      </View>
    </View>
  );
}

/** One thin segment per sentence (green = done, navy = current); a single bar for long lessons. */
function SentenceSegments({
  total,
  index,
  done,
  ids,
}: {
  total: number;
  index: number;
  done: Set<string>;
  ids: string[];
}) {
  if (total > 40) {
    return (
      <View
        style={{
          height: 6,
          borderRadius: 3,
          backgroundColor: colors.canvas,
          overflow: "hidden",
        }}
      >
        <View
          style={{
            width: `${((index + 1) / total) * 100}%`,
            height: 6,
            backgroundColor: colors.yellow,
          }}
        />
      </View>
    );
  }
  return (
    <View style={{ flexDirection: "row", gap: 3 }}>
      {ids.map((sid, i) => (
        <View
          key={sid}
          style={{
            flex: 1,
            height: 6,
            borderRadius: 3,
            backgroundColor:
              i === index
                ? colors.navy
                : done.has(sid)
                  ? colors.green
                  : colors.line,
          }}
        />
      ))}
    </View>
  );
}
