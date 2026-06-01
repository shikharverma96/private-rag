import { createClient } from "@/lib/supabase/server";
import { ChatRequestSchema } from "@/lib/zod-schemas";
import { chatLimiter } from "@/lib/rate-limit";
import { retrieve } from "@/lib/rag/retrieval";
import { buildSourcesBlock, resolveCitations } from "@/lib/rag/citations";
import { computeConfidence, HONEST_OFFLINE_MESSAGE, isConfident } from "@/lib/rag/confidence";
import { getInferenceClient } from "@/lib/llm/router";
import type { ChatMessage } from "@/lib/llm/types";

export const runtime = "nodejs";
export const maxDuration = 60;

interface UserSettings {
  top_k: number;
  confidence_threshold: number;
  embedding_model: string;
  inference_backend: "groq" | "ollama";
}

const DEFAULTS: UserSettings = {
  top_k: 6,
  confidence_threshold: 0.65,
  embedding_model: "Xenova/bge-small-en-v1.5",
  inference_backend: "groq",
};

const SYSTEM_PROMPT = `You are Private RAG, a document Q&A assistant. You answer ONLY from the
provided Sources. When you use a source, cite it inline with the format [#N] where
N matches the source's number. Multiple citations like [#1][#3] are fine.

Rules:
- Never invent facts beyond the Sources. If the Sources don't contain enough to
  answer, say so plainly.
- Prefer short, direct answers backed by citations.
- If the user asks a meta question (greeting, "what can you do"), answer briefly
  without citations.`;

export async function POST(req: Request) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return jsonError("unauthorized", 401);

  // Rate limit
  const rl = await chatLimiter.limit(`c:${user.id}`);
  if (!rl.success) return jsonError("rate_limited", 429);

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError("invalid_json", 400);
  }
  const parsed = ChatRequestSchema.safeParse(body);
  if (!parsed.success) return jsonError("invalid_request", 400);

  const { message, session_id } = parsed.data;

  // Load settings (fall back to defaults if row missing).
  const { data: settingsRow } = await supabase
    .from("user_settings")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();
  const settings: UserSettings = { ...DEFAULTS, ...(settingsRow ?? {}) };

  // Ensure session
  let sessionId: string;
  if (session_id) {
    sessionId = session_id;
  } else {
    const { data: newSession, error: sErr } = await supabase
      .from("chat_sessions")
      .insert({ user_id: user.id, name: message.slice(0, 60) })
      .select("id")
      .single();
    if (sErr || !newSession) return jsonError("session_create_failed", 500);
    sessionId = newSession.id as string;
  }

  // Persist user message
  await supabase.from("chat_messages").insert({
    session_id: sessionId,
    user_id: user.id,
    role: "user",
    content: message,
  });

  // Retrieve
  const t0 = Date.now();
  let chunks;
  try {
    chunks = await retrieve(supabase, message, {
      topK: settings.top_k,
      userId: user.id,
      embeddingModel: settings.embedding_model,
    });
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : "retrieval_failed", 500);
  }
  const confidence = computeConfidence(chunks);
  const confident = isConfident(confidence, settings.confidence_threshold);

  const sourcesBlock = buildSourcesBlock(chunks);

  // Honest-offline: if not confident, return canned message + related chunks as
  // citations, without invoking the model at all. Eliminates hallucination risk.
  if (!confident || chunks.length === 0) {
    const responseText =
      chunks.length === 0
        ? "I don't see any indexed documents that match this question yet. Upload a document on the Documents tab, then try again."
        : `${HONEST_OFFLINE_MESSAGE}\n\n${chunks
            .slice(0, 3)
            .map((c, i) => `[#${i + 1}] ${c.document_name} (chunk ${c.chunk_index}): ${c.content.slice(0, 180)}...`)
            .join("\n\n")}`;
    const citations = resolveCitations(responseText, chunks);
    await supabase.from("chat_messages").insert({
      session_id: sessionId,
      user_id: user.id,
      role: "assistant",
      content: responseText,
      citations,
      retrieval_confidence: confidence,
      model_used: "honest_offline_gate",
    });
    await supabase.from("query_audit_log").insert({
      user_id: user.id,
      query: message,
      retrieved_chunk_ids: chunks.map((c) => c.id),
      confidence,
      latency_ms: Date.now() - t0,
      model_used: "honest_offline_gate",
      backend: settings.inference_backend,
    });
    return streamCannedSSE(responseText, sessionId, citations, confidence);
  }

  // Stream model response
  const llm = getInferenceClient(settings.inference_backend);
  const messages: ChatMessage[] = [
    { role: "system", content: `${SYSTEM_PROMPT}\n\nSources:\n${sourcesBlock}` },
    { role: "user", content: message },
  ];

  const encoder = new TextEncoder();
  let fullText = "";

  const stream = new ReadableStream({
    async start(controller) {
      // Send the session id + retrieval metadata up front (event: meta)
      controller.enqueue(
        encoder.encode(
          `event: meta\ndata: ${JSON.stringify({
            session_id: sessionId,
            confidence,
            chunk_ids: chunks.map((c) => c.id),
            model: llm.model,
            backend: llm.id,
          })}\n\n`,
        ),
      );

      try {
        for await (const delta of llm.stream({ messages, temperature: 0.2, max_tokens: 1024 })) {
          fullText += delta;
          controller.enqueue(encoder.encode(`event: token\ndata: ${JSON.stringify(delta)}\n\n`));
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        controller.enqueue(encoder.encode(`event: error\ndata: ${JSON.stringify(msg)}\n\n`));
        controller.close();
        return;
      }

      // Resolve citations and persist
      const citations = resolveCitations(fullText, chunks);
      await supabase.from("chat_messages").insert({
        session_id: sessionId,
        user_id: user.id,
        role: "assistant",
        content: fullText,
        citations,
        retrieval_confidence: confidence,
        model_used: `${llm.id}:${llm.model}`,
      });
      await supabase.from("query_audit_log").insert({
        user_id: user.id,
        query: message,
        retrieved_chunk_ids: chunks.map((c) => c.id),
        confidence,
        latency_ms: Date.now() - t0,
        model_used: `${llm.id}:${llm.model}`,
        backend: settings.inference_backend,
      });

      controller.enqueue(
        encoder.encode(`event: done\ndata: ${JSON.stringify({ citations })}\n\n`),
      );
      controller.close();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

function jsonError(code: string, status: number) {
  return new Response(JSON.stringify({ error: code }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function streamCannedSSE(
  text: string,
  sessionId: string,
  citations: ReturnType<typeof resolveCitations>,
  confidence: number,
) {
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(
        encoder.encode(
          `event: meta\ndata: ${JSON.stringify({
            session_id: sessionId,
            confidence,
            chunk_ids: citations.map((c) => c.chunk_id),
            model: "honest_offline_gate",
            backend: "n/a",
          })}\n\n`,
        ),
      );
      controller.enqueue(encoder.encode(`event: token\ndata: ${JSON.stringify(text)}\n\n`));
      controller.enqueue(encoder.encode(`event: done\ndata: ${JSON.stringify({ citations })}\n\n`));
      controller.close();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
    },
  });
}
