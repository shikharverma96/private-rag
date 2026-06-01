import { describe, it, expect } from "vitest";
import { chunkText, approxTokens } from "@/lib/rag/chunker";

describe("approxTokens", () => {
  it("returns 0 for empty string", () => {
    expect(approxTokens("")).toBe(0);
  });
  it("uses ~4 chars per token heuristic", () => {
    expect(approxTokens("a".repeat(400))).toBe(100);
  });
});

describe("chunkText", () => {
  it("returns empty array for empty input", () => {
    expect(chunkText("")).toEqual([]);
    expect(chunkText("   \n\n  ")).toEqual([]);
  });

  it("returns a single chunk for short input", () => {
    const text = "hello world this is a short doc.";
    const chunks = chunkText(text, { tokensPerChunk: 500, overlapTokens: 50 });
    expect(chunks).toHaveLength(1);
    expect(chunks[0]).toBe(text);
  });

  it("splits long input into multiple chunks", () => {
    const word = "lorem ";
    const text = word.repeat(2000); // ~12000 chars ~ 3000 tokens
    const chunks = chunkText(text, { tokensPerChunk: 500, overlapTokens: 50 });
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(c.length).toBeGreaterThan(0);
  });

  it("overlap between adjacent chunks is non-empty when overlap > 0", () => {
    const text = Array.from({ length: 1000 }, (_, i) => `word${i}`).join(" ");
    const chunks = chunkText(text, { tokensPerChunk: 200, overlapTokens: 50 });
    expect(chunks.length).toBeGreaterThan(1);
    // The first word of chunk[1] must appear somewhere in chunk[0] (proves overlap).
    const wordsA = new Set(chunks[0]!.split(" "));
    const firstOfB = chunks[1]!.split(" ")[0]!;
    expect(wordsA.has(firstOfB)).toBe(true);
  });

  it("respects custom tokens-per-chunk", () => {
    const text = "x ".repeat(2000);
    const small = chunkText(text, { tokensPerChunk: 100, overlapTokens: 10 });
    const big = chunkText(text, { tokensPerChunk: 1000, overlapTokens: 10 });
    expect(small.length).toBeGreaterThan(big.length);
  });
});
