import type { SupabaseClient } from "@supabase/supabase-js";
import { embedQuery } from "./embed";
import type { RetrievedChunk } from "./citations";

export interface RetrievalOptions {
  topK: number;
  userId: string;
  embeddingModel?: string;
}

interface MatchRow {
  id: string;
  document_id: string;
  chunk_index: number;
  content: string;
  similarity: number;
  metadata: Record<string, unknown>;
}

/**
 * Retrieve top-K most similar chunks for a query.
 * RLS-enforced by passing filter_user_id; the RPC runs SECURITY INVOKER.
 */
export async function retrieve(
  supabase: SupabaseClient,
  query: string,
  opts: RetrievalOptions,
): Promise<RetrievedChunk[]> {
  const embedding = await embedQuery(query, opts.embeddingModel);

  const { data, error } = await supabase.rpc("match_chunks", {
    query_embedding: embedding,
    match_count: opts.topK,
    filter_user_id: opts.userId,
  });

  if (error) throw new Error(`retrieval_failed: ${error.message}`);
  const rows = (data ?? []) as MatchRow[];

  if (rows.length === 0) return [];

  // Hydrate document names in a single query.
  const docIds = Array.from(new Set(rows.map((r) => r.document_id)));
  const { data: docs } = await supabase
    .from("documents")
    .select("id, name")
    .in("id", docIds);

  const nameById = new Map<string, string>();
  for (const d of docs ?? []) nameById.set(d.id as string, d.name as string);

  return rows.map((r) => ({
    id: r.id,
    document_id: r.document_id,
    document_name: nameById.get(r.document_id) ?? "Document",
    chunk_index: r.chunk_index,
    content: r.content,
    similarity: r.similarity,
  }));
}
