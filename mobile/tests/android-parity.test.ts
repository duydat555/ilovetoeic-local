import { describe, expect, it } from "@jest/globals";
import fs from "node:fs";
import path from "node:path";

const mobile = path.join(__dirname, "..");
const src = path.join(mobile, "src");
const read = (f: string) => fs.readFileSync(f, "utf8");
const files: string[] = [];
const walk = (dir: string) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full);
    else if (/\.tsx?$/.test(e.name)) files.push(full);
  }
};
walk(src);

describe("Android parity", () => {
  it("gives every tab a distinct, existing Material Symbols pair", () => {
    const symbols = JSON.parse(
      read(
        path.join(
          mobile,
          "node_modules/expo-symbols/build/android/symbols.json",
        ),
      ),
    ) as Record<string, unknown>;
    const layout = read(path.join(src, "app/(tabs)/_layout.tsx"));
    const pairs = [
      ...layout.matchAll(
        /md=\{\{\s*default:\s*"([^"]+)",\s*selected:\s*"([^"]+)"/g,
      ),
    ].map((m) => [m[1], m[2]]);
    expect(pairs).toHaveLength(5);
    for (const [d, sel] of pairs) {
      expect(d).not.toEqual(sel);
      expect(d in symbols).toBe(true);
      expect(sel in symbols).toBe(true);
    }
    // Tabs must also be distinguishable from each other.
    expect(new Set(pairs.map(([, sel]) => sel)).size).toBe(5);
  });

  it("blocks unneeded Android permissions and resizes for the keyboard", () => {
    const config = JSON.parse(read(path.join(mobile, "app.json"))).expo;
    expect(config.android.blockedPermissions).toEqual(
      expect.arrayContaining([
        "android.permission.SYSTEM_ALERT_WINDOW",
        "android.permission.READ_EXTERNAL_STORAGE",
        "android.permission.WRITE_EXTERNAL_STORAGE",
      ]),
    );
    expect(config.android.softwareKeyboardLayoutMode).toBe("resize");
    const audio = config.plugins.find(
      (p: unknown) => Array.isArray(p) && p[0] === "expo-audio",
    );
    expect(audio[1].enableBackgroundPlayback).toBe(false);
    expect(audio[1].enableBackgroundRecording).toBe(false);
  });

  it("sets an Android-capable behavior on every KeyboardAvoidingView", () => {
    const bad: string[] = [];
    for (const f of files) {
      for (const m of read(f).matchAll(/<KeyboardAvoidingView\b([^>]*)>/g)) {
        const behavior = m[1].match(/behavior=(\{[^}]*\}|"[^"]*")/)?.[1];
        // `Platform.OS === "ios" ? "padding" : undefined` leaves Android without one.
        if (!behavior || /undefined/.test(behavior))
          bad.push(path.relative(src, f));
      }
    }
    expect(bad).toEqual([]);
  });
});
