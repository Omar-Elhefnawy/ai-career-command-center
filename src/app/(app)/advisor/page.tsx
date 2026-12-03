import Link from "next/link";
import { and, asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { chatMessages, conversations } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { getLLM } from "@/lib/llm";
import { Badge, PageHeader } from "@/components/ui";
import { AdvisorChat } from "./chat";

export const dynamic = "force-dynamic";

export default async function AdvisorPage({ searchParams }: { searchParams: Promise<{ c?: string }> }) {
  const u = await requireUser();
  const { c } = await searchParams;
  const convs = await db.select().from(conversations).where(eq(conversations.userId, u.id)).orderBy(desc(conversations.updatedAt)).limit(30);
  const current = c ? convs.find((x) => x.id === c) : undefined;
  const msgs = current ? await db.select().from(chatMessages).where(and(eq(chatMessages.conversationId, current.id))).orderBy(asc(chatMessages.createdAt)) : [];
  const llm = getLLM();
  return (
    <>
      <PageHeader title="AI Career Advisor" subtitle={<>Answers from your verified profile, readiness, gaps, tracked opportunities and academic load. {llm ? <Badge tone="violet">{llm.name} · {llm.model}</Badge> : <Badge>rule-based mode — set ANTHROPIC_API_KEY for full AI answers</Badge>}</>} />
      <div className="grid gap-5 lg:grid-cols-4">
        <div className="space-y-1">
          <Link href="/advisor" className="block rounded-lg bg-brand px-3 py-2 text-center text-sm text-white">New conversation</Link>
          {convs.map((x) => <Link key={x.id} href={`/advisor?c=${x.id}`} className={`block truncate rounded-lg px-3 py-1.5 text-sm ${x.id === c ? "bg-brand-soft text-brand" : "hover:bg-slate-50"}`}>{x.title}</Link>)}
        </div>
        <div className="lg:col-span-3">
          <AdvisorChat key={current?.id ?? "new"} conversationId={current?.id} initial={msgs.map((m) => ({ id: m.id, role: m.role, content: m.content, meta: m.meta as never }))} />
        </div>
      </div>
    </>
  );
}
