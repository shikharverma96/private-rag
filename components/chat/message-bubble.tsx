"use client";

import React from "react";
import type { Citation } from "@/lib/zod-schemas";
import { CitationPill } from "./citation-pill";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

export interface ChatMsg {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: Citation[];
  confidence?: number;
  model?: string;
}

/**
 * Renders an assistant message with inline citation pills replacing every
 * `[#N]` occurrence. Citations are clickable — onCitationClick is called
 * with the resolved Citation so the parent can scroll/highlight the source.
 */
function renderWithCitations(
  text: string,
  citations: Citation[] | undefined,
  onClick: (c: Citation) => void,
): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const re = /\[#(\d+)\]/g;
  let lastIdx = 0;
  let m: RegExpExecArray | null;
  let key = 0;
  while ((m = re.exec(text)) !== null) {
    if (m.index > lastIdx) parts.push(<span key={key++}>{text.slice(lastIdx, m.index)}</span>);
    const raw = m[1];
    if (raw === undefined) continue;
    const n = Number.parseInt(raw, 10);
    const cit = citations?.[n - 1];
    parts.push(
      <CitationPill key={key++} index={n} citation={cit} onClick={cit ? () => onClick(cit) : undefined} />,
    );
    lastIdx = m.index + m[0].length;
  }
  if (lastIdx < text.length) parts.push(<span key={key++}>{text.slice(lastIdx)}</span>);
  return parts;
}

export function MessageBubble({
  msg,
  onCitationClick,
}: {
  msg: ChatMsg;
  onCitationClick?: (c: Citation) => void;
}) {
  const isUser = msg.role === "user";
  return (
    <div className={cn("flex w-full", isUser ? "justify-end" : "justify-start")}>
      <div
        className={cn(
          "max-w-2xl rounded-lg px-4 py-3 text-sm",
          isUser ? "bg-primary text-primary-foreground" : "border bg-card",
        )}
      >
        <div className="whitespace-pre-wrap leading-relaxed">
          {isUser ? msg.content : renderWithCitations(msg.content, msg.citations, onCitationClick ?? (() => {}))}
        </div>
        {!isUser && (msg.confidence !== undefined || msg.model) && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {msg.confidence !== undefined && (
              <Badge variant="outline" className="text-[10px]">
                confidence {(msg.confidence * 100).toFixed(0)}%
              </Badge>
            )}
            {msg.model && (
              <Badge variant="outline" className="text-[10px]">
                {msg.model}
              </Badge>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
