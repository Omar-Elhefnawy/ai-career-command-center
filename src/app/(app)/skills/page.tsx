import { eq } from "drizzle-orm";
import { db } from "@/db";
import { skillGaps } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { loadProfileBundle } from "@/lib/profile";
import { prioritizeGaps } from "@/lib/intel/roadmap";
import { academicLoad } from "@/lib/intel/academic";
import { Badge, Button, Card, PageHeader, Progress } from "@/components/ui";
import { addRoadmapTask, toggleCriterion } from "../actions/work";

export const dynamic = "force-dynamic";

export default async function SkillsPage() {
  const u = await requireUser();
  const b = await loadProfileBundle(u.id);
  const [ranked, rows, load] = await Promise.all([prioritizeGaps(b), db.select().from(skillGaps).where(eq(skillGaps.userId, u.id)), academicLoad(u.id)]);
  const state = new Map(rows.map((r) => [r.key, r]));
  const open = ranked.filter((g) => g.limitation > 0);
  const bands = [
    { name: "Focus now", note: "Do these sequentially — one at a time.", items: open.slice(0, 2) },
    { name: "Next", note: "Start when a focus item reaches its first deliverable.", items: open.slice(2, 5) },
    { name: "Later", note: "Valuable, but not where your hours go this semester.", items: open.slice(5) },
  ];
  return (
    <>
      <PageHeader title="Skills & Roadmap" subtitle={`Gaps are ranked by how often they appear in real postings you track, importance to your targets, how much they limit you now, effort, and career leverage. At your ${b.settings?.weeklyCareerHours ?? 8}h/week career budget, week estimates are shown.`} />
      {load.crunch && <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">{load.advice} Roadmap work is paused to protect your GPA.</div>}
      {bands.map((band) => band.items.length > 0 && (
        <div key={band.name} className="mb-8">
          <h2 className="text-sm font-semibold">{band.name}</h2>
          <p className="mb-3 text-xs text-muted">{band.note}</p>
          <div className="space-y-4">
            {band.items.map((g) => {
              const st = state.get(g.entry.key);
              const done = new Set(st?.criteriaDone ?? []);
              return (
                <Card key={g.entry.key} title={<span className="flex items-center gap-2">{g.entry.title}<Badge tone="blue">priority {g.priority}</Badge><Badge>{g.entry.effortHours}h · ~{g.weeksAtCurrentPace} wk</Badge></span>} subtitle={g.reason} actions={<form action={addRoadmapTask.bind(null, g.entry.key)}><Button size="sm" variant="secondary">Add next step as task</Button></form>}>
                  <div className="grid gap-5 md:grid-cols-3">
                    <div>
                      <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Why it matters</h3>
                      <p className="text-sm">{g.entry.why}</p>
                      <h3 className="mb-1 mt-3 text-xs font-semibold uppercase tracking-wide text-muted">Target level</h3>
                      <p className="text-sm">{g.entry.targetLevel}</p>
                      <h3 className="mb-1 mt-3 text-xs font-semibold uppercase tracking-wide text-muted">Priority factors</h3>
                      <div className="text-xs text-muted">frequency {g.frequency} · importance {g.importance} · limitation {g.limitation} · effort {g.timeScore} · leverage {g.benefit}</div>
                    </div>
                    <div>
                      <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Portfolio projects (in order)</h3>
                      <ol className="space-y-2 text-sm">{g.entry.projects.map((p) => <li key={p.title}><span className="font-medium">L{p.level} · {p.title}</span><div className="text-xs text-muted">Deliverable: {p.deliverable}</div></li>)}</ol>
                      <h3 className="mb-1 mt-3 text-xs font-semibold uppercase tracking-wide text-muted">Resources</h3>
                      <ul className="space-y-1 text-sm">{g.entry.resources.map((r) => <li key={r.title}><Badge>{r.kind}</Badge> {r.url ? <a href={r.url} target="_blank" rel="noopener noreferrer" className="hover:underline">{r.title}</a> : r.title}{r.free && <span className="text-xs text-emerald-700"> · free</span>}{r.note && <span className="text-xs text-muted"> · {r.note}</span>}</li>)}</ul>
                    </div>
                    <div>
                      <h3 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Completion criteria</h3>
                      <div className="mb-2"><Progress value={st?.progress ?? 0} tone="green" /><div className="mt-1 text-xs text-muted">{st?.progress ?? 0}% complete</div></div>
                      <ul className="space-y-1.5">{g.entry.criteria.map((c) => (
                        <li key={c}>
                          <form action={toggleCriterion.bind(null, g.entry.key, c, !done.has(c))} className="flex items-start gap-2 text-sm">
                            <button className={`mt-0.5 h-4 w-4 shrink-0 rounded border ${done.has(c) ? "border-emerald-500 bg-emerald-500" : "border-slate-300"}`} aria-label="toggle" />
                            <span className={done.has(c) ? "text-muted line-through" : ""}>{c}</span>
                          </form>
                        </li>
                      ))}</ul>
                      {g.missingSkills.length > 0 && <div className="mt-3 flex flex-wrap gap-1">{g.missingSkills.map((s) => <Badge key={s} tone="amber">{s}</Badge>)}</div>}
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      ))}
      {ranked.filter((g) => g.limitation === 0).length > 0 && <Card title="Already evidenced">{ranked.filter((g) => g.limitation === 0).map((g) => <Badge key={g.entry.key} tone="green">{g.entry.title}</Badge>)}</Card>}
    </>
  );
}
