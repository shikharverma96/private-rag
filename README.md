# Private RAG

A production-grade document Q&A assistant that demonstrates **on-device AI principles** in a deployed web app: privacy isolation, transparent data flow, honest offline behavior, and a swappable inference backend.

Upload your documents. Ask questions. Get answers with **inline citations to the exact source chunks**. Toggle a single env var (`INFERENCE_BACKEND=ollama`) to swap Groq cloud for fully local Ollama — same UX, zero external calls.

---

## What makes this different

| | Most RAG demos | Private RAG |
|---|---|---|
| **Inference** | Hard-coded to OpenAI / Anthropic | Swap Groq ↔ local Ollama with one env var |
| **Hallucination** | Model fills in gaps confidently | Honest-offline gate — below threshold the assistant says "I don't know" with what it *did* find |
| **Privacy** | Vague "we don't store your data" copy | Live data-flow diagram + per-user audit log of every query, retrieved chunks, latency, and backend used |
| **Tenant isolation** | Optional / not shown | Postgres RLS + Storage policies enforce `user_id = auth.uid()` on every table |
| **Citations** | Numbered footer at best | `[#N]` pills inline, click to highlight the exact source chunk |

---

## Tech stack

- **Frontend** — Next.js 14 App Router, TypeScript strict, Tailwind, shadcn/ui, react-flow
- **Backend** — Next.js Route Handlers (Node runtime), Vercel AI SDK for SSE streaming
- **Inference** — Groq SDK (Llama 3.1 70B) by default · Ollama adapter for local
- **Embeddings** — BGE-small-en-v1.5 (384 dims) via `@xenova/transformers` in a Supabase Edge Function (Deno)
- **Storage / DB** — Supabase (Postgres + pgvector + Auth + Storage)
- **Rate limit** — Upstash Redis sliding-window (30 chats/h, 10 uploads/h per user)
- **Parsing** — `pdf-parse`, `mammoth` (DOCX)
- **Testing** — Vitest (unit), Playwright (E2E)
- **CI/CD** — GitHub Actions → Vercel

---

## Features

1. **Auth** — Supabase magic-link email
2. **Document upload** — Drag-drop PDF / DOCX / TXT / MD (≤ 25 MB). Files go to a **private** Supabase bucket; an Edge Function parses, chunks (500 tokens, 50 overlap), embeds, and inserts into pgvector
3. **Streaming chat** — SSE token-by-token streaming with inline `[#1] [#2]` citations. Click a pill → source-chunk panel opens
4. **Honest offline UX** — Every response carries a retrieval confidence score. Below the threshold (default 0.65) the assistant *refuses* to answer and instead shows what it found
5. **Privacy panel** — `/privacy` shows a live react-flow diagram of where your data goes, plus a per-user audit log of every query
6. **Settings** — Per-user inference backend, embedding model, chunk size, top-K, confidence threshold — all RLS-scoped

---

## Privacy architecture

```
Browser ──TLS──▶ Next.js ──┬──▶ Supabase Storage (private bucket, AES-256 at rest)
                            ├──▶ Supabase Edge Fn (parse → chunk → embed)
                            ├──▶ Postgres + pgvector (RLS, AES-256 at rest)
                            ├──▶ Inference: Groq Cloud  ⟵ LEAVES DEVICE (Groq mode)
                            │                 or Local Ollama (localhost:11434, never leaves)
                            └──▶ query_audit_log (every retrieval transparently logged)
```

- **Tenant isolation** — every table has RLS forcing `user_id = auth.uid()`. Storage bucket has equivalent policies on object paths. A user cannot read or write rows / files belonging to anyone else.
- **At rest** — Supabase encrypts Storage and Postgres with AES-256.
- **In transit** — TLS between every hop.
- **What leaves your infra** — *only* in Groq mode: the query + top-K chunks (≤ top-K × 500 tokens) per request. In Ollama mode: nothing.
- **What is logged** — every query, the retrieved chunk IDs, the confidence, latency, model, and backend. Visible to you and only you on `/privacy`.

Full threat model in [docs/PRIVACY_MODEL.md](docs/PRIVACY_MODEL.md).

