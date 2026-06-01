"use client";

import type { Citation } from "@/lib/zod-schemas";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";

export function CitationPanel({
  citation,
  onClose,
}: {
  citation: Citation | null;
  onClose: () => void;
}) {
  if (!citation) return null;
  return (
    <aside className="flex w-full max-w-md flex-col border-l bg-card">
      <header className="flex items-center justify-between border-b p-4">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{citation.document_name}</p>
          <p className="text-xs text-muted-foreground">
            Chunk #{citation.chunk_index} · similarity {(citation.similarity * 100).toFixed(1)}%
          </p>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose}>
          <X className="h-4 w-4" />
        </Button>
      </header>
      <div className="flex-1 overflow-y-auto p-4">
        <p className="whitespace-pre-wrap text-sm leading-relaxed">{citation.snippet}</p>
      </div>
    </aside>
  );
}
