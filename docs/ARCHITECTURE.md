# Architecture

## High-level flow

```
┌────────────┐   1. signup/login (magic link)
│   Browser  │ ──────────────────────────────────────────────┐
└─────┬──────┘                                                │
      │                                                       ▼
      │   2. drag-drop PDF ─────► POST /api/upload   ┌──────────────┐
      │                                              │  Supabase    │
      │                                              │  Auth        │
      │                                              └──────┬───────┘
      │                                                     │ session cookie
      ▼                                                     ▼
┌─────────────────┐    3. file ──► storage.documents  ┌──────────────┐
│  Next.js (Node) │ ─────────────────────────────────►│ Supabase     │
│  Route Handlers │    4. row  ──► documents table    │ Storage + DB │
└──────┬──────────┘    5. invoke ──► edge fn          │  (Postgres + │
       │ SSE                                          │   pgvector)  │
       │                                              └──────┬───────┘
       │                                                     │
       │              ┌──────────────────────────────────────┘
       │              │ 6. download → parse → chunk → embed → insert chunks
       │              ▼
       │       ┌──────────────┐
       │       │  Edge Fn     │   Deno · @xenova/transformers
       │       │  process-    │   BGE-small-en-v1.5 (384 dims)
       │       │  document    │
       │       └──────────────┘
       │
       │   7. POST /api/chat  ─────► retrieve top-K via match_chunks RPC
       │                              compute confidence (weighted top-K cosine)
       │                              ├── below threshold ─► honest-offline canned reply
       │                              └── above threshold ─► InferenceClient.stream(...)
       │                                                     ├── Groq SDK   (Llama 3.1 70B)
       │                                                     └── Ollama HTTP (local)
       ▼
   token deltas → SSE → browser renders bubble → on `done` event, [#N] pills resolved
```

## Inference router (the portfolio piece)

`lib/llm/types.ts` defines the contract:

```ts
export interface InferenceClient {
  readonly id: string;
  readonly name: string;
  readonly model: string;
  stream(params: CompletionParams): AsyncIterable<string>;
}
```

`lib/llm/router.ts` reads `INFERENCE_BACKEND` and returns either `GroqClient` or `OllamaClient`. The chat route also lets the per-user `inference_backend` setting override the env var at request time, which means a single deployment can serve cloud-mode and local-mode users simultaneously.

Both adapters yield text deltas — the chat route is agnostic to the provider. To add a new backend (e.g. Anthropic, Bedrock, vLLM), drop a new class implementing the interface and add it to the router switch.

## Retrieval

1. Query text → `embedQuery` (Transformers.js, BGE-small-en-v1.5)
2. Postgres `match_chunks(query_embedding, top_k, user_id)` RPC — cosine via `vector_cosine_ops` IVFFlat index
3. RPC runs `SECURITY INVOKER` — RLS automatically enforced on `document_chunks`
4. Hydrate `documents.name` for citation display (single round-trip)

## Confidence + honest-offline gate

`lib/rag/confidence.ts` computes a weighted score: top-1 counts double, mean of the rest is added, divided by 3, clamped to `[0,1]`. Below the threshold (per-user, default 0.65) the chat route bypasses the model entirely and returns a canned message plus the top-3 retrieved chunks as citations. No tokens are sent to Groq / Ollama in this case — both economic and privacy savings.

## Streaming protocol

The chat endpoint emits Server-Sent Events with three event types:

- `meta` — session id, retrieval confidence, chunk IDs, model + backend (sent once, up front)
- `token` — JSON-encoded text delta
- `done` — final citations payload

The client (`ChatInterface`) parses these to update the assistant bubble and to populate citation pills only after the model finishes.

## RLS model

Every table has a policy of the form:

```sql
create policy "x_all_own" on public.table_x
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());
```

`document_chunks` carries a denormalized `user_id` column specifically to keep this policy cheap (no joins through `documents`). Storage policies enforce the same via the path prefix `{user_id}/...`.

## Rate limiting

`@upstash/ratelimit` sliding-window limiters: 30 chats/hour, 10 uploads/hour per user, keyed by Supabase user id. If Upstash env vars are missing the limiters are permissive (for local dev).

## Realtime processing status

The Documents page subscribes to `postgres_changes` on `public.documents`. When the Edge Function updates `processed_at` (or `error`), the row flips from "Processing" → "Ready" / "Failed" without a refresh.
