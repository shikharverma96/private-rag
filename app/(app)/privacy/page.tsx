import { createClient } from "@/lib/supabase/server";
import { DataFlowDiagram } from "@/components/privacy/data-flow-diagram";
import { AuditLog } from "@/components/privacy/audit-log";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";

export default async function PrivacyPage() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: settings } = await supabase
    .from("user_settings")
    .select("inference_backend")
    .eq("user_id", user!.id)
    .maybeSingle();

  const backend = ((settings?.inference_backend as "groq" | "ollama") ?? "groq");

  return (
    <div className="container mx-auto max-w-5xl px-6 py-8">
      <header className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight">Privacy panel</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Exact data flow for your account. Inference backend is{" "}
          <Badge variant={backend === "groq" ? "destructive" : "secondary"}>{backend}</Badge>.
          Change it in Settings.
        </p>
      </header>

      <section className="mb-8">
        <DataFlowDiagram backend={backend} />
      </section>

      <section className="mb-8 grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card title="Encrypted at rest">
          Supabase Storage (your files) and Postgres (chunks + embeddings + audit log) are
          AES-256 encrypted at rest by Supabase. TLS in transit between every hop.
        </Card>
        <Card title="What leaves your infra">
          {backend === "groq" ? (
            <>
              Your query and the retrieved chunks (≤ top-k × 500 tokens) are sent to Groq Cloud
              for inference. Groq does not train on this traffic per their TOS. Switch to local
              Ollama to eliminate this hop entirely.
            </>
          ) : (
            <>
              Nothing. Ollama runs on <code>localhost:11434</code> — your prompt and chunks
              never leave your machine.
            </>
          )}
        </Card>
        <Card title="What gets logged">
          Every query: text, retrieved chunk IDs, confidence, latency, model + backend. All
          rows are RLS-scoped to your user — no other user can read them. Audit log visible
          below.
        </Card>
        <Card title="Threat model assumptions">
          We assume Supabase is a trusted operator (you control the keys via your project).
          The honest-offline gate prevents the model from inventing answers beyond your
          corpus. Rate limiting (30 chats / 10 uploads per hour) limits abuse.
        </Card>
      </section>

      <Separator className="my-8" />

      <section>
        <h2 className="mb-3 text-sm font-medium text-muted-foreground">Query audit log</h2>
        <AuditLog />
      </section>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border bg-card p-4">
      <h3 className="mb-2 text-sm font-semibold">{title}</h3>
      <p className="text-sm text-muted-foreground">{children}</p>
    </div>
  );
}
