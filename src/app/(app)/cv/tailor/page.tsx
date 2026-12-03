import Link from "next/link";
import { and, desc, eq, inArray, ne } from "drizzle-orm";
import { db } from "@/db";
import { cvVersions, opportunities } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { TRACKS } from "@/lib/taxonomy";
import { Badge, Button, Card, Empty, PageHeader, fmtDate, nice } from "@/components/ui";
import { generateCv } from "../../actions/cv";
import { getLLM } from "@/lib/llm";

export const dynamic = "force-dynamic";

export default async function TailorPage() {
  const u = await requireUser();
  const [versions, opps] = await Promise.all([
    db.select().from(cvVersions).where(and(eq(cvVersions.userId, u.id), ne(cvVersions.status, "ARCHIVED"))).orderBy(desc(cvVersions.createdAt)),
    db.select({ id: opportunities.id, title: opportunities.title, organization: opportunities.organization, isSample: opportunities.isSample }).from(opportunities).where(inArray(opportunities.status, ["OPEN", "UPCOMING", "UNCLEAR"])).orderBy(desc(opportunities.score)).limit(50),
  ]);
  const llm = !!getLLM();
  return (
    <>
      <PageHeader title="CV Tailoring" subtitle="Generate direction-specific or opportunity-specific CVs from your verified Master CV. Every change is explained; every bullet traces to a verified record; integrity is checked before approval." />
      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Generate a CV">
          <form action={generateCv} className="space-y-3">
            <label className="block text-sm"><span className="mb-1 block text-xs font-medium">Target</span>
              <select name="target" className="w-full rounded-lg border border-line px-3 py-2 text-sm">
                <optgroup label="Career directions">{Object.entries(TRACKS).filter(([k]) => k !== "MASTERS").map(([k, v]) => <option key={k} value={`track:${k}`}>{k === "RESEARCH" ? "Research & Graduate School" : v.label}</option>)}</optgroup>
                <optgroup label="Specific opportunity">{opps.map((o) => <option key={o.id} value={`opp:${o.id}`}>{o.isSample ? "[sample] " : ""}{o.organization} — {o.title.slice(0, 60)}</option>)}</optgroup>
              </select>
            </label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="useLLM" defaultChecked={llm} disabled={!llm} /> Polish wording with AI {!llm && <span className="text-xs text-muted">(set ANTHROPIC_API_KEY)</span>}</label>
            <Button className="w-full">Generate draft</Button>
            <p className="text-xs text-muted">Drafts are never submitted automatically. Approve a version before attaching it to a submitted application.</p>
          </form>
        </Card>
        <Card title="Versions" className="lg:col-span-2" actions={versions.length >= 2 ? <Link href={`/cv/compare?a=${versions[1].id}&b=${versions[0].id}`} className="text-xs text-brand hover:underline">Compare latest two</Link> : null}>
          {versions.length ? (
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-muted"><th className="py-1">Name</th><th>Version</th><th>Generator</th><th>Integrity</th><th>Status</th><th>Created</th></tr></thead>
              <tbody>
                {versions.map((v) => {
                  const ok = (v.integrity as { ok?: boolean } | null)?.ok;
                  return (
                    <tr key={v.id} className="border-t border-line">
                      <td className="py-2"><Link href={`/cv/versions/${v.id}`} className="font-medium hover:underline">{v.name}</Link><div className="text-xs text-muted">{nice(v.track)}</div></td>
                      <td>v{v.version}</td>
                      <td><Badge tone={v.generator === "LLM" ? "violet" : "gray"}>{v.generator}</Badge></td>
                      <td>{ok === false ? <Badge tone="red">issues</Badge> : <Badge tone="green">ok</Badge>}</td>
                      <td><Badge tone={v.status === "APPROVED" ? "green" : "amber"}>{nice(v.status)}</Badge></td>
                      <td className="text-xs text-muted">{fmtDate(v.createdAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : <Empty>No versions yet.</Empty>}
        </Card>
      </div>
    </>
  );
}
