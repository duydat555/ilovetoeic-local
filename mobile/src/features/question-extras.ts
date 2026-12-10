/**
 * Evidence ("Dẫn chứng"), paraphrase and key-vocabulary parsing for answered
 * questions. Ported from the web (`client/src/utils/evidence.ts`,
 * `EvidencePanel.tsx`, `parseKeyVocabulary` in `services/api.ts`).
 */
export interface QuestionEvidence {
  citations: { label: string; text: string }[];
  paraphrase?: string;
}
export interface KeyWord {
  word: string;
  meaning: string;
}

export const cleanLaTeXSymbols = (text: string | undefined | null): string => {
  if (!text) return "";
  return text
    .replace(/\$\s*\\(?:implies|Longrightarrow|Rightarrow)\s*\$/gi, "⇒")
    .replace(/\\(?:implies|Longrightarrow|Rightarrow)/gi, "⇒")
    .replace(/\$\s*\\(?:rightarrow|to)\s*\$/gi, "→")
    .replace(/\\(?:rightarrow|to)/gi, "→")
    .replace(/\$\s*\\(?:iff|LongLeftrightarrow|Leftrightarrow)\s*\$/gi, "⇔")
    .replace(/\\(?:iff|LongLeftrightarrow|Leftrightarrow)/gi, "⇔")
    .replace(/\$\s*\\approx\s*\$/gi, "≈")
    .replace(/\\approx/gi, "≈")
    .replace(/\$\s*\\equiv\s*\$/gi, "≡")
    .replace(/\\equiv/gi, "≡")
    .replace(/\$\s*\\(?:le|leq)\s*\$/gi, "≤")
    .replace(/\\(?:le|leq)/gi, "≤")
    .replace(/\$\s*\\(?:ge|geq)\s*\$/gi, "≥")
    .replace(/\\(?:ge|geq)/gi, "≥")
    .replace(/\$\s*\\neq\s*\$/gi, "≠")
    .replace(/\\neq/gi, "≠")
    .replace(/\$\s*\\dots\s*\$/gi, "...")
    .replace(/\\dots/gi, "...");
};

const decodeBasicEntities = (value: string) =>
  value
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ");

const cleanDownloadedText = (value: string) =>
  cleanLaTeXSymbols(
    decodeBasicEntities(
      value
        .replace(/<br\s*\/?>/gi, "\n")
        .replace(/<\/p\s*>/gi, "\n")
        .replace(/<[^>]+>/g, "")
        .replace(/\*\*/g, "")
        .replace(/\r\n?/g, "\n"),
    ),
  )
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

/** Evidence is parsed only when the explanation has an explicit "Dẫn chứng" marker. */
export function parseQuestionEvidence(
  source?: string | null,
): QuestionEvidence | undefined {
  if (!source) return undefined;
  const normalized = cleanDownloadedText(source);
  const marker = /(?:^|[\n\r]+|[ \t]+)-?\s*Paraphrase\s*[:.\-–—]?\s*/i.exec(
    normalized,
  );
  const evidenceBlock = marker ? normalized.slice(0, marker.index) : normalized;
  const paraphrase = marker
    ? normalized.slice(marker.index + marker[0].length).trim()
    : "";
  const matches = [...evidenceBlock.matchAll(/Dẫn chứng(?:\s*(\d+))?\s*:/gi)];
  if (matches.length === 0) return undefined;
  const citations = matches
    .map((match, index) => {
      const start = (match.index ?? 0) + match[0].length;
      const end = matches[index + 1]?.index ?? evidenceBlock.length;
      const text = evidenceBlock
        .slice(start, end)
        .trim()
        .replace(/^\s*-\s*/, "")
        .replace(/\s*-\s*$/, "")
        .trim();
      return {
        label: match[1] ? `Dẫn chứng ${match[1]}` : "Dẫn chứng",
        text,
      };
    })
    .filter((c) => c.text.length > 0);
  if (!citations.length) return undefined;
  return { citations, paraphrase: paraphrase || undefined };
}

