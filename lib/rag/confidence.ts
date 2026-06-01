/**
 * Confidence scoring + honest-offline gate.
 *
 * Strategy: confidence = mean of top-k cosine similarities (already in [0,1]
 * because BGE embeddings are L2-normalized and we use 1 - cosine_distance).
 * Weighted toward top match: top-1 counts double.
 *
 * If confidence < threshold, the system MUST tell the user it can't answer
 * confidently. We don't hide this; we surface what we did find as related
 * material. No hallucination.
 */

export interface ScoredChunk {
  similarity: number;
}

export function computeConfidence(scored: ScoredChunk[]): number {
  if (scored.length === 0) return 0;
  const top = scored[0]?.similarity ?? 0;
  const meanRest =
    scored.length > 1
      ? scored.slice(1).reduce((s, c) => s + c.similarity, 0) / (scored.length - 1)
      : top;
  // Weight top match 2x.
  const score = (2 * top + meanRest) / 3;
  return Math.max(0, Math.min(1, score));
}

export function isConfident(confidence: number, threshold: number): boolean {
  return confidence >= threshold;
}

export const HONEST_OFFLINE_MESSAGE =
  "I don't have enough information in your documents to answer this confidently. Here's what I found that may be related:";
