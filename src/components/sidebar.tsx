"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { LayoutDashboard, Radar, FileText, Wand2, User, GraduationCap, Gauge, FolderKanban, Send, CalendarDays, Bot, Settings, Bell, LogOut } from "lucide-react";

const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/opportunities", label: "Opportunities", icon: Radar },
  { href: "/cv", label: "Master CV", icon: FileText },
  { href: "/cv/tailor", label: "CV Tailoring", icon: Wand2 },
  { href: "/profile", label: "My Profile", icon: User },
  { href: "/skills", label: "Skills & Roadmap", icon: GraduationCap },
  { href: "/insights", label: "Strengths & Weaknesses", icon: Gauge },
  { href: "/activities", label: "Projects & Activities", icon: FolderKanban },
  { href: "/applications", label: "Applications", icon: Send },
  { href: "/academic", label: "Academic Planner", icon: CalendarDays },
  { href: "/advisor", label: "AI Career Advisor", icon: Bot },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function Sidebar({ unread, pending, name }: { unread: number; pending: number; name: string }) {
  const path = usePathname();
  const active = (href: string) => (href === "/" ? path === "/" : href === "/cv" ? path === "/cv" || path.startsWith("/cv/items") : path.startsWith(href));
  return (
    <aside className="sticky top-0 flex h-screen w-60 shrink-0 flex-col border-r border-line bg-white">
      <div className="px-5 pb-4 pt-5">
        <div className="text-[13px] font-semibold tracking-tight">Career Command Center</div>
        <div className="mt-0.5 truncate text-xs text-muted">{name}</div>
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3">
        {NAV.map(({ href, label, icon: Icon }) => (
          <Link key={href} href={href} className={clsx("flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px]", active(href) ? "bg-brand-soft font-medium text-brand" : "text-slate-600 hover:bg-slate-50 hover:text-ink")}>
            <Icon size={15} strokeWidth={1.8} />
            <span className="flex-1">{label}</span>
            {href === "/cv" && pending > 0 && <span className="rounded bg-amber-100 px-1.5 text-[10px] font-semibold text-amber-800">{pending}</span>}
          </Link>
        ))}
      </nav>
      <div className="space-y-0.5 border-t border-line p-3">
        <Link href="/notifications" className={clsx("flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px]", path.startsWith("/notifications") ? "bg-brand-soft text-brand" : "text-slate-600 hover:bg-slate-50")}>
          <Bell size={15} strokeWidth={1.8} /> <span className="flex-1">Notifications</span>
          {unread > 0 && <span className="rounded bg-brand px-1.5 text-[10px] font-semibold text-white">{unread}</span>}
        </Link>
        <form action="/api/auth/logout" method="post">
          <button className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] text-slate-600 hover:bg-slate-50"><LogOut size={15} strokeWidth={1.8} /> Sign out</button>
        </form>
      </div>
    </aside>
  );
}
