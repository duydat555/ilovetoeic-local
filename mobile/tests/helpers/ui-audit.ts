import type { ReactTestRendererJSON } from "react-test-renderer";

type Node = ReactTestRendererJSON;
export interface Finding {
  rule: string;
  detail: string;
}

const flat = (style: unknown): Record<string, unknown> => {
  if (!style) return {};
  if (Array.isArray(style)) return Object.assign({}, ...style.map(flat));
  return typeof style === "object" ? (style as Record<string, unknown>) : {};
};
const walk = (n: Node | string | null, f: (n: Node) => void) => {
  if (!n || typeof n === "string") return;
  f(n);
  (n.children ?? []).forEach((c) => walk(c as Node | string, f));
};
const textOf = (n: Node | string | null): string => {
  if (!n) return "";
  if (typeof n === "string") return n;
  return (n.children ?? []).map((c) => textOf(c as Node | string)).join("");
};
const num = (v: unknown) => (typeof v === "number" ? v : undefined);

const MIN_TARGET = 44;
const BAD_TEXT = /\bundefined\b|\bNaN\b|\[object Object\]|\bnull\b/;

/** Static layout/accessibility audit of a rendered tree. */
export function auditTree(tree: Node | Node[] | null): Finding[] {
  const roots = Array.isArray(tree) ? tree : tree ? [tree] : [];
  const out: Finding[] = [];
  for (const root of roots)
    walk(root, (n) => {
      const p = n.props as Record<string, any>;
      const st = flat(p.style);
      const touchable =
        typeof p.onClick === "function" && p.accessible !== false;
      if (touchable) {
        const name =
          p.accessibilityLabel || p["aria-label"] || textOf(n).trim();
        if (!name)
          out.push({
            rule: "touch-no-name",
            detail: "tappable element has no label or text",
          });
        const hit = p.hitSlop;
        const slop =
          typeof hit === "number"
            ? hit
            : Math.min(hit?.top ?? 0, hit?.bottom ?? 0);
        const h = num(st.height) ?? num(st.minHeight);
        const w = num(st.width) ?? num(st.minWidth);
        if (h !== undefined && h + slop * 2 < MIN_TARGET)
          out.push({
            rule: "touch-too-small",
            detail: `"${name}" height ${h}`,
          });
        if (w !== undefined && h !== undefined && w + slop * 2 < MIN_TARGET)
          out.push({ rule: "touch-too-small", detail: `"${name}" width ${w}` });
        if (!p.accessibilityRole && !p.role)
          out.push({ rule: "touch-no-role", detail: `"${name}" missing role` });
      }
      // Layout: a wide tappable row that holds text and an icon must spread them (value left, arrow
      // right), otherwise the icon hugs the text and the field looks broken.
      const kids = (n.children ?? []).filter(
        (c): c is Node => typeof c !== "string",
      );
      const wide =
        num(st.minWidth) !== undefined ||
        num(st.width) !== undefined ||
        st.flex === 1 ||
        st.flexGrow === 1;
      if (
        typeof p.onClick === "function" &&
        st.flexDirection === "row" &&
        wide &&
        kids.some((c) => c.type === "Text") &&
        kids.some((c) => c.type === "RNSVGSvgView") &&
        ![
          "space-between",
          "center",
          "space-around",
          "space-evenly",
          "flex-end",
        ].includes(String(st.justifyContent))
      )
        out.push({
          rule: "row-not-spread",
          detail: `"${textOf(n).trim().slice(0, 40)}" icon hugs the text in a wide row`,
        });
      // A filled card must be padded evenly top and bottom (footers that dock to the safe area
      // set bottom padding on purpose and have no background of their own).
      const pt = num(st.paddingTop ?? st.paddingVertical ?? st.padding);
      const pb = num(st.paddingBottom ?? st.paddingVertical ?? st.padding);
      if (
        st.backgroundColor &&
        st.borderRadius &&
        pt !== undefined &&
        pb !== undefined &&
        Math.abs(pt - pb) >= 8
      )
        out.push({
          rule: "padding-lopsided",
          detail: `card padding top ${pt} / bottom ${pb}`,
        });
      if (n.type === "Text") {
        const t = textOf(n);
        if (BAD_TEXT.test(t))
          out.push({ rule: "bad-text", detail: t.slice(0, 60) });
        const fs = num(st.fontSize);
        if (fs !== undefined && fs < 11 && t.trim())
          out.push({
            rule: "tiny-text",
            detail: `"${t.slice(0, 30)}" ${fs}pt`,
          });
      }
      if (
        st.experimental_backgroundImage &&
        !String(st.experimental_backgroundImage).includes("#11234A")
      )
        out.push({
          rule: "gradient",
          detail: String(st.experimental_backgroundImage),
        });
      const w = num(st.width);
      if (w !== undefined && w > 1200)
        out.push({ rule: "overflow", detail: `width ${w}` });
    });
  return out;
}
