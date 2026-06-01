import { describe, it, expect } from "vitest";
import { buildSourcesBlock, extractCitationIndices, resolveCitations } from "@/lib/rag/citations";

const chunks = [
  { id: "11111111-1111-1111-1111-111111111111", document_id: "d1", document_name: "DocA", chunk_index: 0, content: "A0", similarity: 0.9 },
  { id: "22222222-2222-2222-2222-222222222222", document_id: "d1", document_name: "DocA", chunk_index: 1, content: "A1", similarity: 0.8 },
  { id: "33333333-3333-3333-3333-333333333333", document_id: "d2", document_name: "DocB", chunk_index: 0, content: "B0", similarity: 0.7 },
];

describe("buildSourcesBlock", () => {
  it("returns placeholder for empty list", () => {
    expect(buildSourcesBlock([])).toContain("no sources");
  });
  it("numbers sources 1-indexed", () => {
    const block = buildSourcesBlock(chunks);
    expect(block).toContain("[#1]");
    expect(block).toContain("[#2]");
    expect(block).toContain("[#3]");
    expect(block).toContain("DocA");
    expect(block).toContain("DocB");
  });
});

describe("extractCitationIndices", () => {
  it("extracts all [#N] occurrences uniquely and sorted", () => {
    const text = "Foo [#2] bar [#1] baz [#2] [#3].";
    expect(extractCitationIndices(text)).toEqual([1, 2, 3]);
  });
  it("ignores malformed citations", () => {
    expect(extractCitationIndices("[#] [#abc] [#-1] [#0]")).toEqual([]);
  });
});

describe("resolveCitations", () => {
  it("maps indices back to chunks", () => {
    const text = "See [#1] and [#3].";
    const out = resolveCitations(text, chunks);
    expect(out.map((c) => c.chunk_id)).toEqual([
      "11111111-1111-1111-1111-111111111111",
      "33333333-3333-3333-3333-333333333333",
    ]);
    expect(out[0]!.document_name).toBe("DocA");
    expect(out[1]!.document_name).toBe("DocB");
  });
  it("skips indices out of range", () => {
    expect(resolveCitations("[#99]", chunks)).toEqual([]);
  });
});
