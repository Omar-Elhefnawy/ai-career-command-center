import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { applications, opportunities, opportunitySnapshots, userOpportunities } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import type { Explanation, ScoreComponent } from "@/lib/opportunities/scoring";
import { Badge, Button, Card, DueBadge, PageHeader, Progress, ScorePill, fmtDate, nice, sourceVerifTone, statusTone, verdictTone } from "@/components/ui";
import { markVerified, setOpportunityStatus, startApplication, toggleDismiss, toggleSave } from "../../actions/opps";
import { generateCv } from "../../actions/cv";

export const dynamic = "force-dynamic";

const ruleTone = { PASS: "green", FAIL: "red", WARN: "amber", UNKNOWN: "gray" } as const;

export default async function OpportunityPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  const { id } = await params;
  const o = await db.query.opportunities.findFirst({ where: eq(opportunities.id, id), with: { source: true } });
  if (!o) notFound();
  const [state, history, app] = await Promise.all([
    db.query.userOpportunities.findFirst({ where: and(eq(userOpportunities.userId, u.id), eq(userOpportunities.opportunityId, id)) }),
    db.select().from(opportunitySnapshots).where(eq(opportunitySnapshots.opportunityId, id)).orderBy(desc(opportunitySnapshots.createdAt)),
    db.query.applications.findFirst({ where: and(eq(applications.userId, u.id), eq(applications.opportunityId, id)) }),
  ]);
  const ex = o.explanation as Explanation | null;
  const br = (o.scoreBreakdown as ScoreComponent[] | null) ?? [];

  return (
    <>
      <PageHeader
        title={o.title}
        subtitle={<>{o.organization}{o.city || o.country ? ` · ${[o.city, o.country].filter(Boolean).join(", ")}` : ""} · {nice(o.category)}</>}
        actions={<>
          <form action={toggleSave.bind(null, o.id, !state?.saved)}><Button variant="secondary">{state?.saved ? "Unsave" : "Save"}</Button></form>
          <form action={toggleDismiss.bind(null, o.id, !state?.dismissed)}><Button variant="ghost">{state?.dismissed ? "Restore" : "Dismiss"}</Button></form>
          {app ? <Link href={`/applications/${app.id}`} className="rounded-lg bg-brand px-3.5 py-2 text-sm text-white">Open application</Link> : <form action={startApplication.bind(null, o.id)}><Button>Start application</Button></form>}
        </>}
      />
      {o.isSample && <div className="mb-4 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-900">This is a <strong>fictional sample</strong> to demonstrate the matching engine. Remove samples in Settings.</div>}

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card title="Should you apply?">
            <div className="grid gap-5 md:grid-cols-2">
              <Section title="Why it's relevant to your career" items={ex?.whyRelevant} empty="No strong link to your targets detected." />
              <Section title="Your chances of meeting the requirements" items={ex?.chances} />
              <Section title="Weaknesses that could stop you" items={ex?.weaknesses} empty="None detected from the posting text." tone="text-rose-700" />
              <Section title="What to do before applying" items={ex?.beforeApplying} />
            </div>
          </Card>

          <Card title="Eligibility check" subtitle="Each rule shows the source text it came from. Nothing is assumed — missing information is marked unknown.">
            <div className="space-y-2.5">
              {(ex?.eligibilityRules ?? []).map((r) => (
                <div key={r.key + r.requirement} className="rounded-lg border border-line p-3">
                  <div className="flex flex-wrap items-center gap-2"><Badge tone={ruleTone[r.status]}>{r.status}</Badge><span className="text-sm font-medium">{r.label}</span><span className="text-sm text-muted">— {r.requirement}</span>{r.confidence === "UNCONFIRMED" && <Badge tone="amber">unconfirmed</Badge>}</div>
                  <p className="mt-1 text-sm">{r.detail}</p>
                  {r.evidence && <p className="mt-1 border-l-2 border-line pl-2 text-xs italic text-muted">“{r.evidence}”</p>}
                </div>
              ))}
            </div>
          </Card>

          <Card title="Description">
            <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{o.description ?? "—"}</div>
          </Card>

          <Card title="Change history" subtitle="Every discovery, change, reopening and expiry is preserved.">
            <ul className="space-y-2 text-sm">
              {history.map((h) => (
                <li key={h.id} className="flex gap-3"><span className="w-24 shrink-0 text-xs text-muted">{fmtDate(h.createdAt)}</span><Badge>{nice(h.changeType)}</Badge><span className="text-xs text-muted">{h.changedFields.join(", ")}{h.after && typeof h.after === "object" && "reason" in (h.after as object) ? ` — ${(h.after as { reason: string }).reason}` : ""}</span></li>
              ))}
            </ul>
          </Card>
        </div>

        <div className="space-y-5">
          <Card title="Match score">
            <div className="mb-4 flex items-center gap-3"><ScorePill score={o.score} /><div className="text-xs text-muted">Weighted sum of the components below. Ineligible items are capped at 25, closed ones at 20.</div></div>
            <div className="space-y-3">
              {br.map((c) => (
                <div key={c.key}>
                  <div className="mb-1 flex justify-between text-xs"><span>{c.label} <span className="text-muted">×{c.weight}%</span></span><span className="font-medium">{c.value}</span></div>
                  <Progress value={c.value} />
                  <div className="mt-0.5 text-[11px] text-muted">{c.reason}</div>
                </div>
              ))}
            </div>
          </Card>
          <Card title="Key facts">
            <dl className="space-y-2 text-sm">
              <Fact k="Status"><Badge tone={statusTone[o.status]}>{nice(o.status)}</Badge></Fact>
              <Fact k="Eligibility"><Badge tone={verdictTone[o.eligibilityVerdict]}>{nice(o.eligibilityVerdict)}</Badge></Fact>
              <Fact k="Deadline">{o.deadline ? <DueBadge date={o.deadline} /> : "Not stated"}{o.deadlineText && <div className="text-xs text-muted">{o.deadlineText}</div>}</Fact>
              <Fact k="Funding">{nice(o.funding)}{o.benefits.length > 0 && <div className="text-xs text-muted">{o.benefits.join(" · ")}</div>}</Fact>
              <Fact k="Duration">{o.duration ?? "—"}</Fact>
              <Fact k="Fields">{o.fields.join(", ") || "—"}</Fact>
              <Fact k="Required skills">{o.requiredSkills.map((s) => <Badge key={s} tone={ex?.matchedSkills.includes(s) ? "green" : ex?.learningSkills.includes(s) ? "blue" : "gray"}>{s}</Badge>)}{!o.requiredSkills.length && "—"}</Fact>
              <Fact k="Verification"><Badge tone={sourceVerifTone[o.verification]}>{nice(o.verification)}</Badge><div className="text-xs text-muted">Last verified: {fmtDate(o.lastVerifiedAt)} · discovered {fmtDate(o.discoveredAt)}</div></Fact>
              <Fact k="Source">{o.source?.name ?? (o.manual ? "Added manually" : "—")}</Fact>
            </dl>
            <div className="mt-4 flex flex-wrap gap-2">
              {o.officialUrl && <a href={o.officialUrl} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-slate-50">Official page ↗</a>}
              {o.verification !== "OFFICIAL" && <form action={markVerified.bind(null, o.id)}><Button variant="secondary" size="sm">I checked the official page</Button></form>}
            </div>
            <form className="mt-3 flex gap-1" action={async (fd: FormData) => { "use server"; await setOpportunityStatus(o.id, String(fd.get("status")) as "OPEN"); }}>
              <select name="status" defaultValue={o.status} className="flex-1 rounded-lg border border-line px-2 text-sm">{["OPEN", "UPCOMING", "CLOSED", "UNCLEAR"].map((s) => <option key={s} value={s}>{nice(s)}</option>)}</select>
              <Button size="sm" variant="secondary">Set status</Button>
            </form>
          </Card>
          <Card title="Tailor your CV">
            <form action={generateCv} className="space-y-2">
              <input type="hidden" name="target" value={`opp:${o.id}`} />
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="useLLM" defaultChecked /> Polish wording with AI (integrity-guarded)</label>
              <Button className="w-full">Generate tailored CV</Button>
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}

function Section({ title, items, empty, tone }: { title: string; items?: string[]; empty?: string; tone?: string }) {
  return (
    <div>
      <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">{title}</h3>
      {items?.length ? <ul className={`space-y-1 text-sm ${tone ?? ""}`}>{items.map((x, i) => <li key={i}>{x}</li>)}</ul> : <p className="text-sm text-muted">{empty ?? "—"}</p>}
    </div>
  );
}
function Fact({ k, children }: { k: string; children: React.ReactNode }) {
  return <div className="grid grid-cols-3 gap-2"><dt className="text-xs text-muted">{k}</dt><dd className="col-span-2 flex flex-wrap gap-1">{children}</dd></div>;
}
