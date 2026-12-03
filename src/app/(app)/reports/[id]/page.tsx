import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { reports } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { Card, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";

/** Minimal, safe markdown → HTML (headings, lists, bold, italics). */
function md(s: string) {
  const esc = s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const out: string[] = [];
  let inList = false;
  for (const line of esc.split("\n")) {
    const l = line.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/(^|\s)_(.+?)_(\s|$)/g, "$1<em>$2</em>$3");
    if (/^- /.test(l)) { if (!inList) { out.push("<ul>"); inList = true; } out.push(`<li>${l.slice(2)}</li>`); continue; }
    if (inList) { out.push("</ul>"); inList = false; }
    if (/^# /.test(l)) out.push(`<h1>${l.slice(2)}</h1>`);
    else if (/^## /.test(l)) out.push(`<h2>${l.slice(3)}</h2>`);
    else if (l.trim()) out.push(`<p>${l}</p>`);
  }
  if (inList) out.push("</ul>");
  return out.join("");
}

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  const { id } = await params;
  const r = await db.query.reports.findFirst({ where: and(eq(reports.id, id), eq(reports.userId, u.id)) });
  if (!r) notFound();
  return (
    <>
      <PageHeader title={`${r.kind === "WEEKLY" ? "Weekly career" : "Monthly competitiveness"} report`} />
      <Card><div className="prose-report text-sm" dangerouslySetInnerHTML={{ __html: md(r.markdown) }} /></Card>
    </>
  );
}
