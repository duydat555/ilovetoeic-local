import { describe, expect, it } from "@jest/globals";
import {
  availableSkills,
  buildMixQuery,
  buildSetsQuery,
  defaultFilters,
  kindOf,
  lessonMode,
  nextExclude,
  partNumberOf,
  patchFilters,
  recommendedSkill,
  resolveSkill,
  sanitizeForGuest,
  setsWithNotes,
  skillStorageKey,
} from "../src/features/listening-library";

describe("filters", () => {
  it("any filter change returns to page 1, paging keeps its page", () => {
    const onPage3 = { ...defaultFilters, page: 3 };
    expect(patchFilters(onPage3, { sort: "difficulty" }).page).toBe(1);
    expect(patchFilters(onPage3, { search: "abc" }).page).toBe(1);
    expect(patchFilters(onPage3, { status: "review" }).page).toBe(1);
    expect(patchFilters(onPage3, { page: 4 }).page).toBe(4);
  });
  it("Part and test belong to ETS only", () => {
    const ets = patchFilters(defaultFilters, { kind: "ets" });
    const picked = patchFilters(ets, { part: 3, test: 5 });
    expect(picked).toMatchObject({ kind: "ets", part: 3, test: 5 });
    const left = patchFilters(picked, { kind: "video" });
    expect(left).toMatchObject({ part: 0, test: null });
  });
  it("guests never filter by status", () => {
    expect(
      sanitizeForGuest({ ...defaultFilters, status: "review" }).status,
    ).toBe("all");
  });
  it("builds the /listening/sets query", () => {
    const q = new URLSearchParams(
      buildSetsQuery({
        page: 2,
        search: " nghe ",
        kind: "ets",
        status: "review",
        sort: "difficulty",
        categoryId: "ets-2026",
        testNumber: 4,
        part: 3,
      }),
    );
    expect(Object.fromEntries(q)).toEqual({
      page: "2",
      page_size: "20",
      search: "nghe",
      kind: "ets",
      status: "review",
      sort: "difficulty",
      category_id: "ets-2026",
      test_number: "4",
      part: "Part 3",
    });
    expect(
      buildSetsQuery({
        page: 1,
        kind: "all",
        status: "all",
        categoryId: "all",
        part: 0,
      }),
    ).toBe("page=1&page_size=20");
    expect(buildSetsQuery({ page: 1, pageSize: 500 })).toContain(
      "page_size=100",
    );
  });
});

describe("random mix", () => {
  it("excludes everything already shown without duplicates", () => {
    expect(nextExclude(["a", "b"], ["b", "c"])).toEqual(["a", "b", "c"]);
  });
  it("keeps the exclude list bounded, newest last", () => {
    const seen = Array.from({ length: 70 }, (_, i) => `s${i}`);
    const out = nextExclude(seen, ["new"]);
    expect(out).toHaveLength(60);
    expect(out[out.length - 1]).toBe("new");
  });
  it("builds the query", () => {
    expect(buildMixQuery([])).toBe("count=4&video_ratio=0.5");
    expect(buildMixQuery(["a", "b"])).toContain("exclude_ids=a%2Cb");
  });
});

describe("skills", () => {
  const ets = (part: number) => ({
    id: `set-2026-t1-p${part}`,
    part: `Part ${part}`,
  });
  it("Shadowing is offered only with the AI voice feature", () => {
    expect(availableSkills(false).map((s) => s.key)).not.toContain("shadowing");
    expect(availableSkills(true).map((s) => s.key)).toContain("shadowing");
  });
  it("a stored skill is validated", () => {
    expect(resolveSkill("copy", true)).toBe("copy");
    expect(resolveSkill("shadowing", false)).toBeNull();
    expect(resolveSkill("nonsense", true)).toBeNull();
    expect(resolveSkill(null, true)).toBeNull();
  });
  it("is stored per account", () => {
    expect(skillStorageKey("u1")).not.toBe(skillStorageKey("u2"));
    expect(skillStorageKey(null)).toBe(skillStorageKey(undefined));
  });
  it("derives kind and part", () => {
    expect(kindOf(ets(2))).toBe("ets");
    expect(kindOf({ id: "studio-1" })).toBe("podcast");
    expect(kindOf({ id: "x", hasVideo: true })).toBe("video");
    expect(partNumberOf({ id: "x", part: 3 as unknown as string })).toBe(3);
    expect(partNumberOf({ id: "set-2026-t1-p4" })).toBe(4);
  });
  it("lessonMode: choice wins, then last mode of a started set, then recommendation", () => {
    expect(lessonMode(ets(2), "copy")).toBe("transcribe");
    expect(lessonMode(ets(1), null)).toBe("mean_select");
    expect(lessonMode(ets(2), null)).toBe("shadowing");
    expect(lessonMode(ets(2), null, false)).toBe("dictation");
    expect(recommendedSkill({ id: "studio-1" })).toBe("full");
    expect(
      lessonMode(
        { ...ets(1), lastMode: "listen_check", completionRate: 40 },
        null,
      ),
    ).toBe("listen_check");
    // Never started: the last mode is ignored.
    expect(lessonMode({ ...ets(1), lastMode: "listen_check" }, null)).toBe(
      "mean_select",
    );
  });
});

it("notes: keeps sets with notes, at most 20", () => {
  const sets = Array.from({ length: 30 }, (_, i) => ({
    id: String(i),
    noteCount: i % 2 ? 2 : 0,
  }));
  const out = setsWithNotes(sets);
  expect(out.length).toBe(15);
  expect(out.every((s) => s.noteCount > 0)).toBe(true);
  const many = Array.from({ length: 40 }, (_, i) => ({
    id: String(i),
    notesCount: 1,
  }));
  expect(setsWithNotes(many)).toHaveLength(20);
});
