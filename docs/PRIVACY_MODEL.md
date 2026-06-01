# Privacy model

This document is normative — it specifies exactly what Private RAG does with user data. The `/privacy` page in the running app mirrors these claims with live values.

## Data classes

| Data | Where it lives | Encrypted at rest | Encrypted in transit | Who can read it |
|---|---|---|---|---|
| Uploaded document file | Supabase Storage, bucket `documents`, path `{user_id}/{uuid}-{filename}` | Yes (AES-256, Supabase platform) | Yes (TLS) | Only the owning user, enforced by RLS policy on `storage.objects` |
| Parsed text + embeddings (`document_chunks`) | Postgres + pgvector | Yes (AES-256 on Supabase) | Yes (TLS) | Only the owning user, enforced by RLS policy on `document_chunks` |
| Chat messages (`chat_messages`) | Postgres | Yes | Yes | Owning user via RLS |
| Audit log (`query_audit_log`) | Postgres | Yes | Yes | Owning user via RLS |
| User settings (`user_settings`) | Postgres | Yes | Yes | Owning user via RLS |
| Auth session | Cookies (HttpOnly, Secure, SameSite=Lax) | n/a | Yes | Browser + Next.js server |

## What leaves the device / your infra

| Backend | Data sent externally | Recipient | Notes |
|---|---|---|---|
| `INFERENCE_BACKEND=groq` (default) | Query text + top-K retrieved chunks (≤ top-K × 500 tokens) per chat request | Groq Cloud API (`api.groq.com`) | Groq's TOS state they do not train on API traffic. The document file itself never leaves Supabase — only the textual chunk content needed for context. |
| `INFERENCE_BACKEND=ollama` | Nothing | n/a | The Ollama daemon runs on `localhost:11434`. All prompt assembly and inference is local. The Privacy panel diagram updates to reflect this. |

In **both** modes:

- The original file is uploaded directly to your Supabase Storage bucket. It does not pass through any third party.
- Embeddings are computed *inside* a Supabase Edge Function (Deno runtime, your project) — `@xenova/transformers` runs ONNX models in-process. No embedding service is called.
- The browser ↔ Next.js connection is TLS. Next.js ↔ Supabase is TLS. Next.js ↔ Groq (Groq mode only) is TLS.

## What is logged

Every chat query writes a row to `query_audit_log` with:

- `query` (text the user typed)
- `retrieved_chunk_ids` (array of chunk UUIDs that were fed to the model — or *would have been*, in honest-offline mode)
- `confidence` (numeric)
- `latency_ms`
- `model_used` (e.g. `groq:llama-3.1-70b-versatile`, `ollama:llama3.1:8b`, or `honest_offline_gate`)
- `backend` (`groq` | `ollama`)
- `created_at`

This log is visible to the user on `/privacy` and **only** to them (RLS). It serves transparency, debugging, and self-audit — there is no operator dashboard.

There is no off-platform analytics, no third-party error reporting, no marketing pixel.

## Honest-offline gate

A retrieval confidence below the user-configured threshold short-circuits the inference call. The chat route returns a canned "I don't have enough information" message plus the top-3 nearest chunks as related material, with `model_used = honest_offline_gate`. **No prompt is sent to the inference provider in this case** — both a privacy and a cost win.

## Tenant isolation

Every table that holds user data has:

```sql
alter table <t> enable row level security;
create policy "<t>_all_own" on <t> for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());
```

Storage bucket `documents` is private and has equivalent policies keyed on the first folder segment (`{user_id}/...`). The RPC `match_chunks` uses `security invoker`, which means the cosine-similarity query runs as the calling user — RLS applies automatically.

A user cannot list, read, or write rows or files belonging to anyone else, even by guessing IDs.

## Rate limiting

- 30 chat messages / hour per user
- 10 document uploads / hour per user

Limits are enforced server-side via Upstash Redis sliding-window before any expensive work (embedding, model call, storage write) is performed. Returning 429 is by design.

## Threat model assumptions

We assume:

1. **The operator (you) controls the Supabase project keys.** Service-role key is server-only (never shipped to the browser). If it leaks, all RLS is bypassed.
2. **Supabase is a trusted platform** for at-rest encryption and key management. If you don't trust the operator, run Supabase yourself or swap the storage/DB out — the abstraction boundary is small.
3. **The inference provider (Groq) is a trusted operator** for traffic it sees in Groq mode. If you don't want this, switch to Ollama mode.
4. **The user's browser is not compromised.** We use HttpOnly cookies for the session; we don't put secrets in `localStorage`.
5. **Email provider for magic links is trusted.** A compromised email account compromises auth.

We do **not** defend against:

- A Supabase admin reading the database (operator threat — out of scope; mitigation is to self-host).
- Side-channel attacks on the inference provider's infrastructure (Groq mode).
- An attacker with valid user credentials (use 2FA on email, rotate sessions).
