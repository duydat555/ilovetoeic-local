import React from "react";
import { Text, View, type TextStyle } from "react-native";
import { colors, fonts } from "../core/theme";

/**
 * Hiển thị câu trả lời của AI (markdown nhẹ) bằng View/Text thuần, không WebView.
 * Hỗ trợ: tiêu đề #, danh sách gạch đầu dòng/đánh số (có thụt lề), **đậm**, *nghiêng*,
 * `mã`, khối ```mã```, bảng |a|b|, đường kẻ ---, và các ký hiệu LaTeX hay gặp ($\rightarrow$).
 * Đoạn đang stream chưa đóng dấu (** chưa có cặp) vẫn hiện như chữ thường cho tới khi đủ cặp.
 */

const LATEX: [RegExp, string][] = [
  [/\\(?:long)?rightarrow|\\to\b/g, "→"],
  [/\\(?:long)?leftarrow/g, "←"],
  [/\\(?:Rightarrow|implies)/g, "⇒"],
  [/\\leftrightarrow/g, "↔"],
  [/\\times/g, "×"],
  [/\\neq?/g, "≠"],
  [/\\approx/g, "≈"],
  [/\\leq?/g, "≤"],
  [/\\geq?/g, "≥"],
  [/\\ldots|\\dots/g, "…"],
  [/\\text\{([^}]*)\}/g, "$1"],
  [/\\%/g, "%"],
];

/** Bỏ vỏ $…$ quanh công thức ngắn và đổi lệnh LaTeX thành ký hiệu. */
export function cleanLatex(text: string): string {
  let out = text.replace(/\$\$?([^$\n]*\\[^$\n]*)\$\$?/g, "$1");
  for (const [re, to] of LATEX) out = out.replace(re, to);
  return out;
}

type Inline =
  | { kind: "text"; text: string }
  | { kind: "bold" | "italic" | "code"; children: Inline[] };

const INLINE =
  /\*\*\*([^*]+?)\*\*\*|\*\*(.+?)\*\*|`([^`\n]+)`|\*(?=[^\s*])((?:\*\*[^*\n]+\*\*|[^*\n])+?)(?<=\S)\*(?!\*)/;

export function parseInline(src: string): Inline[] {
  const out: Inline[] = [];
  let rest = src;
  while (rest) {
    const m = INLINE.exec(rest);
    if (!m) {
      out.push({ kind: "text", text: rest });
      break;
    }
    if (m.index > 0) out.push({ kind: "text", text: rest.slice(0, m.index) });
    if (m[1] !== undefined)
      out.push({
        kind: "bold",
        children: [{ kind: "italic", children: parseInline(m[1]) }],
      });
    else if (m[2] !== undefined)
      out.push({ kind: "bold", children: parseInline(m[2]) });
    else if (m[3] !== undefined)
      out.push({ kind: "code", children: [{ kind: "text", text: m[3] }] });
    else out.push({ kind: "italic", children: parseInline(m[4]) });
    rest = rest.slice(m.index + m[0].length);
  }
  return out;
}

export type Block =
  | { kind: "heading"; level: number; text: string }
  | { kind: "item"; marker: string; indent: number; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "code"; text: string }
  | { kind: "table"; rows: string[][] }
  | { kind: "rule" };

const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((c) => c.trim());

export function parseBlocks(source: string): Block[] {
  const lines = cleanLatex(source).replace(/\r/g, "").split("\n");
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ kind: "paragraph", text: para.join("\n") });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      flush();
      const code: string[] = [];
      i++;
      while (i < lines.length && !/^\s*```/.test(lines[i]))
        code.push(lines[i++]);
      blocks.push({ kind: "code", text: code.join("\n") });
      continue;
    }
    if (!line.trim()) {
      flush();
      continue;
    }
    const heading = /^\s{0,3}(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      flush();
      blocks.push({
        kind: "heading",
        level: heading[1].length,
        text: heading[2].replace(/\s*#+\s*$/, ""),
      });
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      flush();
      blocks.push({ kind: "rule" });
      continue;
    }
    if (line.includes("|") && /^\s*\|?.+\|.+/.test(line)) {
      const next = lines[i + 1] ?? "";
      if (/^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(next)) {
        flush();
        const rows = [cells(line)];
        i += 2;
        while (i < lines.length && lines[i].includes("|") && lines[i].trim())
          rows.push(cells(lines[i++]));
        i--;
        blocks.push({ kind: "table", rows });
        continue;
      }
    }
    const item = /^(\s*)([-*+•]|\d+[.)])\s+(.*)$/.exec(line);
    if (item) {
      flush();
      const bullet = /^[-*+•]$/.test(item[2]);
      blocks.push({
        kind: "item",
        marker: bullet ? "•" : item[2],
        indent: Math.min(
          3,
          Math.floor(item[1].replace(/\t/g, "  ").length / 2),
        ),
        text: item[3],
      });
      continue;
    }
    para.push(line.trim());
  }
  flush();
  return blocks;
}

