import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { appDocuments, applications, cvVersions } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { DOC_LABEL } from "@/lib/documents";
import { Badge, Button, Card, DueBadge, Field, Input, PageHeader, Select, Textarea, fmtDate, nice } from "@/components/ui";
import { generateDoc, saveApplication, saveDocContent, toggleDoc } from "../../actions/work";

export const dynamic = "force-dynamic";
const d = (x: Date | null | undefined) => (x ? new Date(x).toISOString().slice(0, 10) : "");

export default async function ApplicationPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  const { id } = await params;
  const a = await db.query.applications.findFirst({ where: and(eq(applications.id, id), eq(applications.userId, u.id)), with: { opportunity: true, cvVersion: true } });
  if (!a) notFound();
  const [docs, cvs] = await Promise.all([
    db.select().from(appDocuments).where(eq(appDocuments.applicationId, id)).orderBy(desc(appDocuments.createdAt)),
    db.select().from(cvVersions).where(eq(cvVersions.userId, u.id)).orderBy(desc(cvVersions.createdAt)).limit(30),
  ]);
  const reqDocs = a.requiredDocuments ?? [];
  return (
    <>
      <PageHeader title={a.position} subtitle={<span className="flex flex-wrap items-center gap-2">{a.organization}<Badge>{nice(a.status)}</Badge>{a.deadline && <DueBadge date={a.deadline} />}{a.opportunity && <Link href={`/opportunities/${a.opportunity.id}`} className="text-brand hover:underline">View opportunity</Link>}</span>} />
      {a.notes && <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">{a.notes}</div>}
      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Details" className="lg:col-span-2">
          <form action={saveApplication} className="grid gap-3 md:grid-cols-2">
            <input type="hidden" name="id" value={a.id} />
            <Field label="Organization"><Input name="organization" defaultValue={a.organization} required /></Field>
            <Field label="Position"><Input name="position" defaultValue={a.position} required /></Field>
            <Field label="Status"><Select name="status" defaultValue={a.status} options={["INTERESTED", "PREPARING", "READY_TO_APPLY", "APPLIED", "ASSESSMENT", "INTERVIEW", "ACCEPTED", "REJECTED", "WITHDRAWN"]} /></Field>
            <Field label="Kind"><Select name="kind" defaultValue={a.kind} options={[["APPLICATION", "Application"], ["LAB_OUTREACH", "Lab outreach"]]} /></Field>
            <Field label="Deadline"><Input name="deadline" type="date" defaultValue={d(a.deadline)} /></Field>
            <Field label="Application date"><Input name="appliedAt" type="date" defaultValue={d(a.appliedAt)} /></Field>
            <Field label="Follow-up date"><Input name="followUpAt" type="date" defaultValue={d(a.followUpAt)} /></Field>
            <Field label="Link"><Input name="link" type="url" defaultValue={a.link ?? ""} /></Field>
            <Field label="CV version" hint="must be approved to submit" className="md:col-span-2"><Select name="cvVersionId" defaultValue={a.cvVersionId ?? ""} options={[["", "— none —"], ...cvs.map((v) => [v.id, `${v.name} v${v.version} (${v.status.toLowerCase()})`] as [string, string])]} /></Field>
            <Field label="Required documents" hint="comma-separated" className="md:col-span-2"><Input name="documents" defaultValue={reqDocs.map((x) => x.name).join(", ")} /></Field>
            <Field label="Interview dates" hint="one per line, YYYY-MM-DD"><Textarea name="interviewDates" rows={2} defaultValue={a.interviewDates.map((x) => d(x)).join("\n")} /></Field>
            <Field label="Contact"><Input name="contactName" defaultValue={a.contactName ?? ""} placeholder="Name" /><Input className="mt-1" name="contactEmail" type="email" defaultValue={a.contactEmail ?? ""} placeholder="Email" /></Field>
            <Field label="Result"><Input name="result" defaultValue={a.result ?? ""} /></Field>
            <div />
            <Field label="Feedback" className="md:col-span-2"><Textarea name="feedback" rows={2} defaultValue={a.feedback ?? ""} /></Field>
            <label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" name="feedbackConfirmed" defaultChecked={a.feedbackConfirmed} /> This feedback came from the organization (otherwise treated as a possible explanation)</label>
            <Field label="Lessons learned" className="md:col-span-2"><Textarea name="lessons" rows={2} defaultValue={a.lessons ?? ""} /></Field>
            <Field label="Notes" className="md:col-span-2"><Textarea name="notes" rows={2} defaultValue={a.notes ?? ""} /></Field>
            <div><Button>Save</Button></div>
          </form>
        </Card>
        <div className="space-y-5">
          <Card title="Document checklist">
            {reqDocs.length ? reqDocs.map((x) => (
              <form key={x.name} action={toggleDoc.bind(null, a.id, x.name, !x.done)} className="mb-1.5 flex items-center gap-2 text-sm">
                <button className={`h-4 w-4 rounded border ${x.done ? "border-emerald-500 bg-emerald-500" : "border-slate-300"}`} aria-label="toggle" /><span className={x.done ? "text-muted line-through" : ""}>{x.name}</span>
              </form>
            )) : <p className="text-sm text-muted">Add required documents in the details form.</p>}
            {a.cvVersion && <p className="mt-3 text-xs">CV: <Link href={`/cv/versions/${a.cvVersion.id}`} className="text-brand hover:underline">{a.cvVersion.name} v{a.cvVersion.version}</Link> <Badge tone={a.cvVersion.status === "APPROVED" ? "green" : "amber"}>{a.cvVersion.status.toLowerCase()}</Badge></p>}
          </Card>
          <Card title="Generate a draft" subtitle="Built only from verified records. Gaps are left as [TO WRITE] — never invented.">
            <form action={generateDoc} className="space-y-2">
              <input type="hidden" name="applicationId" value={a.id} />
              {a.opportunityId && <input type="hidden" name="opportunityId" value={a.opportunityId} />}
              <Select name="kind" options={Object.entries(DOC_LABEL) as [string, string][]} />
              <Input name="question" placeholder="Application question (for question drafts)" />
              <Input name="professor" placeholder="Professor name (outreach)" />
              <Input name="labName" placeholder="Lab name (outreach)" />
              <Button className="w-full" variant="secondary">Generate</Button>
            </form>
          </Card>
        </div>
      </div>
      {docs.length > 0 && <h2 className="mb-3 mt-8 text-sm font-semibold">Documents</h2>}
      <div className="space-y-4">
        {docs.map((doc) => (
          <Card key={doc.id} title={<span className="flex items-center gap-2">{doc.title}<Badge tone={doc.generator === "LLM" ? "violet" : "gray"}>{doc.generator}</Badge><Badge tone={doc.status === "APPROVED" ? "green" : "amber"}>{doc.status.toLowerCase()}</Badge></span>} subtitle={`${fmtDate(doc.createdAt)} · based on ${doc.sourceItemIds.length} verified record(s)`}>
            <form action={saveDocContent} className="space-y-2">
              <input type="hidden" name="id" value={doc.id} />
              <Textarea name="content" defaultValue={doc.content} rows={14} className="font-mono text-xs" />
              <div className="flex gap-2"><Button size="sm" variant="secondary">Save edits</Button><Button size="sm" name="approve" value="1">Save & approve</Button></div>
            </form>
          </Card>
        ))}
      </div>
    </>
  );
}
