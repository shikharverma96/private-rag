import { pipeline, env as xenovaEnv } from "@xenova/transformers";

(xenovaEnv as { allowLocalModels: boolean }).allowLocalModels = false;
(xenovaEnv as { useBrowserCache: boolean }).useBrowserCache = false;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let _embedder: any = null;

async function getEmbedder(model: string) {
  if (_embedder) return _embedder;
  _embedder = await pipeline("feature-extraction", model, { quantized: true });
  return _embedder;
}

/**
 * Embed a single query for retrieval. Used at chat time (server side) when
 * the user sends a message. BGE-small-en-v1.5 → 384-dim L2-normalized vector.
 *
 * Document chunks are embedded in the Edge Function (Deno) — same model.
 */
export async function embedQuery(
  query: string,
  model = process.env.EMBEDDING_MODEL ?? "Xenova/bge-small-en-v1.5",
): Promise<number[]> {
  const embedder = await getEmbedder(model);
  const tensor = await embedder(query, { pooling: "mean", normalize: true });
  return Array.from(tensor.data as Float32Array);
}
