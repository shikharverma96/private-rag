import type { CompletionParams, InferenceClient } from "./types";

/**
 * Ollama adapter. Conforms to the same `InferenceClient` interface as Groq.
 * Talks to a local Ollama server (default http://localhost:11434) via its
 * native /api/chat NDJSON streaming endpoint — no SDK required.
 *
 * To switch: set INFERENCE_BACKEND=ollama and start `ollama serve`.
 */
export class OllamaClient implements InferenceClient {
  readonly id = "ollama";
  readonly name = "Local Ollama";
  readonly model: string;
  private baseUrl: string;

  constructor(opts?: { baseUrl?: string; model?: string }) {
    this.baseUrl = (opts?.baseUrl ?? process.env.OLLAMA_BASE_URL ?? "http://localhost:11434").replace(
      /\/$/,
      "",
    );
    this.model = opts?.model ?? process.env.OLLAMA_MODEL ?? "llama3.1:8b";
  }

  async *stream(params: CompletionParams): AsyncIterable<string> {
    const res = await fetch(`${this.baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: this.model,
        messages: params.messages,
        stream: true,
        options: {
          temperature: params.temperature ?? 0.2,
          num_predict: params.max_tokens ?? 1024,
        },
      }),
    });

    if (!res.ok || !res.body) {
      throw new Error(`Ollama error ${res.status}: ${await res.text().catch(() => "")}`);
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      // NDJSON — one JSON object per line.
      let nl: number;
      while ((nl = buffer.indexOf("\n")) >= 0) {
        const line = buffer.slice(0, nl).trim();
        buffer = buffer.slice(nl + 1);
        if (!line) continue;
        try {
          const obj = JSON.parse(line) as { message?: { content?: string }; done?: boolean };
          const delta = obj.message?.content;
          if (delta) yield delta;
          if (obj.done) return;
        } catch {
          // skip malformed line
        }
      }
    }
  }
}
