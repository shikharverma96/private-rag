"use client";

import ReactFlow, {
  Background,
  Controls,
  MarkerType,
  type Edge,
  type Node,
} from "reactflow";
import "reactflow/dist/style.css";

interface Props {
  backend: "groq" | "ollama";
}

/**
 * Visual data flow. Edges/nodes change colour based on backend:
 *   - Groq cloud: inference edge highlighted red (data leaves device)
 *   - Local Ollama: inference edge stays neutral (data stays on device)
 */
export function DataFlowDiagram({ backend }: Props) {
  const externalCall = backend === "groq";

  const nodes: Node[] = [
    {
      id: "browser",
      data: { label: "Your browser (TLS)" },
      position: { x: 0, y: 80 },
      style: nodeStyle("hsl(222 47% 11%)"),
    },
    {
      id: "next",
      data: { label: "Next.js server" },
      position: { x: 240, y: 0 },
      style: nodeStyle("hsl(222 47% 11%)"),
    },
    {
      id: "storage",
      data: { label: "Supabase Storage (private, AES-256 at rest)" },
      position: { x: 520, y: 0 },
      style: nodeStyle("hsl(160 60% 20%)"),
    },
    {
      id: "edge",
      data: { label: "Supabase Edge: parse → chunk → embed" },
      position: { x: 240, y: 100 },
      style: nodeStyle("hsl(222 47% 11%)"),
    },
    {
      id: "pgvector",
      data: { label: "Postgres + pgvector (RLS, AES-256 at rest)" },
      position: { x: 520, y: 100 },
      style: nodeStyle("hsl(160 60% 20%)"),
    },
    {
      id: "inference",
      data: {
        label: externalCall
          ? "Groq Cloud (Llama 3.1 70B) — exits your infra"
          : "Local Ollama (localhost:11434) — on-device only",
      },
      position: { x: 240, y: 220 },
      style: nodeStyle(externalCall ? "hsl(0 70% 35%)" : "hsl(160 60% 25%)"),
    },
    {
      id: "audit",
      data: { label: "Query audit log (RLS)" },
      position: { x: 520, y: 220 },
      style: nodeStyle("hsl(222 47% 11%)"),
    },
  ];

  const edges: Edge[] = [
    edge("browser", "next", "upload / chat"),
    edge("next", "storage", "store file"),
    edge("next", "edge", "trigger"),
    edge("edge", "storage", "download"),
    edge("edge", "pgvector", "insert chunks + embeddings"),
    edge("next", "pgvector", "retrieve top-k"),
    edge("next", "inference", externalCall ? "prompt + chunks (LEAVES DEVICE)" : "prompt + chunks (local)", externalCall),
    edge("next", "audit", "log query"),
    edge("inference", "browser", "stream tokens"),
  ];

  return (
    <div className="h-[440px] rounded-lg border bg-card">
      <ReactFlow nodes={nodes} edges={edges} fitView proOptions={{ hideAttribution: true }}>
        <Background gap={16} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  );
}

function nodeStyle(bg: string) {
  return {
    background: bg,
    color: "white",
    border: "1px solid rgba(255,255,255,0.1)",
    borderRadius: 8,
    padding: 8,
    fontSize: 12,
    width: 220,
  } as const;
}

function edge(source: string, target: string, label: string, danger = false): Edge {
  return {
    id: `${source}-${target}`,
    source,
    target,
    label,
    labelStyle: { fontSize: 10 },
    style: { stroke: danger ? "hsl(0 70% 50%)" : "hsl(215 16% 47%)", strokeWidth: danger ? 2 : 1 },
    markerEnd: { type: MarkerType.ArrowClosed, color: danger ? "hsl(0 70% 50%)" : "hsl(215 16% 47%)" },
    animated: danger,
  };
}
