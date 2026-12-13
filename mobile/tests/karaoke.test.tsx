import React from "react";
import { describe, expect, it } from "@jest/globals";
import { StyleSheet } from "react-native";
import { render, screen } from "@testing-library/react-native";
import {
  activeWordAt,
  estimateWordTimings,
  resolveWordTimings,
  splitWords,
} from "../src/features/karaoke";
import { KaraokeText } from "../src/components/listening/karaoke";
import { ScoreRing, scoreTone } from "../src/components/listening/shadow-parts";
import { colors } from "../src/core/theme";

describe("karaoke timing", () => {
  it("spreads a sentence over its words by length and covers the whole range", () => {
    const t = estimateWordTimings(["a", "banana"], 10, 14);
    expect(t[0].start).toBe(10);
    expect(t[1].end).toBeCloseTo(14);
    expect(t[1].end - t[1].start).toBeGreaterThan(t[0].end - t[0].start);
  });
  it("uses real marks only when they line up with the words", () => {
    const marks = [
      { start: 1, end: 1.5 },
      { start: 1.5, end: 2 },
    ];
    expect(resolveWordTimings(["a", "b"], marks, 0, 9)).toEqual(marks);
    expect(resolveWordTimings(["a", "b", "c"], marks, 0, 9)).toHaveLength(3);
    expect(resolveWordTimings(["a", "b", "c"], marks, 0, 9)[2].end).toBeCloseTo(
      9,
    );
  });
  it("finds the word being spoken, -1 before the first", () => {
    const t = [
      { start: 1, end: 2 },
      { start: 2, end: 3 },
    ];
    expect(activeWordAt(t, 0.5)).toBe(-1);
    expect(activeWordAt(t, 1)).toBe(0);
    expect(activeWordAt(t, 2.4)).toBe(1);
    expect(splitWords("  a  b\nc ")).toEqual(["a", "b", "c"]);
  });
});

const style = (text: string) =>
  StyleSheet.flatten(screen.getByText(text).props.style);
const active = (text: string) =>
  !!screen.getByText(text).props.accessibilityState?.selected;
describe("KaraokeText", () => {
  const timings = [
    { start: 0, end: 1 },
    { start: 1, end: 2 },
    { start: 2, end: 3 },
  ];
  it("shows spoken, current and upcoming words differently", async () => {
    await render(
      <KaraokeText
        words={["one", "two", "three"]}
        timings={timings}
        time={1.5}
      />,
    );
    expect(style("one").color).toBe(colors.navy);
    expect(active("one")).toBe(false);
    expect(active("two")).toBe(true);
    expect(style("two").fontFamily).toBe(style("one").fontFamily);
    expect(style("three").color).toBe(colors.muted);
  });
  it("moves on when the clock moves", async () => {
    const view = await render(
      <KaraokeText
        words={["one", "two", "three"]}
        timings={timings}
        time={0.2}
      />,
    );
    expect(active("one")).toBe(true);
    await view.rerender(
      <KaraokeText
        words={["one", "two", "three"]}
        timings={timings}
        time={2.5}
      />,
    );
    expect(active("three")).toBe(true);
    expect(style("one").color).toBe(colors.navy);
  });
});

describe("ScoreRing", () => {
  it("labels the score and tones it", async () => {
    await render(<ScoreRing score={82} />);
    expect(screen.getByLabelText("Điểm 82 trên 100, Tốt")).toBeTruthy();
    expect(scoreTone(65).label).toBe("Khá");
    expect(scoreTone(40).label).toBe("Cần luyện");
  });
});
