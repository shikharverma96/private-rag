/**
 * Token-approximated word-boundary chunker.
 *
 * Uses ~4 chars per token heuristic — good enough for chunk boundary decisions
 * with BGE-small (max 512 tokens). For exact accounting at retrieval time use
 * the model's tokenizer; for chunking, this is fast and stable.
 */

export interface ChunkOptions {
  tokensPerChunk?: number; // default 500
  overlapTokens?: number; // default 50
}

export function approxTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

export function chunkText(text: string, opts: ChunkOptions = {}): string[] {
  const tokensPerChunk = opts.tokensPerChunk ?? 500;
  const overlapTokens = opts.overlapTokens ?? 50;
  const charsPerChunk = tokensPerChunk * 4;
  const overlapChars = overlapTokens * 4;

  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];

  const words = normalized.split(/\s+/);
  const chunks: string[] = [];
  let current: string[] = [];
  let currentLen = 0;

  for (const w of words) {
    if (currentLen + w.length + 1 > charsPerChunk && current.length > 0) {
      chunks.push(current.join(" "));
      const tail: string[] = [];
      let tailLen = 0;
      for (let i = current.length - 1; i >= 0 && tailLen < overlapChars; i--) {
        const word = current[i];
        if (word === undefined) continue;
        tail.unshift(word);
        tailLen += word.length + 1;
      }
      current = tail;
      currentLen = tail.reduce((s, x) => s + x.length + 1, 0);
    }
    current.push(w);
    currentLen += w.length + 1;
  }
  if (current.length > 0) chunks.push(current.join(" "));

  return chunks.filter((c) => c.trim().length > 0);
}
