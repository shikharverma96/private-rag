import { GroqClient } from "./groq";
import { OllamaClient } from "./ollama";
import type { InferenceClient } from "./types";

export type Backend = "groq" | "ollama";

/**
 * Inference router. Reads `INFERENCE_BACKEND` env var (`groq` | `ollama`)
 * and returns the matching client. Both implementations conform to the
 * same `InferenceClient` interface — the rest of the codebase has no
 * knowledge of which provider is wired in.
 *
 * To swap: set `INFERENCE_BACKEND=ollama` in `.env.local` and restart.
 * No code changes. This is the portfolio talking point.
 */
export function getInferenceClient(override?: Backend): InferenceClient {
  const backend = (override ?? (process.env.INFERENCE_BACKEND as Backend | undefined) ?? "groq").toLowerCase();
  switch (backend) {
    case "ollama":
      return new OllamaClient();
    case "groq":
      return new GroqClient();
    default:
      throw new Error(`Unknown INFERENCE_BACKEND: ${backend}`);
  }
}

export function activeBackend(): Backend {
  return ((process.env.INFERENCE_BACKEND as Backend | undefined) ?? "groq").toLowerCase() as Backend;
}
