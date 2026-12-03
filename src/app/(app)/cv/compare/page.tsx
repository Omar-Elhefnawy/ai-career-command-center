import { and, eq } from "drizzle-orm";
import { diffLines } from "diff";
import { db } from "@/db";
import { cvVersions } from "@/db/schema";
import { requireUser } from "@/lib/auth";
import { cvToPlainLines, type CvDocument } from "@/lib/cv/model";
import { Card, Empty, PageHeader } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function Compare({ searchParams }: { searchParams: Promise<{ a?: string; b?: string }> }) {
  const u = await requireUser();
  const { a, b } = await searchParams;
  if (!a || !b) return <Empty>Pick two versions to compare.</Empty>;
  const [va, vb] = await Promise.all([a, b].map((id) => db.query.cvVersions.findFirst({ where: and(eq(cvVersions.id, id), eq(cvVersions.userId, u.id)) })));
  if (!va || !vb) return <Empty>Version not found.</Empty>;
  const parts = diffLines(cvToPlainLines(va.content as CvDocument).join("\n") + "\n", cvToPlainLines(vb.content as CvDocument).join("\n") + "\n");
  return (
    <>
      <PageHeader title="Compare CV versions" subtitle={<><span className="text-rose-700">− {va.name} v{va.version}</span> &nbsp;→&nbsp; <span className="text-emerald-700">+ {vb.name} v{vb.version}</span></>} />
      <Card>
        <pre className="overflow-x-auto whitespace-pre-wrap font-mono text-xs leading-relaxed">
          {parts.map((p, i) => (
            <span key={i} className={p.added ? "block bg-emerald-50 text-emerald-800" : p.removed ? "block bg-rose-50 text-rose-800 line-through decoration-rose-300" : "block text-slate-600"}>
              {p.value.split("\n").filter((l, j, arr) => j < arr.length - 1 || l).map((l) => `${p.added ? "+ " : p.removed ? "− " : "  "}${l}`).join("\n")}
            </span>
          ))}
        </pre>
      </Card>
    </>
  );
}
