import { asc } from "drizzle-orm";
import { db } from "@/db";
import { sources } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { Badge, Button, Card, Field, Input, PageHeader, Select, Textarea, fmtDate, nice } from "@/components/ui";
import { deleteSource, runSourceNow, saveSource, toggleSource } from "../../actions/opps";

export const dynamic = "force-dynamic";

export default async function SourcesPage() {
  await requireUser();
  const list = await db.select().from(sources).orderBy(asc(sources.createdAt));
  return (
    <>
      <PageHeader title="Monitored sources" subtitle="Official APIs and pages the worker checks on schedule. Failing sources back off automatically (doubling the interval, max 7 days). robots.txt is respected for page and feed sources; nothing behind a login is accessed." />
      <div className="mb-6 space-y-3">
        {list.map((s) => (
          <Card key={s.id} title={<span className="flex flex-wrap items-center gap-2">{s.name}<Badge>{nice(s.type)}</Badge>{s.official && <Badge tone="green">official</Badge>}<Badge tone={s.enabled ? "blue" : "gray"}>{s.enabled ? "enabled" : "disabled"}</Badge>{s.lastStatus && <Badge tone={s.lastStatus === "OK" ? "green" : "red"}>{s.lastStatus}</Badge>}</span>}
            subtitle={<>every {s.frequencyHours}h · last run {fmtDate(s.lastRunAt, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · last success {fmtDate(s.lastSuccessAt)}{s.failureCount > 0 && ` · ${s.failureCount} consecutive failure(s)`}</>}
            actions={<div className="flex gap-1"><form action={runSourceNow.bind(null, s.id)}><Button size="sm">Run now</Button></form><form action={toggleSource.bind(null, s.id, !s.enabled)}><Button size="sm" variant="secondary">{s.enabled ? "Disable" : "Enable"}</Button></form><form action={deleteSource.bind(null, s.id)}><Button size="sm" variant="ghost">Delete</Button></form></div>}>
            <div className="text-xs text-muted"><a href={s.url} target="_blank" rel="noopener noreferrer" className="hover:underline">{s.url}</a>{s.notes && ` — ${s.notes}`}</div>
            {s.lastError && <div className="mt-1 text-xs text-rose-700">Last error: {s.lastError}</div>}
            <details className="mt-2"><summary className="cursor-pointer text-xs text-brand">Edit</summary>
              <form action={saveSource} className="mt-3 grid gap-3 md:grid-cols-3">
                <input type="hidden" name="id" value={s.id} />
                <SourceFields s={s} />
                <div><Button size="sm">Save</Button></div>
              </form>
            </details>
          </Card>
        ))}
      </div>
      <Card title="Add source" subtitle="Greenhouse: slug from boards.greenhouse.io/<slug>. Lever: jobs.lever.co/<slug>. SmartRecruiters: company id from jobs.smartrecruiters.com/<id>. Page watch: any official program page. Claude web search: one query per line.">
        <form action={saveSource} className="grid gap-3 md:grid-cols-3">
          <SourceFields />
          <div><Button>Add source</Button></div>
        </form>
      </Card>
    </>
  );
}

function SourceFields({ s }: { s?: typeof sources.$inferSelect }) {
  const cfg = (s?.config ?? {}) as { slug?: string; query?: string; queries?: string[] };
  return (
    <>
      <Field label="Name"><Input name="name" defaultValue={s?.name} required /></Field>
      <Field label="Type"><Select name="type" defaultValue={s?.type ?? "GREENHOUSE"} options={["GREENHOUSE", "LEVER", "SMARTRECRUITERS", "RSS", "PAGE_WATCH", "CLAUDE_WEB_SEARCH"]} /></Field>
      <Field label="Organization"><Input name="organization" defaultValue={s?.organization ?? ""} /></Field>
      <Field label="URL" className="md:col-span-2"><Input name="url" type="url" defaultValue={s?.url} required /></Field>
      <Field label="Every (hours)"><Input name="frequencyHours" type="number" min={1} defaultValue={s?.frequencyHours ?? 24} /></Field>
      <Field label="Board slug / company id"><Input name="slug" defaultValue={cfg.slug ?? ""} /></Field>
      <Field label="Search query" hint="SmartRecruiters"><Input name="query" defaultValue={cfg.query ?? ""} /></Field>
      <div className="flex items-end gap-4 pb-2 text-sm"><label className="flex items-center gap-1"><input type="checkbox" name="official" defaultChecked={s?.official ?? true} /> Official</label><label className="flex items-center gap-1"><input type="checkbox" name="enabled" defaultChecked={s?.enabled ?? true} /> Enabled</label></div>
      <Field label="Web-search queries" hint="one per line" className="md:col-span-3"><Textarea name="queries" rows={2} defaultValue={cfg.queries?.join("\n")} /></Field>
    </>
  );
}
