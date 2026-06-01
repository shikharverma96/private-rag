"use client";

import { useState } from "react";
import { UploadZone } from "@/components/documents/upload-zone";
import { DocumentList } from "@/components/documents/document-list";

export default function DocumentsPage() {
  const [refreshKey, setRefreshKey] = useState(0);

  return (
    <div className="container mx-auto max-w-4xl px-6 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">Documents</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Upload PDF, DOCX, TXT, or Markdown files. Files are parsed, chunked, and embedded
          locally in your Supabase project. RLS ensures no other user can see them.
        </p>
      </header>

      <section className="mb-8">
        <UploadZone onUploaded={() => setRefreshKey((k) => k + 1)} />
      </section>

      <section>
        <h2 className="mb-3 text-sm font-medium text-muted-foreground">Your library</h2>
        <DocumentList refreshKey={refreshKey} />
      </section>
    </div>
  );
}
