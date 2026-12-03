import Link from "next/link";
import { notFound } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { cvVersions } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import type { CvDocument } from "@/lib/cv/model";
import type { CvChange, IntegrityReport, KeywordReport } from "@/lib/cv/tailor";
import { CvView } from "@/components/cv-view";
import { Badge, Button, Card, PageHeader, fmtDate, nice } from "@/components/ui";
import { approveCv, archiveCv } from "../../../actions/cv";

export const dynamic = "force-dynamic";

export default async function VersionPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  const { id } = await params;
  const v = await db.query.cvVersions.findFirst({ where: and(eq(cvVersions.id, id), eq(cvVersions.userId, u.id)) });
  if (!v) notFound();
  const others = await db.select({ id: cvVersions.id, name: cvVersions.name, version: cvVersions.version }).from(cvVersions).where(eq(cvVersions.userId, u.id)).orderBy(desc(cvVersions.createdAt)).limit(20);
  const changes = (v.changes as CvChange[] | null) ?? [];
  const kw = v.keywords as KeywordReport | null;
  const integ = v.integrity as IntegrityReport | null;
  return (
    <>
      <PageHeader
        title={`${v.name} · v${v.version}`}
        subtitle={<span className="flex flex-wrap items-center gap-2"><Badge tone={v.status === "APPROVED" ? "green" : "amber"}>{nice(v.status)}</Badge><Badge tone={v.generator === "LLM" ? "violet" : "gray"}>{v.generator}</Badge>created {fmtDate(v.createdAt)}{v.approvedAt && ` · approved ${fmtDate(v.approvedAt)}`}</span>}
        actions={<>
          <a href={`/api/cv/${v.id}/pdf`} className="rounded-lg border border-line bg-white px-3.5 py-2 text-sm hover:bg-slate-50">Download PDF</a>
          <a href={`/api/cv/${v.id}/docx`} className="rounded-lg border border-line bg-white px-3.5 py-2 text-sm hover:bg-slate-50">Download DOCX</a>
          {v.status !== "APPROVED" && <form action={approveCv.bind(null, v.id)}><Button disabled={integ?.ok === false}>Approve</Button></form>}
          <form action={archiveCv.bind(null, v.id)}><Button variant="ghost">Archive</Button></form>
        </>}
      />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2"><CvView cv={v.content as CvDocument} showSources /></div>
        <div className="space-y-5">
          <Card title="Integrity check" subtitle="Traceability to verified records">
            {integ ? (
              <>
                <div className="mb-2 flex items-center gap-2">{integ.ok ? <Badge tone="green">passed</Badge> : <Badge tone="red">{integ.issues.length} issue(s)</Badge>}<span className="text-xs text-muted">{integ.traceable}/{integ.checkedBullets} bullets traced</span></div>
                {integ.issues.map((x, i) => <p key={i} className="text-xs text-rose-700">• {x}</p>)}
              </>
            ) : "—"}
          </Card>
          {kw && (
            <Card title="Keyword coverage" subtitle="Required by the target">
              <div className="space-y-2 text-sm">
                <div><span className="text-xs text-muted">Covered with evidence: </span>{kw.covered.map((s) => <Badge key={s} tone="green">{s}</Badge>)}{!kw.covered.length && "—"}</div>
                <div><span className="text-xs text-muted">Listed as learning: </span>{kw.learning.map((s) => <Badge key={s} tone="blue">{s}</Badge>)}{!kw.learning.length && "—"}</div>
                <div><span className="text-xs text-muted">Not claimed (no evidence): </span>{kw.notClaimed.map((s) => <Badge key={s} tone="amber">{s}</Badge>)}{!kw.notClaimed.length && "—"}</div>
              </div>
            </Card>
          )}
          <Card title="What changed and why">
            {changes.length ? <ul className="space-y-2.5">{changes.map((c, i) => <li key={i} className="text-sm"><Badge>{nice(c.kind)}</Badge> {c.detail}<div className="text-xs text-muted">{c.reason}</div></li>)}</ul> : <p className="text-sm text-muted">Master CV snapshot — no tailoring applied.</p>}
          </Card>
          <Card title="Compare with…">
            <form action="/cv/compare" className="flex gap-2">
              <input type="hidden" name="b" value={v.id} />
              <select name="a" className="flex-1 rounded-lg border border-line px-2 text-sm">{others.filter((o) => o.id !== v.id).map((o) => <option key={o.id} value={o.id}>{o.name} v{o.version}</option>)}</select>
              <Button size="sm" variant="secondary">Compare</Button>
            </form>
            <Link href="/cv/tailor" className="mt-3 block text-xs text-brand hover:underline">← All versions</Link>
          </Card>
        </div>
      </div>
    </>
  );
}
