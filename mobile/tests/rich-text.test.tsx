import React from "react";
import { describe, expect, it } from "@jest/globals";
import { render, screen } from "@testing-library/react-native";
import {
  RichText,
  cleanLatex,
  parseBlocks,
  parseInline,
} from "../src/components/rich-text";

const SAMPLE = `### 2. Các trường hợp khác cần lưu ý

*   **Since còn là liên từ chỉ nguyên nhân (bởi vì):**
    - *Since it was raining, we stayed home.* → Vì trời đang mưa.
*   **Phân biệt với Before:**
    - *Example: **Before** deciding to replace.* → Trước khi.

**Mẹo nhỏ cho bạn:** chọn **mốc năm** cụ thể $\\rightarrow$ chọn **Since**.`;

describe("RichText", () => {
  it("renders markdown instead of showing the raw symbols", async () => {
    await render(<RichText text={SAMPLE} />);
    const all = JSON.stringify(screen.toJSON());
    expect(all).not.toMatch(/###|\*\*|\\rightarrow|\$/);
    expect(all).toContain("2. Các trường hợp khác cần lưu ý");
    expect(all).toContain("→");
    expect(screen.getByRole("header")).toBeTruthy();
    expect(screen.getAllByText("•").length).toBe(4);
  });

  it("parses headings, nested bullets, bold and italic", () => {
    const blocks = parseBlocks(SAMPLE);
    expect(blocks[0]).toMatchObject({ kind: "heading", level: 3 });
    expect(blocks[1]).toMatchObject({ kind: "item", indent: 0 });
    expect(blocks[2]).toMatchObject({ kind: "item", indent: 2 });
    expect(parseInline("a **b** *c*").map((n) => n.kind)).toEqual([
      "text",
      "bold",
      "text",
      "italic",
    ]);
  });

  it("handles bold inside italic", () => {
    const [n] = parseInline("*Mr. B works **for** six years.*");
    expect(n.kind).toBe("italic");
    expect(JSON.stringify(n)).toContain('"bold"');
    expect(JSON.stringify(parseInline("*a* và *b*"))).not.toContain("*");
  });

  it("keeps unfinished streaming markers as plain text", async () => {
    await render(<RichText text="Đây là **chưa đóng" />);
    expect(JSON.stringify(screen.toJSON())).toContain("**chưa đóng");
  });

  it("turns common LaTeX into symbols", () => {
    expect(cleanLatex("a $\\rightarrow$ b, $\\times$ 2")).toBe("a → b, × 2");
    expect(cleanLatex("giá $5 và $6")).toBe("giá $5 và $6");
  });

  it("renders tables and code fences", async () => {
    await render(
      <RichText text={"| A | B |\n|---|---|\n| 1 | 2 |\n\n```\nx = 1\n```"} />,
    );
    expect(screen.getByText("A")).toBeTruthy();
    expect(screen.getByText("2")).toBeTruthy();
    expect(screen.getByText("x = 1")).toBeTruthy();
  });
});
