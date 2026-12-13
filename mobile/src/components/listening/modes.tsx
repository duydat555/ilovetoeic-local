import React, { useEffect, useMemo, useState } from "react";
import { Animated, Text, TextInput, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import {
  CircleCheck,
  CircleX,
  Eye,
  EyeOff,
  Headphones,
  Lightbulb,
  RotateCcw,
} from "lucide-react-native";
import { PressableScale as Pressable, Reveal } from "../motion";
import { ActionButton, ActionRow } from "../actions";
import { Button, Card, Copy } from "../ui";
import { Field } from "../detail";
import { LookupText } from "./notes";
import { KaraokeText, type KaraokeInfo } from "./karaoke";
import { colors, fonts } from "../../core/theme";
import type { ListeningSentence } from "../../../../packages/shared/src/types";
import {
  WORD_GAP,
  buildDictationTokens,
  buildMeaningOptions,
  buildWordOptions,
  dictationAllCorrect,
  dictationCorrectCount,
  dictationScore,
  diffWords,
  letterHint,
  listenCheckScore,
  listenCheckTokens,
  maskWord,
  meaningAnswer,
  normalizeWord,
  pickTargetWord,
  transcribeScore,
  transcribeStats,
} from "../../../../packages/shared/src/listening-modes";

export type ModeProps = {
  sentence: ListeningSentence;
  /** Called once when the sentence is passed; the lesson saves the score. */
  onComplete: (score: number, hints: number) => void;
  /** Starts the sentence again (the lesson clears a saved completion). */
  onRedo: () => void;
};

type OptionState = "idle" | "right" | "wrong" | "dim" | "out";
function OptionButton({
  label,
  prefix,
  state,
  onPress,
}: {
  label: string;
  prefix?: string;
  state: OptionState;
  onPress: () => void;
}) {
  const reduce = useReducedMotion();
  const [shake] = useState(() => new Animated.Value(0));
  // A wrong pick shakes once (web: option shake); still under Reduce Motion.
  useEffect(() => {
    if (state !== "wrong" || reduce) return;
    Animated.sequence([
      Animated.timing(shake, {
        toValue: 1,
        duration: 60,
        useNativeDriver: true,
      }),
      Animated.timing(shake, {
        toValue: -1,
        duration: 90,
        useNativeDriver: true,
      }),
      Animated.timing(shake, {
        toValue: 1,
        duration: 90,
        useNativeDriver: true,
      }),
      Animated.timing(shake, {
        toValue: 0,
        duration: 60,
        useNativeDriver: true,
      }),
    ]).start();
  }, [state, reduce, shake]);
  const bg =
    state === "right"
      ? colors.softGreen
      : state === "wrong"
        ? colors.softRed
        : colors.canvas;
  const border =
    state === "right"
      ? colors.green
      : state === "wrong"
        ? colors.red
        : "transparent";
  const disabled = state !== "idle";
  return (
    <Animated.View
      style={{
        transform: [
          {
            translateX: shake.interpolate({
              inputRange: [-1, 1],
              outputRange: [-8, 8],
            }),
          },
        ],
      }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{
          disabled,
          selected: state === "wrong" || state === "right",
        }}
        disabled={disabled}
        onPress={onPress}
        style={{
          minHeight: 56,
          borderRadius: 16,
          borderCurve: "continuous",
          borderWidth: 2,
          borderColor: border,
          backgroundColor: bg,
          paddingHorizontal: 12,
          paddingVertical: 10,
          flexDirection: "row",
          gap: 12,
          alignItems: "center",
          opacity: state === "dim" || state === "out" ? 0.5 : 1,
        }}
      >
        {prefix && (
          <View
            style={{
              width: 32,
              height: 32,
              borderRadius: 16,
              backgroundColor:
                state === "right"
                  ? colors.green
                  : state === "wrong"
                    ? colors.red
                    : colors.white,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text
              style={{
                fontFamily: fonts.bold,
                fontSize: 14,
                color:
                  state === "right" || state === "wrong"
                    ? "white"
                    : colors.navy,
              }}
            >
              {prefix}
            </Text>
          </View>
        )}
        <Text
          style={{
            flex: 1,
            fontFamily: fonts.medium,
            fontSize: 15,
            lineHeight: 22,
            color: colors.navy,
            textDecorationLine: state === "out" ? "line-through" : "none",
          }}
        >
          {label}
        </Text>
        {state === "right" && <CircleCheck color={colors.green} size={22} />}
        {state === "wrong" && <CircleX color={colors.red} size={22} />}
      </Pressable>
    </Animated.View>
  );
}

/** Result banner: icon + title, soft green / red, fades in. */
function Feedback({
  ok,
  title,
  children,
}: React.PropsWithChildren<{ ok: boolean; title: string }>) {
  return (
    <Reveal
      style={{
        gap: 8,
        padding: 16,
        borderRadius: 18,
        borderCurve: "continuous",
        backgroundColor: ok ? colors.softGreen : colors.softRed,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {ok ? (
          <CircleCheck color={colors.green} size={22} />
        ) : (
          <CircleX color={colors.red} size={22} />
        )}
        <Text
          style={{
            flex: 1,
            fontFamily: fonts.bold,
            fontSize: 17,
            lineHeight: 24,
            color: colors.navy,
          }}
        >
          {title}
        </Text>
      </View>
      {children}
    </Reveal>
  );
}

/** One short instruction line under a small icon, shared by every mode. */
function Instruction({ children }: React.PropsWithChildren) {
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
      <Headphones
        color={colors.textSecondary}
        size={18}
        style={{ marginTop: 2 }}
      />
      <Text
        style={{
          flex: 1,
          fontFamily: fonts.regular,
          fontSize: 14,
          lineHeight: 20,
          color: colors.textSecondary,
        }}
      >
        {children}
      </Text>
    </View>
  );
}

/** Small pill such as "Đã dùng 1 gợi ý · trừ 1 điểm". */
function StatusPill({
  children,
  tone = "info",
}: React.PropsWithChildren<{ tone?: "info" | "warn" }>) {
  return (
    <View
      style={{
        alignSelf: "flex-start",
        minHeight: 28,
        paddingHorizontal: 12,
        borderRadius: 14,
        justifyContent: "center",
        backgroundColor: tone === "warn" ? colors.softYellow : colors.blue,
      }}
    >
      <Text
        style={{ fontFamily: fonts.medium, fontSize: 13, color: colors.navy }}
      >
        {children}
      </Text>
    </View>
  );
}

const sentenceCard = {
  padding: 18,
  gap: 10,
} as const;

/* ---------------- Chép cả câu ---------------- */

export function TranscribeMode({ sentence, onComplete, onRedo }: ModeProps) {
  const [typed, setTyped] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [hintOn, setHintOn] = useState(false);
  const stats = useMemo(
    () => transcribeStats(typed, sentence.text),
    [typed, sentence.text],
  );
  const percent = Math.round(stats.ratio * 100);
  const passScore = transcribeScore(stats.ratio);
  const submit = () => {
    if (!typed.trim() || submitted) return;
    setSubmitted(true);
    // Below 70% the answer is shown but the sentence is not counted.
    if (passScore != null) onComplete(passScore, hintOn ? 1 : 0);
  };
  if (!submitted)
    return (
      <View style={{ gap: 14 }}>
        <Instruction>
          Nghe rồi gõ lại cả câu. Không cần viết hoa hay đúng dấu câu.
        </Instruction>
        <Field
          label="Câu bạn nghe được"
          value={typed}
          onChangeText={setTyped}
          multiline
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="Gõ câu tiếng Anh bạn nghe được…"
        />
        {hintOn && (
          <StatusPill tone="warn">
            Gợi ý: {letterHint(sentence.text)}
          </StatusPill>
        )}
        <ActionRow>
          <ActionButton
            title="Gợi ý chữ cái đầu"
            icon={Lightbulb}
            disabled={hintOn}
            onPress={() => setHintOn(true)}
          />
        </ActionRow>
        <Button title="Kiểm tra" disabled={!typed.trim()} onPress={submit} />
      </View>
    );
  const parts = diffWords(typed, sentence.text);
  return (
    <View style={{ gap: 14 }}>
      <Feedback
        ok={passScore != null}
        title={`${percent}% · ${stats.matches}/${stats.total} từ đúng`}
      >
        <Copy>
          {passScore != null
            ? `Đạt ${passScore}/10 điểm. So sánh bài của bạn với đáp án ở dưới.`
            : "Dưới 70% nên câu này chưa được tính. Bấm Làm lại để thử lần nữa."}
        </Copy>
      </Feedback>
      <Card style={sentenceCard}>
        <Copy muted small>
          Bài của bạn so với đáp án (xanh: đúng, đỏ: sai, vàng: thiếu)
        </Copy>
        <View
          accessibilityLabel="So sánh từng từ"
          style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}
        >
          {parts.map((p, i) => (
            <DiffChip key={i} part={p} />
          ))}
        </View>
        <LookupText sentence={sentence.text} />
        {!!sentence.translationVi && (
          <Copy muted>{sentence.translationVi}</Copy>
        )}
      </Card>
      <ActionRow>
        <ActionButton title="Làm lại" icon={RotateCcw} onPress={onRedo} />
      </ActionRow>
    </View>
  );
}
function DiffChip({ part }: { part: ReturnType<typeof diffWords>[number] }) {
  const base = {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    fontFamily: fonts.regular,
    fontSize: 15,
    color: colors.navy,
  } as const;
  if (part.kind === "eq")
    return (
      <Text style={[base, { backgroundColor: colors.softGreen }]}>
        {part.word}
      </Text>
    );
  if (part.kind === "miss")
    return (
      <Text style={[base, { backgroundColor: colors.softYellow }]}>
        {part.word}
      </Text>
    );
  if (part.kind === "extra")
    return (
      <Text
        style={[
          base,
          {
            backgroundColor: colors.softRed,
            textDecorationLine: "line-through",
          },
        ]}
      >
        {part.typed}
      </Text>
    );
  return (
    <Text style={[base, { backgroundColor: colors.softRed }]}>
      <Text style={{ textDecorationLine: "line-through" }}>{part.typed}</Text>{" "}
      <Text style={{ fontFamily: fonts.bold }}>{part.word}</Text>
    </Text>
  );
}

/* ---------------- Chọn nghĩa / Chọn từ ---------------- */

function useChoice(options: string[], isRight: (o: string) => boolean) {
  const [selected, setSelected] = useState<string | null>(null);
  const [out, setOut] = useState<string[]>([]);
  const wrongLeft = options.filter((o) => !isRight(o) && !out.includes(o));
  const stateOf = (o: string): OptionState =>
    selected !== null
      ? isRight(o)
        ? "right"
        : selected === o
          ? "wrong"
          : "dim"
      : out.includes(o)
        ? "out"
        : "idle";
  return {
    selected,
    setSelected,
    hints: out.length,
    canHint: selected === null && wrongLeft.length > 1,
    hint: () => setOut((prev) => [...prev, wrongLeft[0]]),
    stateOf,
  };
}

export function MeaningMode({
  sentence,
  pool,
  onComplete,
  onRedo,
}: ModeProps & { pool: string[] }) {
  const correct = meaningAnswer(sentence);
  const [options] = useState(() =>
    buildMeaningOptions(correct, sentence.distractors || [], pool),
  );
  const c = useChoice(options, (o) => o === correct);
  const choose = (o: string) => {
    if (c.selected !== null) return;
    c.setSelected(o);
    // A wrong pick shows the answer but saves nothing.
    if (o === correct) onComplete(10, c.hints);
  };
  const ok = c.selected === correct;
  return (
    <View style={{ gap: 12 }}>
      <Instruction>
        Nghe câu tiếng Anh, rồi chọn nghĩa tiếng Việt đúng.
      </Instruction>
      {options.map((o, i) => (
        <OptionButton
          key={o}
          label={o}
          prefix={String.fromCharCode(65 + i)}
          state={c.stateOf(o)}
          onPress={() => choose(o)}
        />
      ))}
      {c.selected === null ? (
        <ActionRow>
          <ActionButton
            title="Gợi ý: loại 1 đáp án"
            icon={Lightbulb}
            disabled={!c.canHint}
            onPress={c.hint}
          />
        </ActionRow>
      ) : (
        <>
          <Feedback ok={ok} title={ok ? "Chính xác!" : "Chưa đúng"}>
            <Copy>
              {ok
                ? "Bạn nghe đúng rồi."
                : "Đáp án đúng được tô xanh. Hãy nghe lại và so sánh."}
            </Copy>
            <LookupText sentence={sentence.text}>“{sentence.text}”</LookupText>
          </Feedback>
          <ActionRow>
            <ActionButton title="Làm lại" icon={RotateCcw} onPress={onRedo} />
          </ActionRow>
        </>
      )}
    </View>
  );
}

export function WordMode({ sentence, onComplete, onRedo }: ModeProps) {
  const target = useMemo(
    () => pickTargetWord(sentence.text, sentence.wordsToFill),
    [sentence.text, sentence.wordsToFill],
  );
  const [options] = useState(() =>
    buildWordOptions(target, sentence.text, sentence.wordsToFill || []),
  );
  const same = (a: string) => a.toLowerCase() === target.toLowerCase();
  const c = useChoice(options, same);
  const choose = (w: string) => {
    if (c.selected !== null) return;
    c.setSelected(w);
    if (same(w)) onComplete(10, c.hints);
  };
  const ok = c.selected !== null && same(c.selected);
  const parts = maskWord(sentence.text, target).split(WORD_GAP);
  const gap = c.selected === null ? " _____ " : ` ${ok ? target : c.selected} `;
  return (
    <View style={{ gap: 12 }}>
      <Instruction>
        Nghe câu, rồi chọn từ còn thiếu trong chỗ trống.
      </Instruction>
      <Card style={sentenceCard}>
        <Text
          accessibilityLabel="Câu có chỗ trống"
          style={{
            fontFamily: fonts.regular,
            fontSize: 20,
            lineHeight: 32,
            color: colors.navy,
          }}
        >
          {parts.length > 1 ? parts[0] : `${sentence.text} `}
          <Text
            style={{
              fontFamily: fonts.bold,
              color:
                c.selected === null
                  ? colors.navy
                  : ok
                    ? colors.green
                    : colors.red,
            }}
          >
            {gap}
          </Text>
          {parts.length > 1 ? parts.slice(1).join(WORD_GAP) : ""}
        </Text>
        {!!sentence.translationVi && (
          <Copy muted>{sentence.translationVi}</Copy>
        )}
      </Card>
      {options.map((w) => (
        <OptionButton
          key={w}
          label={w}
          state={c.stateOf(w)}
          onPress={() => choose(w)}
        />
      ))}
      {c.selected === null ? (
        <ActionRow>
          <ActionButton
            title="Gợi ý: loại 1 đáp án"
            icon={Lightbulb}
            disabled={!c.canHint}
            onPress={c.hint}
          />
        </ActionRow>
      ) : (
        <>
          <Feedback ok={ok} title={ok ? "Chính xác!" : "Chưa đúng"}>
            <Copy>Từ đúng trong câu là “{target}”.</Copy>
          </Feedback>
          <ActionRow>
            <ActionButton title="Làm lại" icon={RotateCcw} onPress={onRedo} />
          </ActionRow>
        </>
      )}
    </View>
  );
}

/* ---------------- Nghe check ---------------- */

export function ListenCheckMode({ sentence, onComplete }: ModeProps) {
  const { tokens, trailing } = useMemo(
    () => listenCheckTokens(sentence.text),
    [sentence.text],
  );
  const [inputs, setInputs] = useState<Record<number, string>>({});
  const [opened, setOpened] = useState<Record<number, boolean>>({});
  const [showFull, setShowFull] = useState(false);
  const [hints, setHints] = useState(0);
  const [finished, setFinished] = useState(false);
  const typedOk = (i: number) =>
    (inputs[i] || "").trim().toLowerCase() === tokens[i].clean;
  const isShown = (i: number) => showFull || opened[i] || typedOk(i);
  const done = tokens.filter((t) => isShown(t.index)).length;
  const unfinished = () =>
    tokens.filter((t) => !opened[t.index] && !typedOk(t.index)).length;
  const score = listenCheckScore(hints);
  const allDone = tokens.length > 0 && done >= tokens.length;
  const openNext = () => {
    const next = tokens.find((t) => !opened[t.index] && !typedOk(t.index));
    if (!next || showFull) return;
    setOpened((p) => ({ ...p, [next.index]: true }));
    setHints((h) => h + 1);
  };
  const toggleFull = () => {
    if (!showFull && !finished) setHints((h) => h + unfinished());
    setShowFull((v) => !v);
  };
  const finish = () => {
    if (finished || !allDone) return;
    setFinished(true);
    onComplete(score, hints);
  };
  return (
    <View style={{ gap: 14 }}>
      <Instruction>
        Nghe câu, rồi gõ từng từ vào ô. Mỗi từ được mở sẵn trừ 1 điểm.
      </Instruction>
      <Card style={sentenceCard}>
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            gap: 8,
            alignItems: "center",
          }}
        >
          {tokens.map((t) =>
            isShown(t.index) ? (
              <Text
                key={t.index}
                style={{
                  minHeight: 44,
                  paddingHorizontal: 10,
                  paddingVertical: 10,
                  borderRadius: 12,
                  backgroundColor: colors.softGreen,
                  fontFamily: fonts.medium,
                  fontSize: 15,
                  color: colors.navy,
                }}
              >
                {t.word}
              </Text>
            ) : (
              <TextInput
                key={t.index}
                accessibilityLabel={`Từ thứ ${t.index + 1}`}
                value={inputs[t.index] || ""}
                onChangeText={(v) => setInputs((p) => ({ ...p, [t.index]: v }))}
                autoCapitalize="none"
                autoCorrect={false}
                spellCheck={false}
                style={{
                  minHeight: 44,
                  width: Math.max(56, Math.min(140, t.word.length * 13 + 24)),
                  paddingHorizontal: 10,
                  borderRadius: 12,
                  borderWidth: 1.5,
                  borderColor: colors.line,
                  backgroundColor: colors.white,
                  fontFamily: fonts.regular,
                  fontSize: 15,
                  color: colors.navy,
                }}
              />
            ),
          )}
          <Text style={{ fontFamily: fonts.bold, color: colors.navy }}>
            {trailing}
          </Text>
        </View>
      </Card>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={`${done} trên ${tokens.length} từ`}
        style={{
          height: 6,
          borderRadius: 3,
          backgroundColor: colors.line,
          overflow: "hidden",
        }}
      >
        <View
          style={{
            width: `${tokens.length ? (done / tokens.length) * 100 : 0}%`,
            height: 6,
            backgroundColor: allDone ? colors.green : colors.yellow,
          }}
        />
      </View>
      <StatusPill tone={hints > 0 ? "warn" : "info"}>
        {done}/{tokens.length} từ · Điểm {score}/10
      </StatusPill>
      {finished && !!sentence.translationVi && (
        <Copy muted>{sentence.translationVi}</Copy>
      )}
      {!finished && (
        <>
          <ActionRow>
            <ActionButton
              title="Mở từ tiếp theo"
              icon={Lightbulb}
              disabled={allDone}
              onPress={openNext}
            />
            <ActionButton
              title={showFull ? "Ẩn cả câu" : "Hiện cả câu"}
              icon={showFull ? EyeOff : Eye}
              onPress={toggleFull}
            />
          </ActionRow>
        </>
      )}
      <Button
        title={finished ? "Đã hoàn thành" : "Hoàn thành"}
        disabled={finished || !allDone}
        onPress={finish}
      />
    </View>
  );
}

/* ---------------- Nghe chép (điền từ) ---------------- */

export function DictationMode({ sentence, onComplete, onRedo }: ModeProps) {
  const tokens = useMemo(
    () => buildDictationTokens(sentence.text, sentence.wordsToFill),
    [sentence.text, sentence.wordsToFill],
  );
  const blanks = tokens.filter((t) => t.isTarget);
  const [inputs, setInputs] = useState<Record<number, string>>({});
  const [hints, setHints] = useState(0);
  const [sampleShown, setSampleShown] = useState(false);
  const [sampleCounted, setSampleCounted] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const correct = dictationCorrectCount(tokens, inputs);
  const finish = (values: Record<number, string>, usedHints: number) => {
    if (submitted) return;
    setSubmitted(true);
    // Only a fully right sentence counts; a wrong blank shows the answer and saves nothing.
    if (dictationAllCorrect(tokens, values))
      onComplete(dictationScore(usedHints), usedHints);
  };
  const change = (blank: number, value: string) => {
    if (submitted) return;
    const next = { ...inputs, [blank]: value };
    setInputs(next);
    if (dictationAllCorrect(tokens, next)) finish(next, hints);
  };
  const hint = () => {
    const t = blanks.find(
      (b) => normalizeWord(inputs[b.blank!] || "") !== b.clean,
    );
    if (!t) return;
    const typed = normalizeWord(inputs[t.blank!] || "");
    let shown = 0;
    while (shown < typed.length && typed[shown] === t.clean[shown]) shown++;
    const value = t.clean.slice(0, Math.min(t.clean.length, shown + 1));
    const used = hints + 1;
    setHints(used);
    const next = { ...inputs, [t.blank!]: value };
    setInputs(next);
    if (dictationAllCorrect(tokens, next)) finish(next, used);
  };
  const toggleSample = () => {
    // Looking at the model sentence counts as one hint: no full score after it.
    if (!sampleShown && !sampleCounted && !submitted) {
      setSampleCounted(true);
      setHints((h) => h + 1);
    }
    setSampleShown((v) => !v);
  };
  const allRight = correct === blanks.length;
  return (
    <View style={{ gap: 14 }}>
      <Instruction>
        Nghe câu, gõ các từ còn thiếu vào ô trống. Mỗi gợi ý trừ 1 điểm.
      </Instruction>
      <Card style={sentenceCard}>
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            alignItems: "center",
            rowGap: 8,
          }}
        >
          {tokens.map((t, i) => {
            if (t.space) return <Text key={i}> </Text>;
            if (!t.isTarget)
              return (
                <Text
                  key={i}
                  style={{
                    fontFamily: fonts.regular,
                    fontSize: 19,
                    color: colors.navy,
                  }}
                >
                  {t.original}
                </Text>
              );
            const value = inputs[t.blank!] || "";
            const wrong = submitted && normalizeWord(value) !== t.clean;
            const right = submitted && !wrong;
            return (
              <View
                key={i}
                style={{ flexDirection: "row", alignItems: "center" }}
              >
                {!!t.prefix && <Text>{t.prefix}</Text>}
                <TextInput
                  accessibilityLabel={`Ô trống ${t.blank! + 1}`}
                  value={value}
                  editable={!submitted}
                  onChangeText={(v) => change(t.blank!, v)}
                  autoCapitalize="none"
                  autoCorrect={false}
                  spellCheck={false}
                  style={{
                    minHeight: 44,
                    width: Math.max(
                      60,
                      Math.min(160, t.clean.length * 13 + 26),
                    ),
                    paddingHorizontal: 8,
                    borderRadius: 10,
                    borderWidth: 1.5,
                    borderColor: wrong
                      ? colors.red
                      : right
                        ? colors.green
                        : colors.line,
                    backgroundColor: wrong
                      ? colors.softRed
                      : right
                        ? colors.softGreen
                        : colors.white,
                    fontFamily: fonts.medium,
                    fontSize: 16,
                    color: colors.navy,
                  }}
                />
                {wrong && (
                  <Text
                    style={{
                      marginLeft: 4,
                      fontFamily: fonts.bold,
                      color: colors.green,
                    }}
                  >
                    {t.clean}
                  </Text>
                )}
                {!!t.suffix && <Text>{t.suffix}</Text>}
              </View>
            );
          })}
        </View>
      </Card>
      {!!sentence.translationVi && <Copy muted>{sentence.translationVi}</Copy>}
      {sampleShown && !submitted && (
        <Card color={colors.softYellow}>
          <LookupText sentence={sentence.text} />
        </Card>
      )}
      {!submitted ? (
        <>
          <StatusPill tone={hints > 0 ? "warn" : "info"}>
            {hints > 0
              ? `Đã dùng ${hints} gợi ý (trừ ${hints} điểm).`
              : "Chưa dùng gợi ý nào."}
          </StatusPill>
          <ActionRow>
            <ActionButton
              title="Gợi ý 1 chữ cái"
              icon={Lightbulb}
              disabled={allRight}
              onPress={hint}
            />
            <ActionButton
              title={sampleShown ? "Ẩn câu mẫu" : "Xem câu mẫu"}
              icon={sampleShown ? EyeOff : Eye}
              onPress={toggleSample}
            />
          </ActionRow>
          <Button title="Kiểm tra" onPress={() => finish(inputs, hints)} />
        </>
      ) : (
        <>
          <Feedback ok={allRight} title={`${correct}/${blanks.length} ô đúng`}>
            <Copy>
              {allRight
                ? `Bạn nghe rất chuẩn! Đạt ${dictationScore(hints)}/10 điểm.`
                : "Từ đúng hiện màu xanh bên cạnh ô sai. Câu này chưa được tính, bấm Làm lại để thử lại."}
            </Copy>
            {!!sentence.phoneticUs && (
              <Copy muted>Phát âm: /{sentence.phoneticUs}/</Copy>
            )}
          </Feedback>
          <ActionRow>
            <ActionButton title="Làm lại" icon={RotateCcw} onPress={onRedo} />
          </ActionRow>
        </>
      )}
    </View>
  );
}

