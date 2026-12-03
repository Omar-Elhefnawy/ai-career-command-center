import { requireUser } from "@/lib/auth";
import { loadProfileBundle } from "@/lib/profile";
import { Badge, Button, Card, Field, Input, PageHeader, Select, Textarea, fmtDate, nice, verificationTone } from "@/components/ui";
import { addLanguageTest, addReferee, deleteLanguageTest, deleteReferee, saveProfile, verifyProfile } from "../actions/profile";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const u = await requireUser();
  const b = await loadProfileBundle(u.id);
  const p = b.profile;
  return (
    <>
      <PageHeader title="My Profile" subtitle="Everything here is editable. Eligibility checks and readiness scores read from these fields." actions={<span className="flex items-center gap-2"><Badge tone={verificationTone[p?.verification ?? "PENDING"]}>{nice(p?.verification)}</Badge>{p?.verification !== "VERIFIED" && <form action={verifyProfile}><Button size="sm">Mark verified</Button></form>}</span>} />
      <div className="grid gap-5 lg:grid-cols-3">
        <Card title="Profile" className="lg:col-span-2">
          <form action={saveProfile} className="grid gap-4 md:grid-cols-2">
            <Field label="Full name"><Input name="fullName" defaultValue={p?.fullName ?? ""} /></Field>
            <Field label="Headline" hint="one line on your CV"><Input name="headline" defaultValue={p?.headline ?? ""} placeholder="Computer & Communications Engineering student — Digital IC & Embedded" /></Field>
            <Field label="Email"><Input name="email" type="email" defaultValue={p?.email ?? ""} /></Field>
            <Field label="Phone"><Input name="phone" defaultValue={p?.phone ?? ""} /></Field>
            <Field label="GitHub username" hint="enables GitHub evidence sync"><Input name="githubUsername" defaultValue={p?.githubUsername ?? ""} /></Field>
            <Field label="LinkedIn URL"><Input name="linkedinUrl" defaultValue={p?.linkedinUrl ?? ""} /></Field>
            <Field label="Website / portfolio"><Input name="website" defaultValue={p?.website ?? ""} /></Field>
            <div />
            <Field label="University"><Input name="university" defaultValue={p?.university ?? ""} /></Field>
            <Field label="Faculty"><Input name="faculty" defaultValue={p?.faculty ?? ""} /></Field>
            <Field label="Major"><Input name="major" defaultValue={p?.major ?? ""} /></Field>
            <Field label="Current academic year"><Input name="academicYear" defaultValue={p?.academicYear ?? ""} /></Field>
            <Field label="Expected graduation (year)"><Input name="expectedGraduation" type="number" defaultValue={p?.expectedGraduation ?? ""} /></Field>
            <Field label="Completed credit hours"><Input name="creditHours" type="number" defaultValue={p?.creditHours ?? ""} /></Field>
            <Field label="GPA"><Input name="gpa" type="number" step="0.01" defaultValue={p?.gpa ?? ""} /></Field>
            <Field label="GPA scale"><Input name="gpaScale" type="number" step="0.1" defaultValue={p?.gpaScale ?? 4} /></Field>
            <Field label="Nationality"><Input name="nationality" defaultValue={p?.nationality ?? ""} /></Field>
            <Field label="Current location"><Input name="location" defaultValue={p?.location ?? ""} /></Field>
            <Field label="Technical interests" hint="one per line, in priority order" className="md:col-span-2"><Textarea name="interests" defaultValue={p?.interests.join("\n")} rows={5} /></Field>
            <Field label="Career objectives" hint="one per line" className="md:col-span-2"><Textarea name="objectives" defaultValue={p?.objectives.join("\n")} rows={6} /></Field>
            <Field label="CV summary" hint="optional; write it yourself" className="md:col-span-2"><Textarea name="summary" defaultValue={p?.summary ?? ""} rows={3} /></Field>
            <div className="md:col-span-2"><Button>Save profile</Button></div>
          </form>
        </Card>
        <div className="space-y-5">
          <Card title="Language tests" subtitle="Most European master's programs ask for IELTS/TOEFL.">
            {b.languageTests.map((t) => <div key={t.id} className="mb-2 flex items-center justify-between text-sm"><span>{t.test} <Badge>{nice(t.status)}</Badge> {t.score} <span className="text-xs text-muted">{fmtDate(t.date)}</span></span><form action={deleteLanguageTest.bind(null, t.id)}><button className="text-xs text-muted">✕</button></form></div>)}
            <form action={addLanguageTest} className="mt-3 grid grid-cols-2 gap-2">
              <Input name="test" placeholder="IELTS" required />
              <Select name="status" options={["PLANNED", "BOOKED", "TAKEN"]} />
              <Input name="score" placeholder="Score" />
              <Input name="date" type="date" />
              <Button size="sm" className="col-span-2" variant="secondary">Add</Button>
            </form>
          </Card>
          <Card title="Referees" subtitle="People who can write you strong letters. Needed for research programs and master's.">
            {b.referees.map((r) => <div key={r.id} className="mb-2 flex items-start justify-between text-sm"><div><div className="font-medium">{r.name}</div><div className="text-xs text-muted">{[r.title, r.organization, r.relationship].filter(Boolean).join(" · ")}</div></div><form action={deleteReferee.bind(null, r.id)}><button className="text-xs text-muted">✕</button></form></div>)}
            <form action={addReferee} className="mt-3 space-y-2">
              <Input name="name" placeholder="Name" required />
              <Input name="title" placeholder="Title (e.g. Associate Professor)" />
              <Input name="organization" placeholder="Organization" />
              <Input name="email" type="email" placeholder="Email" />
              <Input name="relationship" placeholder="How they know your work" />
              <Button size="sm" variant="secondary">Add referee</Button>
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}
