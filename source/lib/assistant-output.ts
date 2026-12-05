type Positioned = { at?: number; url?: string };

function sourceKey(value: string | undefined) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    url.searchParams.delete('utm_source');
    url.hash = '';
    return url.href;
  } catch {
    return undefined;
  }
}

export function cleanAssistantOutput<T extends Positioned>(text: string, citations: T[]) {
  const removed = new Uint8Array(text.length);
  const verified = new Set(citations.map(source => sourceKey(source.url)).filter(Boolean));
  if (verified.size) {
    for (const match of text.matchAll(/\[[^\]\r\n]+\]\((https?:\/\/[^\s)]+)\)/g)) {
      const key = sourceKey(match[1]);
      if (!key || !verified.has(key)) continue;
      const start = match.index;
      const end = start + match[0].length;
      const wrapped = text[start - 1] === '(' && text[end] === ')';
      const first = wrapped ? start - 1 : start;
      removed.fill(1, text[first - 1] === ' ' ? first - 1 : first, wrapped ? end + 1 : end);
    }
  }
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
