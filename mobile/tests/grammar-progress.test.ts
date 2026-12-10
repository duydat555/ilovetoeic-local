import { beforeEach, describe, expect, it } from "@jest/globals";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  clearProgress,
  emptyProgress,
  loadProgress,
  parseProgress,
  progressKey,
  questionStatus,
  recordAnswer,
  updateProgress,
  wrongCount,
  wrongQuestionsFor,
  wrongSections,
} from "../src/features/grammar-progress";
import type { GrammarQuestion } from "../src/services/grammar";

const q = (over: Partial<GrammarQuestion>): GrammarQuestion => ({
  membership_id: "m1",
  question_id: "q1",
  source_mode: "topic",
  topic_id: "t1",
  topic_name_vi: "Thì",
  subtopic_id: "s1",
  subtopic_name_vi: "Hiện tại đơn",
  question_text: "x",
  correct_answer: "B",
  ...over,
});

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe("grammar progress", () => {
  it("records wrong answers and clears them once answered right", () => {
    const wrong = recordAnswer(emptyProgress(), q({}), "A", "2026-01-01");
    expect(wrongCount(wrong)).toBe(1);
    expect(wrong.answers.m1).toBe("A");
    const fixed = recordAnswer(wrong, q({}), "b");
    expect(wrongCount(fixed)).toBe(0);
    expect(fixed.answers.m1).toBe("b");
  });

  it("groups wrong questions by section and returns newest first", () => {
    let p = emptyProgress();
    p = recordAnswer(
      p,
      q({ membership_id: "m1", question_id: "q1" }),
      "A",
      "2026-01-01",
    );
    p = recordAnswer(
      p,
      q({ membership_id: "m2", question_id: "q2" }),
      "C",
      "2026-02-01",
    );
    p = recordAnswer(
      p,
      q({
        membership_id: "m3",
        question_id: "q3",
        source_mode: "bank",
        bank_set_name: "ETS",
        test_name: "Test 1",
        test_id: "x",
      }),
      "D",
      "2026-01-05",
    );
    const sections = wrongSections(p);
    expect(sections.topic).toHaveLength(1);
    expect(sections.topic[0]).toMatchObject({
      key: "topic:s1",
      count: 2,
      label: "Hiện tại đơn",
      parentLabel: "Thì",
    });
    expect(sections.bank[0].label).toBe("Test 1");
    expect(sections.difficulty).toEqual([]);
    expect(
      wrongQuestionsFor(p, "topic:s1").map((x) => x.membership_id),
    ).toEqual(["m2", "m1"]);
  });

  it("derives navigator status", () => {
    const answers = { m1: "A", m2: "B" };
    expect(questionStatus(q({}), answers)).toBe("wrong");
    expect(questionStatus(q({ membership_id: "m2" }), answers)).toBe("correct");
    expect(questionStatus(q({ membership_id: "m9" }), answers)).toBe(
      "unanswered",
    );
  });

  it("treats non-JSON and non-object data as unreadable, empty as fine", () => {
    expect(parseProgress(null).ok).toBe(true);
    expect(parseProgress("{oops").ok).toBe(false);
    expect(parseProgress("[1]").ok).toBe(false);
    expect(parseProgress('"x"').ok).toBe(false);
    expect(parseProgress("{}").ok).toBe(true);
  });

  it("never overwrites unreadable stored data", async () => {
    await AsyncStorage.setItem(progressKey("u1"), "{broken");
    const r = await updateProgress("u1", (p) => recordAnswer(p, q({}), "A"));
    expect(r).toEqual({ ok: false, reason: "unreadable" });
    expect(await AsyncStorage.getItem(progressKey("u1"))).toBe("{broken");
    expect((await clearProgress("u1")).ok).toBe(false);
    expect(await AsyncStorage.getItem(progressKey("u1"))).toBe("{broken");
  });

  it("keeps progress separate per account and serialises writes", async () => {
    await Promise.all([
      updateProgress("u1", (p) =>
        recordAnswer(p, q({ membership_id: "a", question_id: "qa" }), "A"),
      ),
      updateProgress("u1", (p) =>
        recordAnswer(p, q({ membership_id: "b", question_id: "qb" }), "A"),
      ),
    ]);
    const mine = await loadProgress("u1");
    const other = await loadProgress("u2");
    expect(mine.ok && wrongCount(mine.progress)).toBe(2);
    expect(other.ok && wrongCount(other.progress)).toBe(0);
    await clearProgress("u1");
    const cleared = await loadProgress("u1");
    expect(cleared.ok && wrongCount(cleared.progress)).toBe(0);
  });
});
