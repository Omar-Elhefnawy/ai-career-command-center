import nodemailer, { type Transporter } from "nodemailer";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { notifications, settings, users } from "@/db/schema";
import { log } from "./logger";

export interface NotifyInput {
  userId: string;
  type: string;
  title: string;
  body?: string;
  link?: string;
  /** prevents duplicate notifications for the same event */
  dedupeKey?: string;
  email?: boolean;
}

let transport: Transporter | null | undefined;
export function mailer(): Transporter | null {
  if (transport !== undefined) return transport;
  if (process.env.SMTP_TRANSPORT === "json") return (transport = nodemailer.createTransport({ jsonTransport: true }));
  if (!process.env.SMTP_HOST) return (transport = null);
  transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT ?? 587),
    secure: Number(process.env.SMTP_PORT) === 465,
    auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
  });
  return transport;
}

export async function sendEmail(to: string, subject: string, text: string): Promise<boolean> {
  const t = mailer();
  if (!t) return false;
  try {
    await t.sendMail({ from: process.env.SMTP_FROM ?? "Career Command Center <noreply@localhost>", to, subject, text });
    return true;
  } catch (e) {
    await log("error", "email", `Failed to send "${subject}"`, e);
    return false;
  }
}

/** Creates an in-app notification (idempotent via dedupeKey) and optionally emails it. */
export async function notify(n: NotifyInput): Promise<boolean> {
  const inserted = await db
    .insert(notifications)
    .values({ userId: n.userId, type: n.type, title: n.title, body: n.body, link: n.link, dedupeKey: n.dedupeKey })
    .onConflictDoNothing({ target: notifications.dedupeKey })
    .returning({ id: notifications.id });
  if (!inserted.length) return false;
  if (n.email !== false) {
    const st = await db.query.settings.findFirst({ where: eq(settings.userId, n.userId) });
    if (st?.emailNotifications) {
      const to = st.notificationEmail ?? (await db.query.users.findFirst({ where: eq(users.id, n.userId) }))?.email;
      if (to) {
        const url = n.link ? `${process.env.APP_URL ?? ""}${n.link}` : "";
        const ok = await sendEmail(to, `[Career] ${n.title}`, `${n.body ?? ""}\n\n${url}`.trim());
        if (ok) await db.update(notifications).set({ emailedAt: new Date() }).where(eq(notifications.id, inserted[0].id));
      }
    }
  }
  return true;
}
