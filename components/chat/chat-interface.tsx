"use client";

import { useEffect, useRef, useState } from "react";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Send } from "lucide-react";
import { toast } from "sonner";
import type { Citation } from "@/lib/zod-schemas";
import { MessageBubble, type ChatMsg } from "./message-bubble";
import { CitationPanel } from "./citation-panel";

interface StreamMeta {
  session_id: string;
  confidence: number;
  chunk_ids: string[];
  model: string;
  backend: string;
}

export function ChatInterface() {
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [sessionId, setSessionId] = useState<string | undefined>();
  const [streaming, setStreaming] = useState(false);
  const [focusedCitation, setFocusedCitation] = useState<Citation | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  async function onSend() {
    const trimmed = input.trim();
    if (!trimmed || streaming) return;
    setInput("");

    const userMsg: ChatMsg = { id: crypto.randomUUID(), role: "user", content: trimmed };
    const assistantId = crypto.randomUUID();
    setMessages((prev) => [
      ...prev,
      userMsg,
      { id: assistantId, role: "assistant", content: "" },
    ]);
    setStreaming(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId, message: trimmed }),
      });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j.error ?? `chat_failed_${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        // SSE: event: <type>\ndata: <json>\n\n
        let sep: number;
        while ((sep = buffer.indexOf("\n\n")) >= 0) {
          const raw = buffer.slice(0, sep);
          buffer = buffer.slice(sep + 2);

          let event = "message";
          let data = "";
          for (const line of raw.split("\n")) {
            if (line.startsWith("event: ")) event = line.slice(7).trim();
            else if (line.startsWith("data: ")) data += line.slice(6);
          }

          if (event === "meta") {
            const meta = JSON.parse(data) as StreamMeta;
            setSessionId(meta.session_id);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, confidence: meta.confidence, model: `${meta.backend}:${meta.model}` }
                  : m,
              ),
            );
          } else if (event === "token") {
            const delta = JSON.parse(data) as string;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, content: m.content + delta } : m,
              ),
            );
          } else if (event === "done") {
            const { citations } = JSON.parse(data) as { citations: Citation[] };
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, citations } : m)),
            );
          } else if (event === "error") {
            const err = JSON.parse(data) as string;
            toast.error(err);
          }
        }
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Chat error");
    } finally {
      setStreaming(false);
    }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      onSend();
    }
  }

  return (
    <div className="flex h-screen w-full">
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-b px-6 py-4">
          <h1 className="text-lg font-semibold tracking-tight">Chat</h1>
          <p className="text-xs text-muted-foreground">
            Answers cite the document chunks they came from. Below the confidence
            threshold the assistant tells you so — no hallucination.
          </p>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          {messages.length === 0 && (
            <div className="rounded-lg border bg-card p-6 text-sm text-muted-foreground">
              Ask a question about your uploaded documents. Try: <em>&ldquo;Summarize the key
              findings.&rdquo;</em>
            </div>
          )}
          {messages.map((m) => (
            <MessageBubble key={m.id} msg={m} onCitationClick={setFocusedCitation} />
          ))}
          <div ref={endRef} />
        </div>

        <footer className="border-t bg-card p-4">
          <div className="flex items-end gap-2">
            <Textarea
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder="Ask anything about your documents..."
              className="min-h-[44px] resize-none"
              rows={1}
              disabled={streaming}
            />
            <Button onClick={onSend} disabled={!input.trim() || streaming}>
              <Send className="h-4 w-4" />
            </Button>
          </div>
          <p className="mt-2 text-[10px] text-muted-foreground">
            Press Enter to send · Shift+Enter for newline
          </p>
        </footer>
      </div>

      <CitationPanel citation={focusedCitation} onClose={() => setFocusedCitation(null)} />
    </div>
  );
}
