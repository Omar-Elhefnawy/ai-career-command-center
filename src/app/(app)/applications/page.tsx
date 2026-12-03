import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { applications } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { Badge, Button, Card, DueBadge, Empty, Field, Input, PageHeader, Select, nice } from "@/components/ui";
import { saveApplication } from "../actions/work";

export const dynamic = "force-dynamic";

const COLS = [
  { k: "Pipeline", s: ["INTERESTED", "PREPARING", "READY_TO_APPLY"] },
  { k: "In process", s: ["APPLIED", "ASSESSMENT", "INTERVIEW"] },
  { k: "Closed", s: ["ACCEPTED", "REJECTED", "WITHDRAWN"] },
];
const tone: Record<string, "gray" | "blue" | "amber" | "green" | "red" | "violet"> = { INTERESTED: "gray", PREPARING: "amber", READY_TO_APPLY: "blue", APPLIED: "violet", ASSESSMENT: "violet", INTERVIEW: "violet", ACCEPTED: "green", REJECTED: "red", WITHDRAWN: "gray" };

export default async function ApplicationsPage() {
  const u = await requireUser();
  const apps = await db.select().from(applications).where(eq(applications.userId, u.id)).orderBy(desc(applications.updatedAt));
  const rejected = apps.filter((a) => a.status === "REJECTED");
  return (
    <>
      <PageHeader title="Applications" subtitle="Track every application and lab outreach from interest to result. Start from an opportunity to pre-fill details, or add one manually." />
      <div className="mb-6 grid gap-4 lg:grid-cols-3">
        {COLS.map((c) => (
          <Card key={c.k} title={`${c.k} (${apps.filter((a) => c.s.includes(a.status)).length})`}>
            <div className="space-y-2">
              {apps.filter((a) => c.s.includes(a.status)).map((a) => {
                const docs = a.requiredDocuments ?? [];
                return (
                  <Link key={a.id} href={`/applications/${a.id}`} className="block rounded-lg border border-line p-3 hover:border-slate-300">
                    <div className="text-sm font-medium">{a.position}</div>
                    <div className="text-xs text-muted">{a.organization}{a.kind === "LAB_OUTREACH" ? " · lab outreach" : ""}</div>
                    <div className="mt-1.5 flex flex-wrap gap-1"><Badge tone={tone[a.status]}>{nice(a.status)}</Badge>{a.deadline && !["APPLIED", "ACCEPTED", "REJECTED", "WITHDRAWN"].includes(a.status) && <DueBadge date={a.deadline} />}{docs.length > 0 && <Badge>{docs.filter((d) => d.done).length}/{docs.length} docs</Badge>}</div>
                  </Link>
                );
              })}
              {!apps.some((a) => c.s.includes(a.status)) && <Empty>None</Empty>}
            </div>
          </Card>
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title="Add application or lab outreach">
          <form action={saveApplication} className="grid gap-3 md:grid-cols-2">
            <Field label="Organization"><Input name="organization" required /></Field>
            <Field label="Position / program"><Input name="position" required /></Field>
            <Field label="Kind"><Select name="kind" options={[["APPLICATION", "Application"], ["LAB_OUTREACH", "Lab / professor outreach"]]} /></Field>
            <Field label="Deadline"><Input name="deadline" type="date" /></Field>
            <Field label="Link" className="md:col-span-2"><Input name="link" type="url" /></Field>
            <Field label="Required documents" hint="comma-separated" className="md:col-span-2"><Input name="documents" placeholder="CV, Cover letter, Transcript" /></Field>
            <div><Button>Add</Button></div>
          </form>
        </Card>
        <Card title="Lessons from unsuccessful applications" subtitle="Confirmed feedback is separated from possible explanations — a rejection alone doesn't prove a specific weakness.">
          {rejected.length ? rejected.map((a) => (
            <div key={a.id} className="mb-3 border-b border-line pb-3 text-sm last:border-0">
              <Link href={`/applications/${a.id}`} className="font-medium hover:underline">{a.position} — {a.organization}</Link>
              {a.feedback ? <p className="mt-1"><Badge tone={a.feedbackConfirmed ? "red" : "gray"}>{a.feedbackConfirmed ? "confirmed feedback" : "possible explanation"}</Badge> {a.feedback}</p> : <p className="mt-1 text-xs text-muted">No feedback recorded. Ask the recruiter if possible.</p>}
              {a.lessons && <p className="mt-1 text-xs text-brand">Lesson: {a.lessons}</p>}
            </div>
          )) : <Empty>No rejections recorded.</Empty>}
        </Card>
      </div>
    </>
  );
}