/* ---------------- Chỉ xem / Nghe cả bài ---------------- */

export function ReadAlong({
  sentence,
  maskable = false,
  karaoke,
}: {
  sentence: ListeningSentence;
  maskable?: boolean;
  karaoke?: KaraokeInfo;
}) {
  const [masked, setMasked] = useState(false);
  return (
    <View style={{ gap: 12 }}>
      <Card style={{ gap: 8, padding: 18 }}>
        {karaoke?.playing && !masked ? (
          <KaraokeText
            words={karaoke.words}
            timings={karaoke.timings}
            time={karaoke.time}
            style={{ fontSize: 20, lineHeight: 30 }}
          />
        ) : (
          <LookupText
            sentence={sentence.text}
            enabled={!masked}
            style={{
              fontFamily: fonts.medium,
              fontSize: 20,
              lineHeight: 30,
              color: masked ? colors.canvas : colors.navy,
              backgroundColor: masked ? colors.line : "transparent",
              borderRadius: 8,
            }}
          />
        )}
        {!!sentence.phoneticUs && !masked && (
          <Copy muted>/{sentence.phoneticUs}/</Copy>
        )}
        {!!sentence.translationVi && (
          <Copy muted>{sentence.translationVi}</Copy>
        )}
      </Card>
      {maskable && (
        <Button
          title={masked ? "Hiện chữ" : "Che chữ"}
          secondary
          onPress={() => setMasked((v) => !v)}
        />
      )}
    </View>
  );
}
