import type { ProfileItem } from "@/db/schema";
import { Button, Card, Field, Input, Select, Textarea } from "@/components/ui";
import { saveItem } from "../../actions/profile";

const d = (x: Date | null | undefined) => (x ? new Date(x).toISOString().slice(0, 10) : "");

export function ItemForm({ item }: { item?: ProfileItem }) {
  return (
    <Card>
      <form action={saveItem} className="grid gap-4 md:grid-cols-2">
        {item && <input type="hidden" name="id" value={item.id} />}
        <Field label="Type"><Select name="type" defaultValue={item?.type ?? "PROJECT"} options={["PROJECT", "EXPERIENCE", "INTERNSHIP", "RESEARCH", "PUBLICATION", "COMPETITION", "AWARD", "LEADERSHIP", "CERTIFICATION", "COURSE", "TRAINING", "EXTRACURRICULAR", "VOLUNTEERING", "EDUCATION"]} /></Field>
        <Field label="Title"><Input name="title" required defaultValue={item?.title} /></Field>
        <Field label="Organization"><Input name="organization" defaultValue={item?.organization ?? ""} /></Field>
        <Field label="Your role"><Input name="role" defaultValue={item?.role ?? ""} placeholder="e.g. Team lead, Firmware developer" /></Field>
        <Field label="Start date"><Input type="date" name="startDate" defaultValue={d(item?.startDate)} /></Field>
        <Field label="End date"><Input type="date" name="endDate" defaultValue={d(item?.endDate)} /></Field>
        <Field label="Location"><Input name="location" defaultValue={item?.location ?? ""} /></Field>
        <label className="flex items-center gap-2 pt-6 text-sm"><input type="checkbox" name="ongoing" defaultChecked={item?.ongoing} /> Ongoing</label>
        <Field label="Description" className="md:col-span-2"><Textarea name="description" defaultValue={item?.description ?? ""} rows={3} /></Field>
        <Field label="CV bullets" hint="one per line — what you did, how, with what tools" className="md:col-span-2"><Textarea name="bullets" defaultValue={item?.bullets.join("\n")} rows={4} /></Field>
        <Field label="Measurable results" hint="one per line — only real, checkable numbers" className="md:col-span-2"><Textarea name="metrics" defaultValue={item?.metrics.join("\n")} rows={2} /></Field>
        <Field label="Skills demonstrated" hint="comma-separated"><Input name="skills" defaultValue={item?.skills.join(", ")} placeholder="Verilog, FPGA, Python" /></Field>
        <Field label="Links" hint="one per line (repo, demo, certificate)"><Textarea name="links" defaultValue={item?.links.join("\n")} rows={2} /></Field>
        <label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" name="verify" defaultChecked={item?.status === "VERIFIED"} /> This record is accurate — mark as <strong>verified</strong> (can appear on CVs)</label>
        <div className="md:col-span-2"><Button>Save record</Button></div>
      </form>
    </Card>
  );
}