function Inlines({
  nodes,
  style,
}: {
  nodes: Inline[];
  style: TextStyle;
}): React.ReactElement {
  return (
    <>
      {nodes.map((n, i) => {
        if (n.kind === "text") return n.text;
        if (n.kind === "bold")
          return (
            <Text key={i} style={{ fontFamily: fonts.bold }}>
              <Inlines nodes={n.children} style={style} />
            </Text>
          );
        if (n.kind === "italic")
          return (
            <Text key={i} style={{ fontStyle: "italic" }}>
              <Inlines nodes={n.children} style={style} />
            </Text>
          );
        return (
          <Text
            key={i}
            style={{
              fontFamily: "Menlo",
              fontSize: (style.fontSize ?? 15) - 1,
              backgroundColor: "#E3E8F4",
            }}
          >
            {" "}
            <Inlines nodes={n.children} style={style} />{" "}
          </Text>
        );
      })}
    </>
  );
}

export function RichText({
  text,
  color = colors.navy,
  size = 15,
}: {
  text: string;
  color?: string;
  size?: number;
}) {
  const base: TextStyle = {
    fontFamily: fonts.regular,
    fontSize: size,
    lineHeight: Math.round(size * 1.5),
    color,
  };
  const blocks = parseBlocks(text);
  return (
    <View style={{ gap: 8 }}>
      {blocks.map((b, i) => {
        if (b.kind === "heading")
          return (
            <Text
              key={i}
              selectable
              accessibilityRole="header"
              style={{
                ...base,
                fontFamily: fonts.bold,
                fontSize: b.level <= 2 ? size + 3 : size + 1,
                lineHeight: Math.round(
                  (b.level <= 2 ? size + 3 : size + 1) * 1.4,
                ),
                marginTop: i ? 4 : 0,
              }}
            >
              <Inlines nodes={parseInline(b.text)} style={base} />
            </Text>
          );
        if (b.kind === "item")
          return (
            <View
              key={i}
              style={{
                flexDirection: "row",
                gap: 8,
                paddingLeft: b.indent * 16,
              }}
            >
              <Text style={{ ...base, minWidth: 18 }}>{b.marker}</Text>
              <Text selectable style={{ ...base, flex: 1 }}>
                <Inlines nodes={parseInline(b.text)} style={base} />
              </Text>
            </View>
          );
        if (b.kind === "code")
          return (
            <View
              key={i}
              style={{
                backgroundColor: "#E3E8F4",
                borderRadius: 10,
                padding: 10,
              }}
            >
              <Text
                selectable
                style={{
                  ...base,
                  fontFamily: "Menlo",
                  fontSize: size - 2,
                  lineHeight: Math.round((size - 2) * 1.5),
                }}
              >
                {b.text}
              </Text>
            </View>
          );
        if (b.kind === "rule")
          return (
            <View
              key={i}
              style={{
                height: 1,
                backgroundColor: "#D5DBE8",
                marginVertical: 4,
              }}
            />
          );
        if (b.kind === "table")
          return (
            <View
              key={i}
              style={{
                borderWidth: 1,
                borderColor: "#D5DBE8",
                borderRadius: 10,
                overflow: "hidden",
              }}
            >
              {b.rows.map((row, r) => (
                <View
                  key={r}
                  style={{
                    flexDirection: "row",
                    backgroundColor: r === 0 ? "#E3E8F4" : "transparent",
                    borderTopWidth: r ? 1 : 0,
                    borderColor: "#D5DBE8",
                  }}
                >
                  {row.map((cell, c) => (
                    <Text
                      key={c}
                      selectable
                      style={{
                        ...base,
                        flex: 1,
                        padding: 8,
                        fontSize: size - 1,
                        lineHeight: Math.round((size - 1) * 1.4),
                        fontFamily: r === 0 ? fonts.bold : fonts.regular,
                      }}
                    >
                      <Inlines nodes={parseInline(cell)} style={base} />
                    </Text>
                  ))}
                </View>
              ))}
            </View>
          );
        return (
          <Text key={i} selectable style={base}>
            <Inlines nodes={parseInline(b.text)} style={base} />
          </Text>
        );
      })}
    </View>
  );
}
