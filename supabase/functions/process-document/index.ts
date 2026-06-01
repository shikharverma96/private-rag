// Supabase Edge Function: process-document
// Triggered by Next.js API after upload. Downloads file from Storage, parses,
// chunks (500 tokens, 50 overlap), embeds via Transformers.js (BGE-small-en-v1.5),
// batch-inserts into document_chunks, updates documents.processed_at.
//
// Deployed with: supabase functions deploy process-document --no-verify-jwt
// (auth happens via service-role key from invoking Next.js server)

// deno-lint-ignore-file no-explicit-any
import { serve } from "https://deno.land/std@0.208.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.6";
import { pipeline, env as xenovaEnv } from "https://esm.sh/@xenova/transformers@2.17.2";

xenovaEnv.allowLocalModels = false;
xenovaEnv.useBrowserCache = false;

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const EMBEDDING_MODEL = Deno.env.get("EMBEDDING_MODEL") ?? "Xenova/bge-small-en-v1.5";

interface ProcessRequest {
  document_id: string;
  user_id: string;
}

// Approximate token count — 1 token ≈ 4 chars for English; good enough for chunk boundaries.
function approxTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

// Word-boundary chunker. tokens-per-chunk default 500, overlap 50.
function chunk(text: string, tokensPerChunk = 500, overlap = 50): string[] {
  const charsPerChunk = tokensPerChunk * 4;
  const overlapChars = overlap * 4;
  const words = text.split(/\s+/);
  const chunks: string[] = [];
  let current: string[] = [];
  let currentLen = 0;

  for (const w of words) {
    if (currentLen + w.length + 1 > charsPerChunk && current.length > 0) {
      chunks.push(current.join(" "));
      // overlap: keep last overlapChars worth
      const tail: string[] = [];
      let tailLen = 0;
      for (let i = current.length - 1; i >= 0 && tailLen < overlapChars; i--) {
        tail.unshift(current[i]);
        tailLen += current[i].length + 1;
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

async function parsePdf(bytes: Uint8Array): Promise<string> {
  // pdf-parse on Deno via esm.sh
  const pdfParse = (await import("https://esm.sh/pdf-parse@1.1.1")).default;
  const data = await pdfParse(bytes);
  return data.text ?? "";
}

async function parseDocx(bytes: Uint8Array): Promise<string> {
  const mammoth = await import("https://esm.sh/mammoth@1.8.0");
  const result = await mammoth.extractRawText({ buffer: bytes });
  return result.value ?? "";
}

function decodeText(bytes: Uint8Array): string {
  return new TextDecoder("utf-8").decode(bytes);
}

async function embedBatch(texts: string[]): Promise<number[][]> {
  // Cache pipeline on globalThis to amortize cold start across invocations
  const g = globalThis as any;
  if (!g.__embedder) {
    g.__embedder = await pipeline("feature-extraction", EMBEDDING_MODEL, {
      quantized: true,
    });
  }
  const embedder = g.__embedder;
  const out: number[][] = [];
  for (const t of texts) {
    const tensor = await embedder(t, { pooling: "mean", normalize: true });
    out.push(Array.from(tensor.data as Float32Array));
  }
  return out;
}

serve(async (req) => {
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  let body: ProcessRequest;
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: "invalid_json" }), { status: 400 });
  }

  const { document_id, user_id } = body;
  if (!document_id || !user_id) {
    return new Response(JSON.stringify({ error: "missing_fields" }), { status: 400 });
  }

  const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });

  // 1. Fetch document row
  const { data: doc, error: docErr } = await supabase
    .from("documents")
    .select("*")
    .eq("id", document_id)
    .eq("user_id", user_id)
    .single();

  if (docErr || !doc) {
    return new Response(JSON.stringify({ error: "document_not_found" }), { status: 404 });
  }

  try {
    // 2. Download file from Storage
    const { data: file, error: dlErr } = await supabase.storage
      .from("documents")
      .download(doc.storage_path);

    if (dlErr || !file) throw new Error(`download_failed: ${dlErr?.message}`);

    const bytes = new Uint8Array(await file.arrayBuffer());

    // 3. Parse based on mime
    let text = "";
    const mime = doc.mime_type as string;
    if (mime === "application/pdf") {
      text = await parsePdf(bytes);
    } else if (
      mime === "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ) {
      text = await parseDocx(bytes);
    } else if (mime === "text/plain" || mime === "text/markdown") {
      text = decodeText(bytes);
    } else {
      throw new Error(`unsupported_mime: ${mime}`);
    }

    if (!text.trim()) throw new Error("empty_document");

    // 4. Chunk
    const chunks = chunk(text, 500, 50);
    if (chunks.length === 0) throw new Error("no_chunks");

    // 5. Embed (batched in groups of 16 to limit memory)
    const rows: Array<Record<string, any>> = [];
    const BATCH = 16;
    for (let i = 0; i < chunks.length; i += BATCH) {
      const slice = chunks.slice(i, i + BATCH);
      const embeddings = await embedBatch(slice);
      slice.forEach((content, j) => {
        rows.push({
          document_id,
          user_id,
          chunk_index: i + j,
          content,
          embedding: embeddings[j],
          token_count: approxTokens(content),
          metadata: { source: doc.name },
        });
      });
    }

    // 6. Batch-insert chunks
    const { error: insErr } = await supabase.from("document_chunks").insert(rows);
    if (insErr) throw new Error(`insert_failed: ${insErr.message}`);

    // 7. Mark processed
    await supabase
      .from("documents")
      .update({ processed_at: new Date().toISOString(), error: null })
      .eq("id", document_id);

    return new Response(
      JSON.stringify({ ok: true, chunks: rows.length }),
      { headers: { "Content-Type": "application/json" } },
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await supabase
      .from("documents")
      .update({ error: msg.slice(0, 500) })
      .eq("id", document_id);
    return new Response(JSON.stringify({ error: msg }), { status: 500 });
  }
});
