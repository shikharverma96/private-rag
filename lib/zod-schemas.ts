import { z } from "zod";

// Server boundary schemas.

export const UploadInitSchema = z.object({
  name: z.string().min(1).max(255),
  mime_type: z.enum([
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "text/plain",
    "text/markdown",
  ]),
  size_bytes: z.number().int().positive().max(25 * 1024 * 1024), // 25 MB
});
export type UploadInit = z.infer<typeof UploadInitSchema>;

export const ChatRequestSchema = z.object({
  session_id: z.string().uuid().optional(),
  message: z.string().min(1).max(4000),
});
export type ChatRequest = z.infer<typeof ChatRequestSchema>;

export const SettingsSchema = z.object({
  inference_backend: z.enum(["groq", "ollama"]),
  embedding_model: z.string().min(1),
  chunk_size: z.number().int().min(100).max(2000),
  chunk_overlap: z.number().int().min(0).max(500),
  top_k: z.number().int().min(1).max(20),
  confidence_threshold: z.number().min(0).max(1),
});
export type Settings = z.infer<typeof SettingsSchema>;

export const CitationSchema = z.object({
  chunk_id: z.string().uuid(),
  document_id: z.string().uuid(),
  document_name: z.string(),
  chunk_index: z.number().int().nonnegative(),
  similarity: z.number(),
  snippet: z.string(),
});
export type Citation = z.infer<typeof CitationSchema>;
