import { requireUser } from "@/lib/auth";
import { Button, Card, Field, Input, PageHeader, Select, Textarea } from "@/components/ui";
import { addManualOpportunity } from "../../actions/opps";

export default async function NewOpportunity() {
  await requireUser();
  return (
    <>
      <PageHeader title="Add an opportunity" subtitle="Paste the official description. The same extraction, eligibility check and ranking run on it. Don't fill in anything you haven't read on the official page." />
      <Card>
        <form action={addManualOpportunity} className="grid gap-4 md:grid-cols-2">
          <Field label="Title"><Input name="title" required /></Field>
          <Field label="Organization"><Input name="organization" required /></Field>
          <Field label="Official URL"><Input name="officialUrl" type="url" /></Field>
          <Field label="Location" hint="City, Country"><Input name="location" /></Field>
          <Field label="Category" hint="auto-detected if empty"><Select name="category" options={[["", "Auto-detect"], "INTERNSHIP", "RESEARCH_INTERNSHIP", "SUMMER_RESEARCH", "VISITING_STUDENT", "SCHOLARSHIP", "MASTERS_SCHOLARSHIP", "MASTERS_PROGRAM", "ASSISTANTSHIP", "FELLOWSHIP", "COMPETITION", "TRAINING_PROGRAM", "OTHER"]} /></Field>
          <Field label="Deadline" hint="only if stated officially"><Input name="deadline" type="date" /></Field>
          <Field label="Full description / requirements / eligibility text" className="md:col-span-2"><Textarea name="description" rows={14} /></Field>
          <label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" name="verifiedOfficial" /> I copied this from the organization's official page (marks it as officially verified today)</label>
          <div className="md:col-span-2"><Button>Add & analyze</Button></div>
        </form>
      </Card>
    </>
  );
}
