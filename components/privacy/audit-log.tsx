"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/utils";

interface AuditEntry {
  id: string;
  query: string;
  retrieved_chunk_ids: string[];
  confidence: number | null;
  latency_ms: number | null;
  model_used: string | null;
  backend: string | null;
  created_at: string;
}

export function AuditLog() {
  const [entries, setEntries] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/audit")
      .then((r) => r.json())
      .then((j) => {
        setEntries(j.entries ?? []);
        setLoading(false);
      });
  }, []);

  if (loading) return <p className="text-sm text-muted-foreground">Loading audit log...</p>;
  if (entries.length === 0)
    return <p className="text-sm text-muted-foreground">No queries logged yet.</p>;

  return (
    <ul className="divide-y rounded-lg border bg-card">
      {entries.map((e) => (
        <li key={e.id} className="p-4">
          <p className="text-sm font-medium">{e.query}</p>
          <div className="mt-2 flex flex-wrap gap-1.5 text-[10px]">
            <Badge variant="outline">{formatDate(e.created_at)}</Badge>
            {e.confidence !== null && (
              <Badge variant="outline">confidence {(e.confidence * 100).toFixed(0)}%</Badge>
            )}
            {e.latency_ms !== null && <Badge variant="outline">{e.latency_ms}ms</Badge>}
            {e.backend && <Badge variant="outline">backend: {e.backend}</Badge>}
            {e.model_used && <Badge variant="outline">{e.model_used}</Badge>}
            <Badge variant="outline">{e.retrieved_chunk_ids.length} chunks</Badge>
          </div>
        </li>
      ))}
    </ul>
  );
}
