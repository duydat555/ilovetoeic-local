import { describe, expect, it } from "@jest/globals";
import fs from "node:fs";
import path from "node:path";

const root = path.join(__dirname, "../src");
const files: string[] = [];
const walk = (dir: string) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full);
    else if (/\.tsx?$/.test(e.name)) files.push(full);
  }
};
walk(root);
const read = (f: string) => fs.readFileSync(f, "utf8");
const rel = (f: string) => path.relative(root, f);

describe("project UI rules (docs/agents/ui-motion.md, mobile-app.md)", () => {
  it("never uses sparkle icons", () => {
    const bad = files.filter((f) =>
      /\b(Sparkles?|WandSparkles|SparklesIcon)\b|sparkle/i.test(read(f)),
    );
    expect(bad.map(rel)).toEqual([]);
  });

  it("only uses the hero gradient (no other gradients)", () => {
    const bad: string[] = [];
    for (const f of files) {
      const s = read(f);
      if (
        /expo-linear-gradient|LinearGradient|radial-gradient|conic-gradient/.test(
          s,
        )
      )
        bad.push(rel(f));
      for (const m of s.matchAll(/linear-gradient\(([^`"']*)/g))
        if (!/colors\.hero|tint\.heroEnd|#11234A|#2C4476/i.test(m[1]))
          bad.push(`${rel(f)}: ${m[0]}`);
    }
    expect(bad).toEqual([]);
  });

  it("shows no IT jargon in learner-facing Vietnamese text", () => {
    const jargon =
      /\b(API|JSON|HTTP|HTTPS|server|backend|endpoint|token|database|localhost|timeout|payload|stack trace|exception|null|undefined)\b/;
    const bad: string[] = [];
    for (const f of files) {
      for (const [i, line] of read(f).split("\n").entries()) {
        if (/^\s*(\/\/|\*|\/\*|import )/.test(line)) continue;
        // string literals or JSX text that contain Vietnamese letters are shown to learners
        for (const m of line.matchAll(
          /(["'`])((?:\\.|(?!\1).)*)\1|>([^<>{}]+)</g,
        )) {
          const text = m[2] ?? m[3] ?? "";
          if (
            /[àáâãèéêìíòóôõùúăđĩũơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i.test(
              text,
            ) &&
            jargon.test(text)
          )
            bad.push(`${rel(f)}:${i + 1} ${text.trim().slice(0, 70)}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it("uses the shared animated pressable instead of bare Pressable", () => {
    const allowed = new Set([
      "components/motion.tsx",
      "components/otp-field.tsx",
    ]);
    const bad = files
      .filter((f) => !allowed.has(rel(f)))
      .filter((f) =>
        /import\s*\{[^}]*\bPressable\b[^}]*\}\s*from "react-native"/.test(
          read(f),
        ),
      );
    expect(bad.map(rel)).toEqual([]);
  });

  it("changes every tab icon between selected and unselected", () => {
    const s = read(path.join(root, "app/(tabs)/_layout.tsx"));
    const icons = [
      ...s.matchAll(/<NativeTabs\.Trigger\.Icon([\s\S]*?)\/>/g),
    ].map((m) => m[1]);
    expect(icons).toHaveLength(5);
    for (const icon of icons) {
      expect(icon).toMatch(
        /sf=\{\{\s*default:\s*"[^"]+",\s*selected:\s*"[^"]+"/,
      );
      const [d, sel] = [
        ...icon.matchAll(
          /sf=\{\{\s*default:\s*"([^"]+)",\s*selected:\s*"([^"]+)"/g,
        ),
      ][0].slice(1);
      expect(d).not.toEqual(sel);
      // Android (Material Symbols) needs its own distinct pair too.
      const md = icon.match(
        /md=\{\{\s*default:\s*"([^"]+)",\s*selected:\s*"([^"]+)"/,
      );
      expect(md).not.toBeNull();
      expect(md![1]).not.toEqual(md![2]);
    }
  });
});