/** `"quote" (bản dịch)` -> quote + translation. */
export function splitCitationTranslation(text: string) {
  const trimmed = text.trim();
  const match = trimmed.match(/^([\s\S]*["”])\s*\(([\s\S]+)\)\s*[.!?]?$/);
  if (!match) return { quote: trimmed } as { quote: string; translation?: string };
  return { quote: match[1].trim(), translation: match[2].trim() } as {
    quote: string;
    translation?: string;
  };
}

const cleanParaphraseLabel = (str: string) =>
  (str || "")
    .replace(
      /^\s*(?:Bài\s*đọc|Bài\s*nghe|Đoạn\s*văn|Context|Passage)\s*[:.\-–—]?\s*/gi,
      "",
    )
    .replace(
      /^\s*(?:Đáp\s*án|Phương\s*án|Lựa\s*chọn|Answer|Option)\s*[:.\-–—]?\s*/gi,
      "",
    )
    .trim();

export function splitParaphrase(text: string) {
  if (!text) return null;
  let cleaned = cleanLaTeXSymbols(text).trim();
  cleaned = cleaned.replace(/^\s*-?\s*Paraphrase\s*[:.\-–—]?\s*/gi, "").trim();
  let source = "";
  let equivalent = "";
  let separatorSymbol = "⇒";
  const dapAn = cleaned.split(/(?:[\n\r]+|\s+)Đáp\s*án\s*[:.\-–—]\s*/i);
  if (dapAn.length === 2 && dapAn[0].trim() && dapAn[1].trim()) {
    source = cleanParaphraseLabel(dapAn[0]);
    equivalent = cleanParaphraseLabel(dapAn[1]);
  } else {
    const separator =
      /\s*(?:\$\\?(?:implies|Longrightarrow|Rightarrow|rightarrow|to)\$|\\(?:implies|Longrightarrow|Rightarrow|rightarrow|to)|==>|=>|-->|->|⇒|⟹|➔|➜|➞|➡|►|▶|→|⟶|↔|⇔|=|≈|≡)\s*/i;
    const match = separator.exec(cleaned);
    if (match && match.index !== -1) {
      source = cleanParaphraseLabel(cleaned.slice(0, match.index));
      equivalent = cleanParaphraseLabel(
        cleaned.slice(match.index + match[0].length),
      );
      const raw = match[0].trim();
      const arrow = /implies|rightarrow|to|=>|->|⇒|⟹|➔|➜|➞|➡|►|▶|→|⟶/i.test(
        raw,
      );
      separatorSymbol = arrow ? "⇒" : raw === "≈" ? "≈" : "=";
    } else {
      const lines = cleaned
        .split(/[\n\r]+/)
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length === 2) {
        source = cleanParaphraseLabel(lines[0]);
        equivalent = cleanParaphraseLabel(lines[1]);
      }
    }
  }
  source = cleanParaphraseLabel(source);
  equivalent = cleanParaphraseLabel(equivalent);
  if (!source || !equivalent) return null;
  return { source, equivalent, separatorSymbol };
}

/** `tu_vung` -> word/meaning rows (JSON array or `word : meaning` lines). */
export function parseKeyVocabulary(tuVung?: string | null): KeyWord[] {
  if (!tuVung || typeof tuVung !== "string") return [];
  const trimmed = tuVung.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith("[")) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (Array.isArray(parsed))
        return parsed
          .map((item: unknown) => {
            if (typeof item === "object" && item !== null) {
              const o = item as Record<string, unknown>;
              const text = (v: unknown) => (typeof v === "string" ? v : "");
              return {
                word: (
                  text(o.word) ||
                  text(o.vocab) ||
                  text(o.term) ||
                  text(o.tu)
                ).trim(),
                meaning: (
                  text(o.meaning) ||
                  text(o.dich) ||
                  text(o.definition) ||
                  text(o.nghia)
                ).trim(),
              };
            }
            return { word: String(item).trim(), meaning: "" };
          })
          .filter((i) => i.word);
    } catch {
      // fall through to the plain-text format
    }
  }
  // Split on newline, | or ; outside brackets (commas list several meanings).
  const rawItems: string[] = [];
  let current = "";
  let paren = 0;
  let bracket = 0;
  for (const char of trimmed) {
    if (char === "(") paren++;
    else if (char === ")") paren = Math.max(0, paren - 1);
    else if (char === "[") bracket++;
    else if (char === "]") bracket = Math.max(0, bracket - 1);
    if (paren === 0 && bracket === 0 && /[\n|;]/.test(char)) {
      if (current.trim()) rawItems.push(current.trim());
      current = "";
    } else current += char;
  }
  if (current.trim()) rawItems.push(current.trim());
  const items: KeyWord[] = [];
  for (const raw of rawItems) {
    const sep = raw.match(/^([^:=\-–—]+)[:=\-–—](.+)$/);
    if (sep && sep[1].trim()) {
      items.push({ word: sep[1].trim(), meaning: sep[2].trim() });
      continue;
    }
    const pos = raw.match(
      /^(.+?\s*\((?:v|n|adj|adv|phr|prep|conj|pron|num)\))\s+(.+)$/i,
    );
    if (pos && pos[1].trim()) {
      items.push({ word: pos[1].trim(), meaning: pos[2].trim() });
      continue;
    }
    const paren2 = raw.match(/^(.+?)\s*\(([^)]+)\)$/);
    if (paren2 && paren2[1].trim()) {
      items.push({ word: paren2[1].trim(), meaning: paren2[2].trim() });
      continue;
    }
    items.push({ word: raw, meaning: "" });
  }
  return items;
}

/** The English headword to look up: drops a trailing "(v)" style marker. */
export const lookupWord = (word: string) =>
  word
    .replace(/\s*\((?:v|n|adj|adv|phr|prep|conj|pron|num)\)\s*$/i, "")
    .trim();
