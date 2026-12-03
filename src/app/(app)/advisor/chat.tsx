"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { addTask } from "../actions/work";

interface Msg { id: string; role: string; content: string; meta?: { tasks?: { title: string; priority: string; estHours?: number; details?: string }[]; generator?: string; uncertainty?: string } | null }

const EXAMPLES = [
  "What are my biggest weaknesses right now?",
  "Which three skills should I prioritize this month?",
  "Am I ready to apply for a digital IC design internship?",
  "Which opportunities should I apply to this week?",
  "What projects would make my profile stronger for NVIDIA?",
  "What is missing from my profile for an EPFL master's application?",
  "How has my competitiveness changed over the last three months?",
  "Should I focus on research, projects, or internships right now?",
];

function render(text: string) {
  return text.split("\n").map((line, i) => {
    const html = line.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\[(item|opp):([\w-]+)\]/g, (_m, t, id) => `<a class="text-brand underline" href="${t === "opp" ? `/opportunities/${id}` : `/cv/items/${id}`}">[${t}]</a>`);
    return <p key={i} className={line.startsWith("- ") || /^\d+\./.test(line) ? "ml-3" : ""} dangerouslySetInnerHTML={{ __html: html || "&nbsp;" }} />;
  });
}

export function AdvisorChat({ conversationId, initial }: { conversationId?: string; initial: Msg[] }) {
  const [msgs, setMsgs] = useState<Msg[]>(initial);
  const [conv, setConv] = useState(conversationId);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [added, setAdded] = useState<Set<string>>(new Set());
  const [, start] = useTransition();
  const router = useRouter();
  const end = useRef<HTMLDivElement>(null);

  async function send(text: string) {
    if (!text.trim() || busy) return;
    setBusy(true); setErr(null);
    setMsgs((m) => [...m, { id: `tmp-${Date.now()}`, role: "user", content: text }]);
    setInput("");
    const res = await fetch("/api/advisor", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ conversationId: conv, message: text }) });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) { setErr(json.error ?? "Error"); return; }
    setMsgs((m) => [...m, json.message]);
    if (!conv) { setConv(json.conversationId); start(() => router.replace(`/advisor?c=${json.conversationId}`)); }
    setTimeout(() => end.current?.scrollIntoView({ behavior: "smooth" }), 50);
  }

  async function track(t: { title: string; priority: string; estHours?: number; details?: string }) {
    const fd = new FormData();
    fd.set("title", t.title); fd.set("priority", t.priority); fd.set("source", "ADVISOR");
    if (t.details) fd.set("details", t.details);
    if (t.estHours) fd.set("estHours", String(t.estHours));
    await addTask(fd);
    setAdded((s) => new Set(s).add(t.title));
  }

  return (
    <div className="flex h-[calc(100vh-11rem)] flex-col rounded-xl border border-line bg-white">
      <div className="flex-1 space-y-4 overflow-y-auto p-5">
        {msgs.length === 0 && (
          <div>
            <p className="mb-3 text-sm text-muted">Ask anything about your profile, opportunities and plan. Answers use your actual data and cite it.</p>
            <div className="flex flex-wrap gap-2">{EXAMPLES.map((e) => <button key={e} onClick={() => send(e)} className="rounded-full border border-line px-3 py-1 text-xs hover:bg-slate-50">{e}</button>)}</div>
          </div>
        )}
        {msgs.map((m) => (
          <div key={m.id} className={m.role === "user" ? "flex justify-end" : ""}>
            <div className={m.role === "user" ? "max-w-[80%] rounded-2xl rounded-br-sm bg-brand px-4 py-2 text-sm text-white" : "max-w-[92%] space-y-1 text-sm leading-relaxed"}>
              {m.role === "user" ? m.content : render(m.content)}
              {m.meta?.uncertainty && <p className="mt-2 text-xs italic text-muted">{m.meta.uncertainty}</p>}
              {m.meta?.tasks && m.meta.tasks.length > 0 && (
                <div className="mt-3 rounded-lg border border-line bg-slate-50 p-3">
                  <div className="mb-2 text-xs font-semibold text-muted">Suggested tasks</div>
                  {m.meta.tasks.map((t) => (
                    <div key={t.title} className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                      <span><span className="font-medium">[{t.priority.toLowerCase()}]</span> {t.title}{t.estHours ? ` · ~${t.estHours}h` : ""}</span>
                      <button disabled={added.has(t.title)} onClick={() => track(t)} className="shrink-0 rounded border border-line bg-white px-2 py-0.5 disabled:opacity-50">{added.has(t.title) ? "Added" : "Track"}</button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
        {busy && <p className="text-sm text-muted">Thinking with your data…</p>}
        {err && <p className="text-sm text-rose-600">{err}</p>}
        <div ref={end} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="flex gap-2 border-t border-line p-3">
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask your career advisor…" className="flex-1 rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-brand" />
        <button disabled={busy} className="rounded-lg bg-brand px-4 text-sm text-white disabled:opacity-50">Send</button>
      </form>
    </div>
  );
}
