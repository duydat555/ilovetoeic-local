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

// QA pass 3: Field inputs and Chips stay visible on any canvas-coloured card because they carry a border.
it("shared inputs and chips have a visible border", () => {
  const ui = fs.readFileSync(
    path.join(__dirname, "../src/components/ui.tsx"),
    "utf8",
  );
  expect(ui).toMatch(/input: \{[^}]*borderWidth: 1/s);
  expect(ui).toMatch(/chip: \{[^}]*borderWidth: 1/s);
});

// QA pass 3: routes opened from the vocabulary-study formSheet are declared as modals (no "shown as a modal" warning).
it("vocabulary run screens declare presentation modal", () => {
  const layout = fs.readFileSync(
    path.join(__dirname, "../src/app/_layout.tsx"),
    "utf8",
  );
  for (const name of ["flashcards", "vocabulary-quiz", "vocabulary-match"]) {
    expect(layout).toMatch(
      new RegExp(`name="${name}"[^>]*?presentation: "modal"`, "s"),
    );
  }
});
