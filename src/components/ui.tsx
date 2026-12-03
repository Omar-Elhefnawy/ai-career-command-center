import Link from "next/link";
import clsx from "clsx";
import type { ReactNode, InputHTMLAttributes, TextareaHTMLAttributes, SelectHTMLAttributes, ButtonHTMLAttributes } from "react";

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 max-w-3xl text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Card({ title, actions, children, className, subtitle }: { title?: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={clsx("rounded-xl border border-line bg-panel p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04)]", className)}>
      {(title || actions) && (
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            {title && <h2 className="text-sm font-semibold text-ink">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-muted">{subtitle}</p>}
          </div>
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

const tones = {
  gray: "bg-slate-100 text-slate-700 ring-slate-200",
  blue: "bg-blue-50 text-blue-700 ring-blue-200",
  green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  red: "bg-rose-50 text-rose-700 ring-rose-200",
  violet: "bg-violet-50 text-violet-700 ring-violet-200",
};
export type Tone = keyof typeof tones;
export function Badge({ children, tone = "gray", title }: { children: ReactNode; tone?: Tone; title?: string }) {
  return <span title={title} className={clsx("inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-medium ring-1 ring-inset", tones[tone])}>{children}</span>;
}

export function Button({ variant = "primary", size = "md", className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "ghost" | "danger"; size?: "sm" | "md" }) {
  return (
    <button
      {...p}
      className={clsx(
        "inline-flex items-center justify-center gap-1.5 rounded-lg font-medium transition disabled:opacity-50",
        size === "sm" ? "px-2.5 py-1 text-xs" : "px-3.5 py-2 text-sm",
        variant === "primary" && "bg-brand text-white hover:bg-blue-700",
        variant === "secondary" && "border border-line bg-white text-ink hover:bg-slate-50",
        variant === "ghost" && "text-muted hover:bg-slate-100 hover:text-ink",
        variant === "danger" && "border border-rose-200 bg-white text-rose-700 hover:bg-rose-50",
        className,
      )}
    />
  );
}

export function LinkButton({ href, children, variant = "secondary", size = "md" }: { href: string; children: ReactNode; variant?: "primary" | "secondary" | "ghost"; size?: "sm" | "md" }) {
  return (
    <Link href={href} className={clsx("inline-flex items-center gap-1.5 rounded-lg font-medium transition", size === "sm" ? "px-2.5 py-1 text-xs" : "px-3.5 py-2 text-sm", variant === "primary" ? "bg-brand text-white hover:bg-blue-700" : variant === "ghost" ? "text-muted hover:bg-slate-100" : "border border-line bg-white hover:bg-slate-50")}>
      {children}
    </Link>
  );
}

export function Label({ children, hint }: { children: ReactNode; hint?: string }) {
  return (
    <span className="mb-1 block text-xs font-medium text-slate-700">
      {children} {hint && <span className="font-normal text-muted">— {hint}</span>}
    </span>
  );
}
const field = "w-full rounded-lg border border-line bg-white px-3 py-2 text-sm outline-none focus:border-brand focus:ring-2 focus:ring-brand/15";
export function Input(p: InputHTMLAttributes<HTMLInputElement>) { return <input {...p} className={clsx(field, p.className)} />; }
export function Textarea(p: TextareaHTMLAttributes<HTMLTextAreaElement>) { return <textarea rows={4} {...p} className={clsx(field, p.className)} />; }
export function Select({ options, ...p }: SelectHTMLAttributes<HTMLSelectElement> & { options: (string | [string, string])[] }) {
  return (
    <select {...p} className={clsx(field, p.className)}>
      {options.map((o) => (Array.isArray(o) ? <option key={o[0]} value={o[0]}>{o[1]}</option> : <option key={o} value={o}>{o.replace(/_/g, " ").toLowerCase()}</option>))}
    </select>
  );
}
export function Field({ label, hint, children, className }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return <label className={clsx("block", className)}><Label hint={hint}>{label}</Label>{children}</label>;
}

export function Progress({ value, tone = "blue" }: { value: number; tone?: "blue" | "green" | "amber" | "red" }) {
  const c = { blue: "bg-brand", green: "bg-emerald-500", amber: "bg-amber-500", red: "bg-rose-500" }[tone];
  return <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100"><div className={clsx("h-full rounded-full", c)} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} /></div>;
}

export function Stat({ label, value, hint, href }: { label: string; value: ReactNode; hint?: ReactNode; href?: string }) {
  const inner = (
    <div className="rounded-xl border border-line bg-panel p-4 transition hover:border-slate-300">
      <div className="text-xs font-medium text-muted">{label}</div>
      <div className="mt-1 text-2xl font-semibold tracking-tight">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </div>
  );
  return href ? <Link href={href}>{inner}</Link> : inner;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-line px-4 py-6 text-center text-sm text-muted">{children}</div>;
}

export function scoreTone(n: number): "green" | "blue" | "amber" | "red" {
  return n >= 70 ? "green" : n >= 50 ? "blue" : n >= 30 ? "amber" : "red";
}

export function ScorePill({ score }: { score: number }) {
  const t = scoreTone(score);
  const cls = { green: "bg-emerald-600", blue: "bg-brand", amber: "bg-amber-500", red: "bg-rose-500" }[t];
  return <span className={clsx("inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sm font-semibold text-white", cls)}>{score}</span>;
}

export const verificationTone: Record<string, Tone> = { VERIFIED: "green", PENDING: "amber", AI_SUGGESTED: "violet", REJECTED: "red" };
export const verdictTone: Record<string, Tone> = { ELIGIBLE: "green", LIKELY_ELIGIBLE: "blue", UNCONFIRMED: "amber", INELIGIBLE: "red" };
export const statusTone: Record<string, Tone> = { OPEN: "green", UPCOMING: "blue", CLOSED: "gray", EXPIRED: "gray", UNCLEAR: "amber" };
export const priorityTone: Record<string, Tone> = { CRITICAL: "red", IMPORTANT: "amber", OPTIONAL: "gray" };
export const sourceVerifTone: Record<string, Tone> = { OFFICIAL: "green", SOURCE_LISTED: "blue", UNVERIFIED: "amber" };

export function nice(s: string | null | undefined) {
  return (s ?? "").replace(/_/g, " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
}

export function fmtDate(d: Date | string | null | undefined, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }) {
  if (!d) return "—";
  return new Date(d).toLocaleDateString("en-GB", { ...opts, timeZone: process.env.APP_TIMEZONE ?? "UTC" });
}
export function daysUntil(d: Date | string | null | undefined): number | null {
  if (!d) return null;
  return Math.ceil((new Date(d).getTime() - Date.now()) / 86_400_000);
}
export function DueBadge({ date }: { date: Date | string | null | undefined }) {
  const n = daysUntil(date);
  if (n === null) return null;
  if (n < 0) return <Badge tone="gray">passed {fmtDate(date)}</Badge>;
  return <Badge tone={n <= 7 ? "red" : n <= 21 ? "amber" : "gray"}>{n === 0 ? "due today" : `${n}d left`} · {fmtDate(date, { day: "numeric", month: "short" })}</Badge>;
}

export function Tabs({ tabs, active }: { tabs: { key: string; label: ReactNode; href: string }[]; active: string }) {
  return (
    <div className="mb-5 flex gap-1 border-b border-line">
      {tabs.map((t) => (
        <Link key={t.key} href={t.href} className={clsx("-mb-px border-b-2 px-3 py-2 text-sm", t.key === active ? "border-brand font-medium text-ink" : "border-transparent text-muted hover:text-ink")}>{t.label}</Link>
      ))}
    </div>
  );
}
