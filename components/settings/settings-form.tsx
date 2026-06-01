"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import type { Settings } from "@/lib/zod-schemas";

const DEFAULTS: Settings = {
  inference_backend: "groq",
  embedding_model: "Xenova/bge-small-en-v1.5",
  chunk_size: 500,
  chunk_overlap: 50,
  top_k: 6,
  confidence_threshold: 0.65,
};

export function SettingsForm() {
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((j) => {
        if (j.settings) setSettings({ ...DEFAULTS, ...j.settings });
        setLoading(false);
      });
  }, []);

  async function save() {
    setSaving(true);
    const res = await fetch("/api/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings),
    });
    setSaving(false);
    if (res.ok) toast.success("Settings saved");
    else toast.error("Save failed");
  }

  if (loading) return <p className="text-sm text-muted-foreground">Loading...</p>;

  return (
    <div className="space-y-6">
      <Section title="Inference backend" description="Cloud (Groq) for speed, Local (Ollama) for full on-device.">
        <Select
          value={settings.inference_backend}
          onValueChange={(v) => setSettings({ ...settings, inference_backend: v as "groq" | "ollama" })}
        >
          <SelectTrigger className="w-full max-w-sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="groq">Groq Cloud (Llama 3.1 70B)</SelectItem>
            <SelectItem value="ollama">Local Ollama (on-device)</SelectItem>
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          Note: server-side <code>INFERENCE_BACKEND</code> env var still controls the default; this
          per-user setting overrides it at request time.
        </p>
      </Section>

      <Section title="Embedding model" description="384-dim BGE-small-en-v1.5 is the default. Changing this requires re-embedding existing documents.">
        <Select
          value={settings.embedding_model}
          onValueChange={(v) => setSettings({ ...settings, embedding_model: v })}
        >
          <SelectTrigger className="w-full max-w-sm">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="Xenova/bge-small-en-v1.5">BGE-small-en-v1.5 (384)</SelectItem>
            <SelectItem value="Xenova/all-MiniLM-L6-v2">all-MiniLM-L6-v2 (384)</SelectItem>
          </SelectContent>
        </Select>
      </Section>

      <Section title="Chunk size" description="Tokens per chunk during ingestion.">
        <SliderRow
          value={settings.chunk_size}
          min={100}
          max={2000}
          step={50}
          unit=" tokens"
          onChange={(v) => setSettings({ ...settings, chunk_size: v })}
        />
      </Section>

      <Section title="Chunk overlap" description="Token overlap between adjacent chunks.">
        <SliderRow
          value={settings.chunk_overlap}
          min={0}
          max={500}
          step={10}
          unit=" tokens"
          onChange={(v) => setSettings({ ...settings, chunk_overlap: v })}
        />
      </Section>

      <Section title="Top-K retrieval" description="Number of chunks fetched per query.">
        <SliderRow
          value={settings.top_k}
          min={1}
          max={20}
          step={1}
          onChange={(v) => setSettings({ ...settings, top_k: v })}
        />
      </Section>

      <Section title="Confidence threshold" description="Below this, the assistant says it doesn't know rather than guess.">
        <SliderRow
          value={settings.confidence_threshold}
          min={0}
          max={1}
          step={0.05}
          unit=""
          format={(v) => v.toFixed(2)}
          onChange={(v) => setSettings({ ...settings, confidence_threshold: v })}
        />
      </Section>

      <div className="flex items-center gap-3">
        <Button onClick={save} disabled={saving}>
          {saving ? "Saving..." : "Save settings"}
        </Button>
        <Badge variant="outline">All settings are per-user, RLS-scoped.</Badge>
      </div>
    </div>
  );
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2 rounded-lg border bg-card p-4">
      <Label>{title}</Label>
      <p className="text-xs text-muted-foreground">{description}</p>
      <div className="pt-2">{children}</div>
    </div>
  );
}

function SliderRow({
  value,
  min,
  max,
  step,
  unit = "",
  format,
  onChange,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  format?: (v: number) => string;
  onChange: (v: number) => void;
}) {
  return (
    <div className="flex items-center gap-4">
      <Slider
        value={[value]}
        min={min}
        max={max}
        step={step}
        onValueChange={(v) => v[0] !== undefined && onChange(v[0])}
        className="flex-1"
      />
      <Input
        type="number"
        className="w-28"
        value={value}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (!Number.isNaN(n)) onChange(n);
        }}
        min={min}
        max={max}
        step={step}
      />
      <span className="w-16 text-right text-xs text-muted-foreground">
        {format ? format(value) : `${value}${unit}`}
      </span>
    </div>
  );
}
