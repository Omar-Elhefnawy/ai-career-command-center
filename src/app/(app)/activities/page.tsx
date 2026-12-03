import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { activities } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import type { ActivityAnalysis } from "@/lib/activity";
import { Badge, Button, Card, Empty, Field, Input, PageHeader, Select, Textarea, fmtDate, nice } from "@/components/ui";
import { logActivity } from "../actions/work";

export const dynamic = "force-dynamic";

export default async function ActivitiesPage() {
  const u = await requireUser();
  const list = await db.select().from(activities).where(eq(activities.userId, u.id)).orderBy(desc(activities.occurredAt)).limit(100);
  return (
    <>
      <PageHeader title="Projects & Activities" subtitle="Log progress as it happens. Each entry is analysed for career relevance, demonstrated skills and missing evidence, and becomes a suggested CV update that waits for your approval." />
      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Log an activity">
          <form action={logActivity} className="space-y-3">
            <Field label="Kind"><Select name="kind" options={[["PROJECT_MILESTONE", "Project milestone"], ["PROJECT", "Completed project"], ["SKILL", "New technical skill"], ["COURSE", "Course completed / in progress"], ["CERTIFICATE", "Certificate earned"], ["COMPETITION", "Competition entered"], ["AWARD", "Award received"], ["RESEARCH", "Research activity"], ["PUBLICATION", "Publication"], ["INTERNSHIP", "Internship"], ["LEADERSHIP", "Leadership responsibility"], ["WORKSHOP", "Workshop / training"], ["OTHER", "Other"]]} /></Field>
            <Field label="Title"><Input name="title" required placeholder="UART TX/RX in Verilog — testbench passing" /></Field>
            <Field label="What you did" hint="your role, tools, how you tested it, real results"><Textarea name="details" rows={6} /></Field>
            <Field label="Date"><Input name="occurredAt" type="date" /></Field>
            <Field label="Links" hint="one per line"><Textarea name="links" rows={2} /></Field>
            <Button className="w-full">Log & analyze</Button>
          </form>
        </Card>
        <div className="space-y-3 lg:col-span-2">
          {list.length ? list.map((a) => {
            const an = a.analysis as ActivityAnalysis | null;
            return (
              <Card key={a.id} title={<span className="flex flex-wrap items-center gap-2">{a.title}<Badge>{nice(a.kind)}</Badge>{an && <Badge tone={an.relevant ? "green" : "gray"}>{an.relevant ? "career-relevant" : "general"}</Badge>}{an && <Badge tone={an.generator === "LLM" ? "violet" : "gray"}>{an.generator}</Badge>}</span>} subtitle={fmtDate(a.occurredAt)}>
                {a.details && <p className="mb-3 whitespace-pre-wrap text-sm text-slate-700">{a.details}</p>}
                {an ? (
                  <div className="grid gap-4 text-sm md:grid-cols-2">
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wide text-muted">Relevance</div><p>{an.relevanceReason}</p>
                      <div className="mt-2 text-xs font-semibold uppercase tracking-wide text-muted">Skills demonstrated</div>
                      <div className="flex flex-wrap gap-1">{an.skills.length ? an.skills.map((s) => <Badge key={s} tone="blue">{s}</Badge>) : <span className="text-muted">none detected</span>}</div>
                      <div className="mt-2 text-xs font-semibold uppercase tracking-wide text-muted">Benefits</div><p>{an.tracks.join(", ") || "—"}</p>
                    </div>
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wide text-muted">CV section</div><p>{nice(an.cvSection)} {an.strengthensCv ? "· strengthens your CV" : ""}</p>
                      <div className="mt-2 text-xs font-semibold uppercase tracking-wide text-muted">Missing evidence</div>
                      <ul className="ml-4 list-disc text-amber-800">{an.missingEvidence.map((m, i) => <li key={i}>{m}</li>)}</ul>
                      <Link href="/cv?tab=pending" className="mt-2 inline-block text-xs text-brand hover:underline">Review suggested CV update →</Link>
                    </div>
                  </div>
                ) : <p className="text-xs text-muted">Analysis queued…</p>}
              </Card>
            );
          }) : <Empty>No activities yet. Log your first one — even a small milestone counts.</Empty>}
        </div>
      </div>
    </>
  );
}
