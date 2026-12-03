import Link from "next/link";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { proposedChanges } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { loadProfileBundle } from "@/lib/profile";
import { buildMasterCv } from "@/lib/cv/model";
import { CvView } from "@/components/cv-view";
import { Badge, Button, Card, Empty, LinkButton, PageHeader, Tabs, nice, verificationTone, Field, Input, Select } from "@/components/ui";
import { decide, deleteItem, deleteSkill, saveSkill, setItemStatus, setSkillStatus, verifyAllFromBrief, verifyProfile } from "../actions/profile";
import { snapshotMaster } from "../actions/cv";

export const dynamic = "force-dynamic";

export default async function MasterCvPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const u = await requireUser();
  const tab = (await searchParams).tab ?? "preview";
  const b = await loadProfileBundle(u.id);
  const changes = await db.select().from(proposedChanges).where(and(eq(proposedChanges.userId, u.id), eq(proposedChanges.status, "PENDING"))).orderBy(desc(proposedChanges.createdAt));
  const pendingItems = b.items.filter((i) => i.status === "PENDING");
  const pendingSkills = b.skills.filter((s) => s.status === "PENDING");
  const tabs = [
    { key: "preview", label: "Master CV", href: "/cv" },
    { key: "records", label: `All records (${b.items.length})`, href: "/cv?tab=records" },
    { key: "pending", label: <>Pending verification {changes.length + pendingItems.length + pendingSkills.length > 0 && <Badge tone="amber">{changes.length + pendingItems.length + pendingSkills.length}</Badge>}</>, href: "/cv?tab=pending" },
    { key: "skills", label: `Skills (${b.skills.length})`, href: "/cv?tab=skills" },
  ];

  return (
    <>
      <PageHeader title="Master CV" subtitle="Your single source of truth. Only VERIFIED records appear on any CV; every generated CV traces back to these records." actions={<><LinkButton href="/cv/items/new" variant="primary">Add record</LinkButton><a href="/api/cv/master/pdf" className="rounded-lg border border-line bg-white px-3.5 py-2 text-sm hover:bg-slate-50">PDF</a><a href="/api/cv/master/docx" className="rounded-lg border border-line bg-white px-3.5 py-2 text-sm hover:bg-slate-50">DOCX</a><form action={snapshotMaster}><Button variant="secondary">Save version</Button></form></>} />
      <Tabs tabs={tabs} active={tab} />

      {tab === "preview" && (b.verifiedItems.length ? <CvView cv={buildMasterCv(b)} /> : <Empty>No verified records yet. Review the <Link className="underline" href="/cv?tab=pending">pending records</Link> imported from your brief — verify the ones that are accurate.</Empty>)}

      {tab === "records" && (
        <div className="space-y-2">
          {b.items.map((i) => (
            <div key={i.id} className="flex items-start gap-3 rounded-xl border border-line bg-white p-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2"><Link href={`/cv/items/${i.id}`} className="font-medium hover:underline">{i.title}</Link><Badge>{nice(i.type)}</Badge><Badge tone={verificationTone[i.status]}>{nice(i.status)}</Badge><Badge tone="gray">{nice(i.origin)}</Badge></div>
                {i.organization && <div className="text-sm text-muted">{i.organization}</div>}
                <div className="mt-1 text-sm text-slate-600">{i.description}</div>
                {i.skills.length > 0 && <div className="mt-1.5 flex flex-wrap gap-1">{i.skills.map((s) => <Badge key={s} tone="blue">{s}</Badge>)}</div>}
                {i.originNote && i.status !== "VERIFIED" && <div className="mt-1.5 text-xs text-amber-700">{i.originNote}</div>}
              </div>
              <div className="flex shrink-0 gap-1">
                {i.status !== "VERIFIED" && <form action={setItemStatus.bind(null, i.id, "VERIFIED")}><Button size="sm">Verify</Button></form>}
                <LinkButton href={`/cv/items/${i.id}`} size="sm">Edit</LinkButton>
                <form action={deleteItem.bind(null, i.id)}><Button size="sm" variant="ghost">Delete</Button></form>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === "pending" && (
        <div className="space-y-5">
          {b.profile?.verification !== "VERIFIED" && (
            <Card title="Profile basics" subtitle="University, major, year, GPA, credit hours, nationality — from your brief." actions={<form action={verifyProfile}><Button size="sm">Verify profile</Button></form>}>
              <p className="text-sm">{b.profile?.university} · {b.profile?.major} · {b.profile?.academicYear} · GPA {b.profile?.gpa}/{b.profile?.gpaScale} · {b.profile?.creditHours} credit hours · {b.profile?.nationality}. <Link href="/profile" className="underline">Edit first</Link> if anything is wrong.</p>
            </Card>
          )}
          <Card title={`Unverified records (${pendingItems.length})`} subtitle="Pre-filled from your brief or imported from earlier conversations. Excluded from CVs and scores until verified. Add dates, your role and real results first." actions={pendingItems.some((i) => i.origin === "SPEC_SEED") ? <form action={verifyAllFromBrief}><Button size="sm" variant="secondary">Verify all from brief</Button></form> : null}>
            {pendingItems.length ? pendingItems.map((i) => (
              <div key={i.id} className="flex items-start gap-3 border-b border-line py-3 last:border-0">
                <div className="min-w-0 flex-1"><div className="text-sm font-medium">{i.title} <Badge tone="gray">{nice(i.origin)}</Badge></div><div className="text-xs text-muted">{i.description}</div><div className="mt-0.5 text-xs text-amber-700">{i.originNote}</div></div>
                <form action={setItemStatus.bind(null, i.id, "VERIFIED")}><Button size="sm">Verify</Button></form>
                <LinkButton href={`/cv/items/${i.id}`} size="sm">Edit</LinkButton>
                <form action={setItemStatus.bind(null, i.id, "REJECTED")}><Button size="sm" variant="ghost">Reject</Button></form>
              </div>
            )) : <Empty>Nothing pending.</Empty>}
          </Card>
          <Card title={`Suggested changes (${changes.length})`} subtitle="Generated from your activities and GitHub. Approving creates a verified record.">
            {changes.length ? changes.map((c) => {
              const p = c.payload as { title?: string; name?: string; type?: string; bullets?: string[]; skills?: string[]; level?: string; links?: string[] };
              return (
                <div key={c.id} className="border-b border-line py-3 last:border-0">
                  <div className="flex flex-wrap items-center gap-2 text-sm font-medium">{c.target === "SKILL" ? `Add skill: ${p.name} (${nice(p.level)})` : `New ${nice(p.type)}: ${p.title}`}<Badge tone="violet">{nice(c.origin)}</Badge></div>
                  <p className="mt-1 text-xs text-muted">{c.rationale}</p>
                  {p.bullets?.length ? <ul className="ml-5 mt-1 list-disc text-sm">{p.bullets.map((x, i) => <li key={i}>{x}</li>)}</ul> : null}
                  {p.skills?.length ? <div className="mt-1 flex flex-wrap gap-1">{p.skills.map((s) => <Badge key={s} tone="blue">{s}</Badge>)}</div> : null}
                  <div className="mt-2 flex gap-2"><form action={decide.bind(null, c.id, true)}><Button size="sm">Approve</Button></form><form action={decide.bind(null, c.id, false)}><Button size="sm" variant="ghost">Reject</Button></form></div>
                </div>
              );
            }) : <Empty>No suggestions waiting.</Empty>}
          </Card>
          {pendingSkills.length > 0 && (
            <Card title={`Unverified skills (${pendingSkills.length})`}>
              <div className="flex flex-wrap gap-2">{pendingSkills.map((s) => (
                <div key={s.id} className="flex items-center gap-1 rounded-lg border border-line px-2 py-1 text-sm">{s.name} <span className="text-xs text-muted">{nice(s.level)}</span>
                  <form action={setSkillStatus.bind(null, s.id, "VERIFIED")}><button className="text-xs text-brand">✓</button></form>
                  <form action={setSkillStatus.bind(null, s.id, "REJECTED")}><button className="text-xs text-muted">✕</button></form>
                </div>
              ))}</div>
            </Card>
          )}
        </div>
      )}

      {tab === "skills" && (
        <div className="grid gap-5 lg:grid-cols-3">
          <Card title="Skills" subtitle="Demonstrated = backed by a verified record. Learning = in progress. Not acquired = a known target." className="lg:col-span-2">
            {(["DEMONSTRATED", "LEARNING", "NOT_ACQUIRED"] as const).map((lvl) => (
              <div key={lvl} className="mb-4">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{nice(lvl)}</h3>
                <div className="flex flex-wrap gap-2">
                  {b.skills.filter((s) => s.level === lvl).map((s) => (
                    <div key={s.id} className="flex items-center gap-1.5 rounded-lg border border-line px-2 py-1 text-sm">
                      {s.name}<Badge tone={verificationTone[s.status]}>{nice(s.status)}</Badge>{s.evidenceItemIds.length > 0 && <span className="text-[11px] text-muted">{s.evidenceItemIds.length} evidence</span>}
                      <form action={deleteSkill.bind(null, s.id)}><button className="text-xs text-muted hover:text-rose-600">✕</button></form>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </Card>
          <Card title="Add / update skill">
            <form action={saveSkill} className="space-y-3">
              <Field label="Skill"><Input name="name" required placeholder="e.g. Verilog" /></Field>
              <Field label="Level"><Select name="level" options={["DEMONSTRATED", "LEARNING", "NOT_ACQUIRED"]} /></Field>
              <Field label="Notes"><Input name="notes" /></Field>
              <p className="text-xs text-muted">Skills you add here are verified by you. To count as evidence on a CV, link them to a verified record.</p>
              <Button>Save skill</Button>
            </form>
          </Card>
        </div>
      )}
    </>
  );
}
