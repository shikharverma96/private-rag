"use client";

import { useCallback, useState } from "react";
import { useDropzone } from "react-dropzone";
import { Upload } from "lucide-react";
import { toast } from "sonner";
import { cn, formatBytes } from "@/lib/utils";

const MAX_BYTES = 25 * 1024 * 1024;
const ACCEPT = {
  "application/pdf": [".pdf"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
  "text/plain": [".txt"],
  "text/markdown": [".md"],
};

export function UploadZone({ onUploaded }: { onUploaded?: () => void }) {
  const [uploading, setUploading] = useState(false);

  const onDrop = useCallback(
    async (accepted: File[]) => {
      if (accepted.length === 0) return;
      setUploading(true);
      try {
        for (const file of accepted) {
          if (file.size > MAX_BYTES) {
            toast.error(`${file.name} exceeds 25 MB`);
            continue;
          }
          const fd = new FormData();
          fd.append("file", file);
          const res = await fetch("/api/upload", { method: "POST", body: fd });
          if (!res.ok) {
            const j = await res.json().catch(() => ({}));
            toast.error(`Upload failed: ${j.error ?? res.status}`);
            continue;
          }
          toast.success(`${file.name} uploaded — processing...`);
        }
        onUploaded?.();
      } finally {
        setUploading(false);
      }
    },
    [onUploaded],
  );

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: ACCEPT,
    maxSize: MAX_BYTES,
    multiple: true,
    disabled: uploading,
  });

  return (
    <div
      {...getRootProps()}
      className={cn(
        "flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed p-12 text-center transition-colors",
        isDragActive ? "border-primary bg-accent" : "border-muted-foreground/25 hover:border-muted-foreground/50",
        uploading && "pointer-events-none opacity-50",
      )}
    >
      <input {...getInputProps()} />
      <Upload className="mb-3 h-8 w-8 text-muted-foreground" />
      <p className="text-sm font-medium">
        {isDragActive ? "Drop here to upload" : uploading ? "Uploading..." : "Drag-drop or click to upload"}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        PDF, DOCX, TXT, MD · up to {formatBytes(MAX_BYTES)} per file
      </p>
    </div>
  );
}
