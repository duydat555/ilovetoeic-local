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
