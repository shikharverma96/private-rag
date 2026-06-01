import Groq from "groq-sdk";
import type { CompletionParams, InferenceClient } from "./types";

export class GroqClient implements InferenceClient {
  readonly id = "groq";
  readonly name = "Groq Cloud";
  readonly model: string;
  private client: Groq;

  constructor(opts?: { apiKey?: string; model?: string }) {
    const apiKey = opts?.apiKey ?? process.env.GROQ_API_KEY;
    if (!apiKey) throw new Error("GROQ_API_KEY is not set");
    this.client = new Groq({ apiKey });
    this.model = opts?.model ?? process.env.GROQ_MODEL ?? "llama-3.1-70b-versatile";
  }

  async *stream(params: CompletionParams): AsyncIterable<string> {
    const completion = await this.client.chat.completions.create({
      model: this.model,
      messages: params.messages,
      temperature: params.temperature ?? 0.2,
      max_tokens: params.max_tokens ?? 1024,
      stream: true,
    });

    for await (const chunk of completion) {
      const delta = chunk.choices[0]?.delta?.content;
      if (delta) yield delta;
    }
  }
}
