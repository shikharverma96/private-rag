"use client";

import type { Citation } from "@/lib/zod-schemas";
import { cn } from "@/lib/utils";

export function CitationPill({
  index,
  citation,
  onClick,
}: {
  index: number;
  citation?: Citation;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={citation ? `${citation.document_name} (chunk ${citation.chunk_index})` : `Source #${index}`}
      className={cn(
        "mx-0.5 inline-flex h-5 min-w-[1.5rem] items-center justify-center rounded-md border bg-secondary px-1.5 text-[10px] font-semibold text-secondary-foreground transition-colors hover:bg-primary hover:text-primary-foreground",
      )}
    >
      #{index}
    </button>
  );
}
