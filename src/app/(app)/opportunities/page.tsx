import Link from "next/link";
import { and, desc, asc, eq, ilike, inArray, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/db";
import { opportunities, userOpportunities } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { Badge, Card, DueBadge, Empty, LinkButton, PageHeader, ScorePill, nice, sourceVerifTone, statusTone, verdictTone, Button } from "@/components/ui";
import { rescoreNow, toggleSave } from "../actions/opps";

export const dynamic = "force-dynamic";

const GROUPS: Record<string, string[]> = {
  internships: ["INTERNSHIP"],
  research: ["RESEARCH_INTERNSHIP", "SUMMER_RESEARCH", "VISITING_STUDENT", "FELLOWSHIP", "ASSISTANTSHIP"],
  scholarships: ["SCHOLARSHIP", "MASTERS_SCHOLARSHIP", "MASTERS_PROGRAM"],
  other: ["COMPETITION", "TRAINING_PROGRAM", "OTHER"],
};

export default async function OpportunitiesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const u = await requireUser();
  const sp = await searchParams;
  const view = sp.view ?? "active";
  const conds: SQL[] = [];
  if (view === "active") conds.push(inArray(opportunities.status, ["OPEN", "UPCOMING", "UNCLEAR"]));
  if (view === "history") conds.push(inArray(opportunities.status, ["CLOSED", "EXPIRED"]));
  if (sp.group && GROUPS[sp.group]) conds.push(inArray(opportunities.category, GROUPS[sp.group] as never[]));
  if (sp.verdict) conds.push(eq(opportunities.eligibilityVerdict, sp.verdict as never));
  if (sp.hideIneligible === "1") conds.push(sql`${opportunities.eligibilityVerdict} <> 'INELIGIBLE'`);
  if (sp.samples === "0") conds.push(eq(opportunities.isSample, false));
  if (sp.q) conds.push(or(ilike(opportunities.title, `%${sp.q}%`), ilike(opportunities.organization, `%${sp.q}%`), ilike(opportunities.description, `%${sp.q}%`))!);
  const order = sp.sort === "deadline" ? [sql`${opportunities.deadline} asc nulls last`] : sp.sort === "new" ? [desc(opportunities.discoveredAt)] : [desc(opportunities.score), asc(opportunities.deadline)];
  const rows = await db
    .select({ o: opportunities, saved: userOpportunities.saved, dismissed: userOpportunities.dismissed })
    .from(opportunities)
    .leftJoin(userOpportunities, and(eq(userOpportunities.opportunityId, opportunities.id), eq(userOpportunities.userId, u.id)))
    .where(conds.length ? and(...conds) : undefined)
    .orderBy(...order)
    .limit(200);
  const list = rows.filter((r) => (sp.saved === "1" ? r.saved : true)).filter((r) => (view === "dismissed" ? r.dismissed : !r.dismissed));
  const q = (patch: Record<string, string | undefined>) => "?" + new URLSearchParams(Object.entries({ ...sp, ...patch }).filter(([, v]) => v !== undefined) as [string, string][]).toString();

  return (
    <>
      <PageHeader title="Opportunities" subtitle="Ranked by eligibility, relevance, reputation, funding, career/academic value, deadline timing and your readiness — strongest first, not newest." actions={<><form action={rescoreNow}><Button variant="secondary">Rescore</Button></form><LinkButton href="/settings/sources">Sources</LinkButton><LinkButton href="/opportunities/new" variant="primary">Add opportunity</LinkButton></>} />
      <Card className="mb-4">
        <form className="flex flex-wrap items-end gap-2 text-sm">
          <input name="q" defaultValue={sp.q} placeholder="Search title, organization, text…" className="min-w-60 flex-1 rounded-lg border border-line px-3 py-1.5" />
          <select name="view" defaultValue={view} className="rounded-lg border border-line px-2 py-1.5"><option value="active">Active</option><option value="history">Closed / expired (history)</option><option value="all">All</option><option value="dismissed">Dismissed</option></select>
          <select name="group" defaultValue={sp.group ?? ""} className="rounded-lg border border-line px-2 py-1.5"><option value="">All types</option><option value="internships">Internships</option><option value="research">Research programs</option><option value="scholarships">Scholarships & master's</option><option value="other">Other</option></select>
          <select name="verdict" defaultValue={sp.verdict ?? ""} className="rounded-lg border border-line px-2 py-1.5"><option value="">Any eligibility</option><option value="ELIGIBLE">Eligible</option><option value="LIKELY_ELIGIBLE">Likely eligible</option><option value="UNCONFIRMED">Unconfirmed</option><option value="INELIGIBLE">Ineligible</option></select>
          <select name="sort" defaultValue={sp.sort ?? "score"} className="rounded-lg border border-line px-2 py-1.5"><option value="score">Best match</option><option value="deadline">Deadline</option><option value="new">Newest</option></select>
          <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="saved" value="1" defaultChecked={sp.saved === "1"} /> Saved</label>
          <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="hideIneligible" value="1" defaultChecked={sp.hideIneligible === "1"} /> Hide ineligible</label>
          <label className="flex items-center gap-1 text-xs"><input type="checkbox" name="samples" value="0" defaultChecked={sp.samples === "0"} /> Hide samples</label>
          <Button size="sm">Apply</Button>
        </form>
      </Card>
      {list.length === 0 ? <Empty>No opportunities match. Sources are scanned by the background worker; you can also <Link className="underline" href="/opportunities/new">add one manually</Link>.</Empty> : (
        <div className="space-y-2">
          {list.map(({ o, saved }) => {
            const ex = o.explanation as { whyRelevant?: string[]; weaknesses?: string[] } | null;
            return (
              <div key={o.id} className="flex items-start gap-4 rounded-xl border border-line bg-white p-4 hover:border-slate-300">
                <ScorePill score={o.score} />
                <div className="min-w-0 flex-1">
                  <Link href={`/opportunities/${o.id}`} className="font-medium hover:underline">{o.title}</Link>
                  <div className="mt-0.5 text-sm text-muted">{o.organization}{o.city || o.country ? ` · ${[o.city, o.country].filter(Boolean).join(", ")}` : ""} · {nice(o.category)}</div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Badge tone={statusTone[o.status]}>{nice(o.status)}</Badge>
                    <Badge tone={verdictTone[o.eligibilityVerdict]}>{nice(o.eligibilityVerdict)}</Badge>
                    <Badge tone={sourceVerifTone[o.verification]} title={o.lastVerifiedAt ? `Last verified ${o.lastVerifiedAt.toISOString().slice(0, 10)}` : "Not verified"}>{o.verification === "OFFICIAL" ? "official source" : nice(o.verification)}</Badge>
                    {o.funding !== "UNKNOWN" && <Badge tone={o.funding === "FULLY_FUNDED" || o.funding === "PAID" ? "green" : "gray"}>{nice(o.funding)}</Badge>}
                    {o.isSample && <Badge tone="violet">sample — fictional</Badge>}
                    {o.deadline && <DueBadge date={o.deadline} />}
                  </div>
                  {ex?.whyRelevant?.[0] && <p className="mt-2 text-xs text-slate-600">{ex.whyRelevant[0]}{ex.weaknesses?.[0] ? <span className="text-rose-700"> · {ex.weaknesses[0]}</span> : null}</p>}
                </div>
                <form action={toggleSave.bind(null, o.id, !saved)}><button className={`rounded-md border px-2 py-1 text-xs ${saved ? "border-brand bg-brand-soft text-brand" : "border-line text-muted hover:bg-slate-50"}`}>{saved ? "Saved" : "Save"}</button></form>
              </div>
            );
          })}
        </div>
      )}
      <p className="mt-4 text-xs text-muted">{list.length} shown. <Link className="underline" href={q({ view: "history" })}>View history</Link> — expired and closed opportunities are kept, never deleted.</p>
    </>
  );
}
