/**
 * Unified inference interface — every backend (Groq, Ollama, future ones)
 * implements `InferenceClient` so a single env var swap suffices to change provider.
 *
 * Streaming returns an async iterable of text deltas. Citations are not the
 * model's responsibility — they're attached by the caller from retrieval.
 */

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface CompletionParams {
  messages: ChatMessage[];
  temperature?: number;
  max_tokens?: number;
}

export interface InferenceClient {
  /** Provider id ("groq" | "ollama") — surfaced in audit log + UI. */
  readonly id: string;
  /** Display name for UI. */
  readonly name: string;
  /** Model identifier (e.g. "llama-3.1-70b-versatile"). */
  readonly model: string;
  /** Streams text deltas until completion. */
  stream(params: CompletionParams): AsyncIterable<string>;
}
