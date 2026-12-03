import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { reports, settings } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getLLM } from "@/lib/llm";
import { mailer } from "@/lib/notify";
import { Badge, Button, Card, Field, Input, LinkButton, PageHeader, fmtDate } from "@/components/ui";
import { deleteAllData, removeSampleData, runReport, saveSettings, sendTestEmail } from "../actions/work";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const u = await requireUser();
  const st = await db.query.settings.findFirst({ where: eq(settings.userId, u.id) });
  const rs = await db.select().from(reports).where(eq(reports.userId, u.id)).orderBy(desc(reports.createdAt)).limit(8);
  const llm = getLLM();
  const mail = !!mailer();
  const base = process.env.APP_URL ?? "http://localhost:3000";
  const integrations = [
    { name: "LLM (Anthropic Claude)", ok: !!llm, note: llm ? `${llm.model}` : "Set ANTHROPIC_API_KEY — the app runs in rule-based mode without it." },
    { name: "Email (SMTP)", ok: mail, note: mail ? "Configured" : "Set SMTP_HOST/SMTP_USER/SMTP_PASS to enable email notifications." },
    { name: "GitHub", ok: true, note: "Public REST API; set your username in My Profile (GITHUB_TOKEN optional for higher limits). Repos become suggestions you must confirm." },
    { name: "Calendar (ICS feed)", ok: true, note: "Subscribe from Google Calendar → Other calendars → From URL." },
    { name: "Gmail / Google Calendar API / LinkedIn", ok: false, note: "Not implemented — architecture leaves a slot (see docs/ARCHITECTURE.md). No scraping of private accounts." },
  ];
  return (
    <>
      <PageHeader title="Settings" actions={<><LinkButton href="/settings/sources">Sources</LinkButton><LinkButton href="/settings/jobs">Jobs & logs</LinkButton></>} />
      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Preferences" className="lg:col-span-2">
          <form action={saveSettings} className="grid gap-4 md:grid-cols-2">
            <Field label="Default scan frequency" hint="hours"><Input name="scanFrequencyHours" type="number" min={1} defaultValue={st?.scanFrequencyHours} /></Field>
            <label className="flex items-center gap-2 pt-6 text-sm"><input type="checkbox" name="applyToSources" /> Apply this frequency to all sources</label>
            <Field label="Weekly study hours" hint="academic capacity"><Input name="weeklyStudyHours" type="number" defaultValue={st?.weeklyStudyHours} /></Field>
            <Field label="Weekly career hours" hint="portfolio, applications"><Input name="weeklyCareerHours" type="number" defaultValue={st?.weeklyCareerHours} /></Field>
            <Field label="Target GPA" hint="your bar for competitive programs"><Input name="targetGpa" type="number" step="0.01" defaultValue={st?.targetGpa} /></Field>
            <Field label="Notify when score ≥"><Input name="minScoreToNotify" type="number" defaultValue={st?.minScoreToNotify} /></Field>
            <Field label="Deadline reminders" hint="days before, comma-separated"><Input name="deadlineReminderDays" defaultValue={st?.deadlineReminderDays.join(", ")} /></Field>
            <Field label="Notification email"><Input name="notificationEmail" type="email" defaultValue={st?.notificationEmail ?? ""} placeholder={u.email} /></Field>
            <Field label="Priority organizations" hint="comma-separated; ranked as top-tier" className="md:col-span-2"><Input name="priorityOrganizations" defaultValue={st?.priorityOrganizations.join(", ")} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="emailNotifications" defaultChecked={st?.emailNotifications} /> Email notifications</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="llmEnabled" defaultChecked={st?.llmEnabled} /> Use AI for the advisor (send profile context to the LLM provider)</label>
            <div className="md:col-span-2"><Button>Save settings</Button></div>
          </form>
        </Card>
        <div className="space-y-5">
          <Card title="Integrations">
            {integrations.map((i) => <div key={i.name} className="mb-2.5 text-sm"><div className="flex items-center gap-2 font-medium">{i.name}<Badge tone={i.ok ? "green" : "gray"}>{i.ok ? "active" : "off"}</Badge></div><div className="text-xs text-muted">{i.note}</div></div>)}
            <form action={sendTestEmail}><Button size="sm" variant="secondary">Send test notification</Button></form>
          </Card>
          <Card title="Calendar feed" subtitle="Deadlines, interviews, follow-ups and exams">
            <code className="block break-all rounded bg-slate-50 p-2 text-[11px]">{base}/api/calendar/{st?.calendarToken}.ics</code>
          </Card>
          <Card title="Reports">
            <div className="mb-3 flex gap-2"><form action={runReport.bind(null, "WEEKLY")}><Button size="sm" variant="secondary">Weekly now</Button></form><form action={runReport.bind(null, "MONTHLY")}><Button size="sm" variant="secondary">Monthly now</Button></form></div>
            {rs.map((r) => <Link key={r.id} href={`/reports/${r.id}`} className="block text-sm hover:underline">{r.kind.toLowerCase()} · {fmtDate(r.periodEnd)}</Link>)}
            <p className="mt-2 text-xs text-muted">The worker generates weekly reports on Mondays and monthly reports on the 1st.</p>
          </Card>
          <Card title="Your data">
            <a href="/api/export" className="mb-3 block rounded-lg border border-line px-3 py-2 text-center text-sm hover:bg-slate-50">Export all my data (JSON)</a>
            <form action={removeSampleData} className="mb-4"><Button size="sm" variant="secondary" className="w-full">Remove all [SAMPLE] data</Button></form>
            <form action={deleteAllData} className="space-y-2 rounded-lg border border-rose-200 p-3">
              <div className="text-xs font-medium text-rose-700">Delete account and all personal data (permanent)</div>
              <Input name="confirm" placeholder="Type DELETE" />
              <Input name="password" type="password" placeholder="Password" />
              <Button size="sm" variant="danger" className="w-full">Delete everything</Button>
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}
