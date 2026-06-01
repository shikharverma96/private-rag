import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Lock, FileText, MessageSquare, Cpu } from "lucide-react";

export default function Home() {
  return (
    <main className="container mx-auto max-w-5xl px-6 py-16">
      <section className="mb-16">
        <p className="mb-3 text-sm font-medium text-muted-foreground">Private RAG</p>
        <h1 className="mb-4 text-5xl font-bold tracking-tight">
          Document Q&A you actually control.
        </h1>
        <p className="mb-8 max-w-2xl text-lg text-muted-foreground">
          Upload your documents. Ask questions. Get answers with inline citations to the exact
          source chunks. Toggle a single env var to swap cloud inference for fully local
          Ollama — same UX, zero external calls.
        </p>
        <div className="flex gap-3">
          <Button asChild size="lg">
            <Link href="/login">Get started</Link>
          </Button>
          <Button asChild variant="outline" size="lg">
            <Link href="/privacy">See the data flow</Link>
          </Button>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Feature
          icon={<Lock className="h-5 w-5" />}
          title="Honest offline UX"
          body="Below the configurable confidence threshold the assistant explicitly says it doesn't know — and shows what it did find. No hallucination."
        />
        <Feature
          icon={<FileText className="h-5 w-5" />}
          title="Citations to real chunks"
          body="Every claim links to the source paragraph. Click to highlight in the document viewer."
        />
        <Feature
          icon={<Cpu className="h-5 w-5" />}
          title="Swappable inference"
          body="One env var switches Groq cloud for local Ollama. Identical interface, identical UX."
        />
        <Feature
          icon={<MessageSquare className="h-5 w-5" />}
          title="Transparent audit log"
          body="Every query, retrieved chunks, confidence, and latency — visible in the Privacy panel."
        />
      </section>
    </main>
  );
}

function Feature({ icon, title, body }: { icon: React.ReactNode; title: string; body: string }) {
  return (
    <div className="rounded-lg border bg-card p-5">
      <div className="mb-2 flex items-center gap-2 text-foreground">
        {icon}
        <h3 className="font-semibold">{title}</h3>
      </div>
      <p className="text-sm text-muted-foreground">{body}</p>
    </div>
  );
}
