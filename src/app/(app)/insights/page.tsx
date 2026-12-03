import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { loadProfileBundle } from "@/lib/profile";
import { allReadiness, readinessHistory } from "@/lib/intel/readiness";
import { analyzeStrengths, analyzeWeaknesses } from "@/lib/intel/strengths";
import { Badge, Card, PageHeader, Progress, scoreTone } from "@/components/ui";
import { Sparkline } from "@/components/sparkline";

export const dynamic = "force-dynamic";

export default async function InsightsPage() {
  const u = await requireUser();
  const b = await loadProfileBundle(u.id);
  const [readiness, hist] = await Promise.all([allReadiness(b), readinessHistory(u.id)]);
  const strengths = analyzeStrengths(b);
  const weaknesses = analyzeWeaknesses(b);
  return (
    <>
      <PageHeader title="Strengths, Weaknesses & Readiness" subtitle="Every strength shows its evidence. Every weakness says whether it's confirmed or simply has no evidence recorded yet. Readiness is evidence coverage against a rubric and the real postings you track — it is not a probability of being hired or admitted." />
      <h2 className="mb-3 text-sm font-semibold">Readiness by target</h2>
      <div className="mb-8 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {readiness.map((r) => {
          const pts = hist.filter((h) => h.category === r.track).map((h) => h.score);
          const t = scoreTone(r.score);
          return (
            <Card key={r.track} title={<span className="flex items-center gap-2">{r.label}</span>} subtitle={`Benchmarked against ${r.benchmarkPostings} tracked posting(s)`} actions={<span className={`text-2xl font-semibold ${t === "green" ? "text-emerald-600" : t === "blue" ? "text-brand" : t === "amber" ? "text-amber-600" : "text-rose-600"}`}>{r.score}</span>}>
              <div className="mb-3"><Sparkline points={pts.length ? pts : [r.score]} width={220} /></div>
              <div className="space-y-3">
                {r.subs.map((s) => (
                  <details key={s.key} className="group">
                    <summary className="cursor-pointer list-none">
                      <div className="mb-1 flex justify-between text-xs"><span>{s.label} <span className="text-muted">w{s.weight}</span></span><span className="font-medium">{s.value}</span></div>
                      <Progress value={s.value} tone={s.value >= 70 ? "green" : s.value >= 40 ? "blue" : "amber"} />
                      <div className="mt-0.5 text-[11px] text-muted">{s.reason}</div>
                    </summary>
                    <div className="mt-2 rounded-lg bg-slate-50 p-2 text-xs">
                      {s.evidence.length > 0 && <><div className="font-medium text-emerald-700">Evidence</div><ul className="mb-1 ml-4 list-disc">{s.evidence.map((e, i) => <li key={i}>{e}</li>)}</ul></>}
                      {s.missing.length > 0 && <><div className="font-medium text-amber-700">Missing</div><ul className="ml-4 list-disc">{s.missing.map((e, i) => <li key={i}>{e}</li>)}</ul></>}
                    </div>
                  </details>
                ))}
              </div>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Strengths" subtitle="From verified records only">
          {strengths.length ? strengths.map((s) => (
            <div key={s.area} className="mb-4 border-b border-line pb-3 last:border-0">
              <div className="flex items-center gap-2 font-medium">{s.area}<Badge tone={s.level === "STRONG" ? "green" : "blue"}>{s.level.toLowerCase()}</Badge></div>
              <ul className="ml-4 mt-1 list-disc text-sm">{s.evidence.map((e, i) => <li key={i}>{e.itemId ? <Link href={`/cv/items/${e.itemId}`} className="hover:underline">{e.text}</Link> : e.text}</li>)}</ul>
              <p className="mt-1 text-xs text-muted">{s.helps}</p>
            </div>
          )) : <p className="text-sm text-muted">No verified evidence yet. <Link href="/cv?tab=pending" className="underline">Verify your records</Link> to see strengths.</p>}
        </Card>
        <Card title="Weaknesses" subtitle="Confirmed = you/your data state it. No evidence = nothing recorded (may just be missing from the app).">
          {weaknesses.map((w) => (
            <div key={w.area} className="mb-4 border-b border-line pb-3 last:border-0">
              <div className="flex flex-wrap items-center gap-2 font-medium">{w.area}<Badge tone={w.severity === "HIGH" ? "red" : w.severity === "MEDIUM" ? "amber" : "gray"}>{w.severity.toLowerCase()}</Badge><Badge tone={w.kind === "CONFIRMED" ? "red" : "gray"}>{w.kind === "CONFIRMED" ? "confirmed" : "no evidence"}</Badge></div>
              <p className="mt-1 text-sm">{w.evidence}</p>
              {w.missingInfo !== "—" && <p className="text-xs text-muted">Missing info: {w.missingInfo}</p>}
              <p className="mt-1 text-xs text-brand">→ {w.action}</p>
            </div>
          ))}
        </Card>
      </div>
    </>
  );
}
