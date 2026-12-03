import { and, asc, eq, gte } from "drizzle-orm";
import { db } from "@/db";
import { academicEvents, courses } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { loadProfileBundle } from "@/lib/profile";
import { academicLoad } from "@/lib/intel/academic";
import { Badge, Button, Card, DueBadge, Empty, Field, Input, PageHeader, Progress, Select, Stat, nice } from "@/components/ui";
import { addCourse, addEvent, deleteCourse, toggleEvent, updateCourse } from "../actions/work";

export const dynamic = "force-dynamic";

export default async function AcademicPage() {
  const u = await requireUser();
  const [b, load, cs, evs] = await Promise.all([
    loadProfileBundle(u.id),
    academicLoad(u.id),
    db.select().from(courses).where(eq(courses.userId, u.id)).orderBy(asc(courses.name)),
    db.query.academicEvents.findMany({ where: and(eq(academicEvents.userId, u.id), gte(academicEvents.dueAt, new Date(Date.now() - 7 * 86_400_000))), with: { course: true }, orderBy: (e, { asc: a }) => [a(e.dueAt)] }),
  ]);
  const active = cs.filter((c) => c.active);
  const credits = active.reduce((s, c) => s + c.creditHours, 0);
  const target = b.settings?.targetGpa ?? 3.5;
  const pct = load.capacityHours ? Math.min(100, Math.round(((load.weeklyCourseHours + load.next14DaysEventHours / 2) / load.capacityHours) * 100)) : 0;
  return (
    <>
      <PageHeader title="Academic Planner" subtitle="GPA protection comes first. Your course load and upcoming exams decide how many hours the system recommends for career work — and pause optional tasks during crunch periods." />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Current GPA" value={b.profile?.gpa?.toFixed(2) ?? "—"} hint={`target ${target}`} />
        <Stat label="Credit hours done" value={b.profile?.creditHours ?? "—"} />
        <Stat label="This term" value={`${credits} cr`} hint={`${active.length} courses`} />
        <Stat label="Exams in 14 days" value={load.examsWithin14Days} />
        <Stat label="Career hours available" value={`${load.availableCareerHours}h`} hint="this week" />
      </div>
      <Card className="mb-6" title="Workload" subtitle={load.advice}>
        <Progress value={pct} tone={pct > 90 ? "red" : pct > 75 ? "amber" : "green"} />
        <div className="mt-1 text-xs text-muted">{pct}% of your weekly capacity ({load.capacityHours}h = study {b.settings?.weeklyStudyHours}h + career {b.settings?.weeklyCareerHours}h, editable in Settings)</div>
      </Card>
      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Courses" className="lg:col-span-2">
          {cs.length ? (
            <table className="w-full text-sm">
              <thead><tr className="text-left text-xs text-muted"><th className="py-1">Course</th><th>Cr</th><th>h/wk</th><th>Target</th><th>Running % / final</th><th /></tr></thead>
              <tbody>{cs.map((c) => (
                <tr key={c.id} className="border-t border-line">
                  <td className="py-2">{c.name}<div className="text-xs text-muted">{c.code} · {c.semester} · difficulty {c.difficulty}/5</div></td>
                  <td>{c.creditHours}</td><td>{c.weeklyHours}</td><td>{c.targetGrade ?? "—"}</td>
                  <td>
                    <form action={updateCourse} className="flex items-center gap-1">
                      <input type="hidden" name="id" value={c.id} />
                      <input name="currentMark" type="number" step="0.1" defaultValue={c.currentMark ?? ""} className="w-16 rounded border border-line px-1 text-xs" placeholder="%" />
                      <input name="finalGrade" defaultValue={c.finalGrade ?? ""} className="w-12 rounded border border-line px-1 text-xs" placeholder="A" />
                      <label className="text-xs"><input type="checkbox" name="active" defaultChecked={c.active} /> active</label>
                      <button className="text-xs text-brand">save</button>
                    </form>
                  </td>
                  <td><form action={deleteCourse.bind(null, c.id)}><button className="text-xs text-muted">✕</button></form></td>
                </tr>
              ))}</tbody>
            </table>
          ) : <Empty>Add this semester's courses.</Empty>}
          <form action={addCourse} className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-7">
            <Input name="code" placeholder="Code" />
            <Input name="name" placeholder="Course name" required className="md:col-span-2" />
            <Input name="semester" placeholder="Spring 2027" required />
            <Input name="creditHours" type="number" placeholder="Cr" defaultValue={3} />
            <Input name="weeklyHours" type="number" placeholder="h/wk" defaultValue={6} />
            <Select name="difficulty" defaultValue="3" options={[["1", "Easy"], ["2", "2"], ["3", "Medium"], ["4", "4"], ["5", "Hard"]]} />
            <Input name="targetGrade" placeholder="Target grade" />
            <Button size="sm" variant="secondary">Add course</Button>
          </form>
        </Card>
        <Card title="Exams, assignments & commitments">
          <div className="space-y-2">
            {evs.map((e) => (
              <form key={e.id} action={toggleEvent.bind(null, e.id, !e.done)} className="flex items-start gap-2 text-sm">
                <button className={`mt-0.5 h-4 w-4 shrink-0 rounded border ${e.done ? "border-emerald-500 bg-emerald-500" : "border-slate-300"}`} aria-label="toggle" />
                <div className="min-w-0 flex-1"><div className={e.done ? "text-muted line-through" : ""}>{e.title}</div><div className="flex flex-wrap gap-1 text-xs text-muted"><Badge>{nice(e.kind)}</Badge>{e.course?.name}{e.weight ? ` · ${e.weight}%` : ""} · {e.hours}h</div></div>
                <DueBadge date={e.dueAt} />
              </form>
            ))}
            {!evs.length && <Empty>Nothing upcoming.</Empty>}
          </div>
          <form action={addEvent} className="mt-4 space-y-2">
            <Select name="kind" options={["EXAM", "MIDTERM", "ASSIGNMENT", "PROJECT", "QUIZ", "STUDY_BLOCK", "EXTRACURRICULAR"]} />
            <Input name="title" placeholder="Title" required />
            <Select name="courseId" options={[["", "— no course —"], ...cs.map((c) => [c.id, c.name] as [string, string])]} />
            <div className="grid grid-cols-3 gap-2"><Input name="dueAt" type="date" required /><Input name="hours" type="number" step="0.5" placeholder="hours" defaultValue={2} /><Input name="weight" type="number" placeholder="% grade" /></div>
            <Field label=""><Button size="sm" variant="secondary" className="w-full">Add</Button></Field>
          </form>
        </Card>
      </div>
    </>
  );
}
