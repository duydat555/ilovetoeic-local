import type { RawQuestion } from "../services/learning";

/** Questions that share one passage, picture or recording are answered and
 *  checked together, like the web runner (`client/src/utils/practice.ts`). */
export interface PracticeGroup {
  id: string;
  part: number;
  questions: RawQuestion[];
  audioUrl?: string;
  imageUrl?: string;
  /** HTML of every passage page, in order. */
  passages: string[];
  transcript?: string;
  /** Vietnamese translation of the passage (HTML), only for passage groups. */
  translation?: string;
}

const normalize = (value?: string | null) =>
  value?.replace(/\s+/g, " ").trim().toLowerCase() || "";

/** Same identity order as the web: passage, shared group, passage text,
 *  Part 3–4 recording, then the question itself. Level practice mixes many
 *  tests whose passage ids may repeat, so their passage key includes the test
 *  (`level:<test_id>:<passage_id>`, web `getPracticeLevelQuestions`). */
export function groupKey(question: RawQuestion, level: boolean) {
  if (question.passage_id)
    return level
      ? `level:${question.test_id ?? ""}:${question.passage_id}`
      : `passage:${question.passage_id}`;
  if (question.group_id) return question.group_id;
  if (question.audio_group_id) return question.audio_group_id;
  const passage = normalize(question.passage_text);
  if (passage) return `passage-text:${passage}`;
  if ((question.part === 3 || question.part === 4) && question.audio_url)
    return `audio:${question.audio_url}`;
  return `question:${question.id}`;
}

function passageTranslation(question: RawQuestion) {
  if (question.format_status === "done") {
    const html = [
      question.passage_text_vi_html,
      question.passage_text_2_vi_html,
      question.passage_text_3_vi_html,
    ].filter((v): v is string => !!v && !!v.trim());
    if (html.length) return html.join("<hr/>");
  }
  // For passage questions `dich_nghia` is the passage translation.
  const isPassage = !!question.passage_id || !!question.passage_text;
  return isPassage && question.dich_nghia?.trim()
    ? question.dich_nghia
    : undefined;
}

/** Keeps the given order (the server order for Level practice, question
 *  numbers for tests); only neighbours with the same key are joined. A
 *  recording-only group holds at most 3 questions. */
export function buildPracticeGroups(
  questions: RawQuestion[],
  options: { level?: boolean } = {},
): PracticeGroup[] {
  const groups: PracticeGroup[] = [];
  for (const question of questions) {
    const key = groupKey(question, !!options.level);
    const previous = groups[groups.length - 1];
    const audioOnly = key.startsWith("audio:");
    const baseId = previous?.id.replace(/:\d+$/, "");
    const samePrevious =
      !!previous &&
      (previous.id === key || (audioOnly && baseId === key)) &&
      (!audioOnly || previous.questions.length < 3);
    const pages = [
      question.passage_text,
      question.passage_text_2,
      question.passage_text_3,
    ].filter((v): v is string => !!v && !!v.trim());
    if (samePrevious) {
      previous.questions.push(question);
      previous.audioUrl ||= question.audio_url || undefined;
      previous.imageUrl ||= question.image_url || undefined;
      if (!previous.passages.length) previous.passages = pages;
      previous.transcript ||= question.transcript || undefined;
      previous.translation ||= passageTranslation(question);
      continue;
    }
    const duplicate = groups.some((g) => g.id === key);
    groups.push({
      id: duplicate ? `${key}:${groups.length}` : key,
      part: question.part,
      questions: [question],
      audioUrl: question.audio_url || undefined,
      imageUrl: question.image_url || undefined,
      passages: pages,
      transcript: question.transcript || undefined,
      translation: passageTranslation(question),
    });
  }
  return groups;
}
