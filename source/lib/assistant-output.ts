type Positioned = { at?: number };

export function cleanAssistantOutput<T extends Positioned>(text: string, citations: T[]) {
  const removed = new Uint8Array(text.length);
  for (const match of text.matchAll(/^[\t ]*\{[\t ]*"(?:calculator|web_search|tool_call)"\s*:[^\r\n]*(?:\r?\n|$)|\*\*([^*\r\n]+)\*\*/gm)) {
    const start = match.index;
    const end = start + match[0].length;
    if (match[1]) {
      removed.fill(1, start, start + 2);
      removed.fill(1, end - 2, end);
    } else {
      removed.fill(1, start, end);
    }
  }
  const output: string[] = [];
  const indexes = [0];
  for (let i = 0; i < text.length; i++) {
    if (!removed[i]) output.push(text[i]);
    indexes.push(output.length);
  }
  return {
    text: output.join('').trimEnd(),
    citations: citations.map(source => source.at === undefined ? source : {
      ...source, at: indexes[Math.max(0, Math.min(source.at, text.length))],
    }),
  };
}
