import { expect, it } from "@jest/globals";
import fs from "node:fs";
import path from "node:path";

// Regression (QA 2026-12-11): the schedule form and week chips sat on a canvas-coloured Card while
// Field/Chips also use canvas, so inputs and unselected chips were invisible. These cards must use
// a white surface with a border.
it("schedule week and form cards use a white surface", () => {
  const src = fs.readFileSync(
    path.join(__dirname, "../src/app/schedule.tsx"),
    "utf8",
  );
  const cards = src.match(/<Card\s+color=\{colors\.white\}/g) ?? [];
  expect(cards.length).toBeGreaterThanOrEqual(2);
});
