"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FileText, Trash2, Loader2, CheckCircle2, AlertTriangle } from "lucide-react";
import { formatBytes, formatDate } from "@/lib/utils";
import { toast } from "sonner";

interface Doc {
  id: string;
  name: string;
  mime_type: string;
  size_bytes: number;
  processed_at: string | null;
  error: string | null;
  created_at: string;
}

export function DocumentList({ refreshKey }: { refreshKey: number }) {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [loading, setLoading] = useState(true);

  async function fetchDocs() {
    const res = await fetch("/api/documents");
    const j = await res.json();
    setDocs(j.documents ?? []);
    setLoading(false);
  }

  useEffect(() => {
    fetchDocs();
  }, [refreshKey]);

  // Realtime subscription: refresh when any of our docs change processed_at / error.
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel("documents-changes")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "documents" },
        () => fetchDocs(),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  async function onDelete(id: string) {
    if (!confirm("Delete this document and all of its chunks?")) return;
    const res = await fetch(`/api/documents/${id}`, { method: "DELETE" });
    if (res.ok) {
      toast.success("Deleted");
      fetchDocs();
    } else toast.error("Delete failed");
  }

  if (loading) return <p className="text-sm text-muted-foreground">Loading...</p>;
  if (docs.length === 0)
    return <p className="text-sm text-muted-foreground">No documents yet — upload one above.</p>;

  return (
    <ul className="divide-y rounded-lg border bg-card">
      {docs.map((d) => (
        <li key={d.id} className="flex items-center gap-4 p-4">
          <FileText className="h-5 w-5 shrink-0 text-muted-foreground" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{d.name}</p>
            <p className="text-xs text-muted-foreground">
              {formatBytes(d.size_bytes)} · {formatDate(d.created_at)}
            </p>
            {d.error && <p className="mt-1 text-xs text-destructive">Error: {d.error}</p>}
          </div>
          <StatusBadge doc={d} />
          <Button variant="ghost" size="icon" onClick={() => onDelete(d.id)}>
            <Trash2 className="h-4 w-4" />
          </Button>
        </li>
      ))}
    </ul>
  );
}

function StatusBadge({ doc }: { doc: Doc }) {
  if (doc.error) {
    return (
      <Badge variant="destructive" className="gap-1">
        <AlertTriangle className="h-3 w-3" /> Failed
      </Badge>
    );
  }
  if (doc.processed_at) {
    return (
      <Badge variant="secondary" className="gap-1">
        <CheckCircle2 className="h-3 w-3" /> Ready
      </Badge>
    );
  }
  return (
    <Badge variant="outline" className="gap-1">
      <Loader2 className="h-3 w-3 animate-spin" /> Processing
    </Badge>
  );
}
