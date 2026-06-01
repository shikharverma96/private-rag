import type { Citation } from "@/lib/zod-schemas";

/**
 * Citation handling.
 *
 * Model is instructed to write citations as `[#1]`, `[#2]` etc. inline,
 * referring to the 1-indexed position in the retrieved-chunks list we pass
 * in the system prompt. After streaming completes, we extract every `[#N]`
 * occurrence and resolve it back to the chunk metadata so the UI can render
 * clickable citations that highlight the source.
 */

export interface RetrievedChunk {
  id: string;
  document_id: string;
  document_name: string;
  chunk_index: number;
  content: string;
  similarity: number;
}

/** Build the "Sources" block injected into the system prompt. */
export function buildSourcesBlock(chunks: RetrievedChunk[]): string {
  if (chunks.length === 0) return "(no sources)";
  return chunks
    .map(
      (c, i) =>
        `[#${i + 1}] (${c.document_name}, chunk ${c.chunk_index}, sim=${c.similarity.toFixed(3)}):\n${c.content}`,
    )
    .join("\n\n");
}

/** Extract referenced indices from generated text (1-indexed). */
export function extractCitationIndices(text: string): number[] {
  const re = /\[#(\d+)\]/g;
  const found = new Set<number>();
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const raw = m[1];
    if (raw === undefined) continue;
    const n = Number.parseInt(raw, 10);
    if (Number.isInteger(n) && n > 0) found.add(n);
  }
  return Array.from(found).sort((a, b) => a - b);
}

/** Resolve referenced indices into structured citations for the response payload. */
export function resolveCitations(text: string, chunks: RetrievedChunk[]): Citation[] {
  const indices = extractCitationIndices(text);
  const out: Citation[] = [];
  for (const idx of indices) {
    const chunk = chunks[idx - 1];
    if (!chunk) continue;
    out.push({
      chunk_id: chunk.id,
      document_id: chunk.document_id,
      document_name: chunk.document_name,
      chunk_index: chunk.chunk_index,
      similarity: chunk.similarity,
      snippet: chunk.content.slice(0, 240),
    });
  }
  return out;
}
