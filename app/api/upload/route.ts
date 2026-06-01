import { NextResponse } from "next/server";
import { createClient, createServiceRoleClient } from "@/lib/supabase/server";
import { uploadLimiter } from "@/lib/rate-limit";
import { UploadInitSchema } from "@/lib/zod-schemas";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_BYTES = 25 * 1024 * 1024;

export async function POST(req: Request) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  // Rate limit: 10 uploads / hour.
  const rl = await uploadLimiter.limit(`u:${user.id}`);
  if (!rl.success) {
    return NextResponse.json(
      { error: "rate_limited", reset: rl.reset },
      { status: 429 },
    );
  }

  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "no_file" }, { status: 400 });
  }

  // Validate
  const parsed = UploadInitSchema.safeParse({
    name: file.name,
    mime_type: file.type,
    size_bytes: file.size,
  });
  if (!parsed.success) {
    return NextResponse.json({ error: "invalid_file", issues: parsed.error.issues }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "file_too_large" }, { status: 413 });
  }

  // Storage path: user_id is first folder segment (matches RLS policy)
  const storagePath = `${user.id}/${crypto.randomUUID()}-${parsed.data.name}`;

  const { error: upErr } = await supabase.storage
    .from("documents")
    .upload(storagePath, file, { contentType: parsed.data.mime_type, upsert: false });

  if (upErr) {
    return NextResponse.json({ error: "upload_failed", detail: upErr.message }, { status: 500 });
  }

  // Insert document row (RLS-enforced).
  const { data: doc, error: insErr } = await supabase
    .from("documents")
    .insert({
      user_id: user.id,
      name: parsed.data.name,
      mime_type: parsed.data.mime_type,
      size_bytes: parsed.data.size_bytes,
      storage_path: storagePath,
    })
    .select("*")
    .single();

  if (insErr || !doc) {
    return NextResponse.json({ error: "db_insert_failed", detail: insErr?.message }, { status: 500 });
  }

  // Fire-and-forget Edge Function invocation. The function runs async; UI polls
  // `documents.processed_at` (or subscribes via Realtime) to know when ready.
  const admin = createServiceRoleClient();
  admin.functions
    .invoke("process-document", { body: { document_id: doc.id, user_id: user.id } })
    .catch((err) => {
      console.error("[process-document] invoke failed", err);
    });

  return NextResponse.json({ document: doc });
}
