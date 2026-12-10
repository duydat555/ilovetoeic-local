// Pure NDJSON line parser: no imports so it can be unit-tested directly under Node.
export interface NdjsonParser {
  push(chunk: string): void;
  flush(): void;
}

export function createNdjsonParser(
  onObject: (value: unknown) => void,
): NdjsonParser {
  let buffer = "";

  const handleLine = (raw: string) => {
    const line = raw.replace(/\r$/, "").trim();
    if (!line) return;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      return;
    }
    if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed))
      return;
    onObject(parsed);
  };

  return {
    push(chunk: string) {
      buffer += chunk;
      let index = buffer.indexOf("\n");
      while (index !== -1) {
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 1);
        handleLine(line);
        index = buffer.indexOf("\n");
      }
    },
    flush() {
      const rest = buffer;
      buffer = "";
      handleLine(rest);
    },
  };
}
