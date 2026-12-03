import { requireUser } from "@/lib/auth";
import { PageHeader } from "@/components/ui";
import { ItemForm } from "../item-form";

export default async function NewItem() {
  await requireUser();
  return (<><PageHeader title="Add Master CV record" subtitle="Record only what is true. Unverified records never appear on CVs." /><ItemForm /></>);
}