---

## Swap to local inference (Ollama)

The whole codebase talks to a single `InferenceClient` interface (`lib/llm/types.ts`). `lib/llm/router.ts` picks the implementation at runtime from `INFERENCE_BACKEND`.

```bash
# 1. Install + start Ollama
curl -fsSL https://ollama.com/install.sh | sh
ollama serve &              # daemon on localhost:11434

# 2. Pull a model
ollama pull llama3.1:8b

# 3. Switch Private RAG over
echo 'INFERENCE_BACKEND=ollama'   >> .env.local
echo 'OLLAMA_BASE_URL=http://localhost:11434' >> .env.local
echo 'OLLAMA_MODEL=llama3.1:8b'   >> .env.local

# 4. Restart
pnpm dev
```

No code changes. The Privacy panel automatically flips its diagram to show the inference edge stays on-device.

---

## Local setup

```bash
# 1. Clone + install
git clone https://github.com/shikharverma96/private-rag.git
cd private-rag
pnpm install

# 2. Provision Supabase
#   - Create project at supabase.com
#   - SQL editor: paste supabase/migrations/0001_init.sql, run
#   - Deploy edge function:
#       supabase functions deploy process-document --no-verify-jwt
#   - Set EMBEDDING_MODEL env on the function (Supabase dashboard)

# 3. Copy env template
cp .env.example .env.local
#   Fill in: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY,
#            SUPABASE_SERVICE_ROLE_KEY, GROQ_API_KEY,
#            UPSTASH_REDIS_REST_URL, UPSTASH_REDIS_REST_TOKEN

# 4. Dev
pnpm dev
```

Open <http://localhost:3000>.

### Tests

```bash
pnpm test          # vitest unit tests (chunker, citations, confidence)
pnpm test:e2e      # Playwright E2E (requires E2E_TEST_EMAIL + E2E_TEST_PASSWORD)
pnpm typecheck
pnpm lint
```

### Deploy

```bash
vercel --prod
```

Vercel reads `.env.production` from project settings. The Edge Function lives in Supabase, not Vercel.

---

## File map

```
app/
  api/
    chat/route.ts              # SSE streaming, retrieval, citations, audit, honest-offline gate
    upload/route.ts            # Storage upload → DB insert → Edge Function invoke
    documents/                 # list + delete
    settings/route.ts          # GET/PUT user_settings
    audit/route.ts             # query audit log
  (auth)/                      # /login + /auth/callback
  (app)/
    chat/page.tsx
    documents/page.tsx
    privacy/page.tsx           # react-flow diagram + audit log
    settings/page.tsx

components/
  chat/                        # ChatInterface, MessageBubble, CitationPill, CitationPanel
  documents/                   # UploadZone (react-dropzone), DocumentList (Realtime)
  privacy/                     # DataFlowDiagram, AuditLog
  settings/                    # SettingsForm
  ui/                          # shadcn primitives

lib/
  llm/
    types.ts                   # InferenceClient interface (the contract)
    router.ts                  # picks Groq | Ollama from INFERENCE_BACKEND
    groq.ts                    # Groq adapter
    ollama.ts                  # Ollama adapter (native NDJSON streaming)
  rag/
    chunker.ts                 # word-boundary chunker with overlap
    embed.ts                   # query-side embedding (BGE via Transformers.js)
    retrieval.ts               # match_chunks RPC + doc-name hydration
    citations.ts               # build sources block, extract + resolve [#N]
    confidence.ts              # weighted top-K confidence + honest-offline message
  supabase/
    client.ts, server.ts, middleware.ts
  rate-limit.ts                # Upstash sliding-window limiters
  zod-schemas.ts               # API boundary schemas

supabase/
  migrations/0001_init.sql     # tables + RLS + match_chunks RPC + storage policies
  functions/process-document/  # Deno Edge Function: download → parse → chunk → embed → insert

tests/
  unit/                        # vitest: chunker, citations, confidence
  e2e/                         # playwright: upload-and-query flow

docs/
  ARCHITECTURE.md
  PRIVACY_MODEL.md
  RECORDING_GUIDE.md
```

---

## License

MIT
