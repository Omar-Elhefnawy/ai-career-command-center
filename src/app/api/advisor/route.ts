import { NextResponse } from "next/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { chatMessages, conversations } from "@/db/schema";
import { currentUserId } from "@/lib/auth";
import { advise } from "@/lib/advisor";
import { log } from "@/lib/logger";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const uid = await currentUserId();
  if (!uid) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const parsed = z.object({ conversationId: z.string().optional(), message: z.string().trim().min(1).max(4000) }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid message" }, { status: 400 });
  let convId = parsed.data.conversationId;
  if (convId) {
    const c = await db.query.conversations.findFirst({ where: and(eq(conversations.id, convId), eq(conversations.userId, uid)) });
    if (!c) return NextResponse.json({ error: "not found" }, { status: 404 });
  } else {
    [{ id: convId }] = await db.insert(conversations).values({ userId: uid, title: parsed.data.message.slice(0, 80) }).returning({ id: conversations.id });
  }
  const history = await db.select().from(chatMessages).where(eq(chatMessages.conversationId, convId!)).orderBy(asc(chatMessages.createdAt));
  await db.insert(chatMessages).values({ conversationId: convId!, role: "user", content: parsed.data.message });
  try {
    const reply = await advise(uid, parsed.data.message, history.map((m) => ({ role: m.role as "user" | "assistant", content: m.content })));
    const [msg] = await db.insert(chatMessages).values({ conversationId: convId!, role: "assistant", content: reply.content, meta: { evidence: reply.evidence, tasks: reply.tasks, generator: reply.generator, uncertainty: reply.uncertainty } }).returning();
    await db.update(conversations).set({ updatedAt: new Date() }).where(eq(conversations.id, convId!));
    return NextResponse.json({ conversationId: convId, message: msg });
  } catch (e) {
    await log("error", "advisor", "Advisor failed", e);
    return NextResponse.json({ error: "The advisor could not answer right now (LLM error). Try again, or disable AI in Settings to use rule-based answers." }, { status: 502 });
  }
}
