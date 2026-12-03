import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { profileItems } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { Badge, PageHeader, nice, verificationTone } from "@/components/ui";
import { ItemForm } from "../item-form";

export default async function EditItem({ params }: { params: Promise<{ id: string }> }) {
  const u = await requireUser();
  const { id } = await params;
  const item = await db.query.profileItems.findFirst({ where: and(eq(profileItems.id, id), eq(profileItems.userId, u.id)) });
  if (!item) notFound();
  return (
    <>
      <PageHeader title={item.title} subtitle={<span className="flex gap-2"><Badge tone={verificationTone[item.status]}>{nice(item.status)}</Badge><Badge>{nice(item.origin)}</Badge>{item.originNote}</span>} />
      <ItemForm item={item} />
    </>
  );
}
