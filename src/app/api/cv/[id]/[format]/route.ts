import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { cvVersions } from "@/db/schema";
import { currentUserId } from "@/lib/auth";
import { loadProfileBundle } from "@/lib/profile";
import { buildMasterCv, type CvDocument } from "@/lib/cv/model";
import { cvToDocx, cvToPdf } from "@/lib/cv/export";
import { slug } from "@/lib/text";

export const runtime = "nodejs";

export async function GET(_: Request, { params }: { params: Promise<{ id: string; format: string }> }) {
  const uid = await currentUserId();
  if (!uid) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id, format } = await params;
  if (!["pdf", "docx"].includes(format)) return NextResponse.json({ error: "format must be pdf or docx" }, { status: 400 });
  let cv: CvDocument;
  let name: string;
  if (id === "master") {
    cv = buildMasterCv(await loadProfileBundle(uid));
    name = "master-cv";
  } else {
    const v = await db.query.cvVersions.findFirst({ where: and(eq(cvVersions.id, id), eq(cvVersions.userId, uid)) });
    if (!v) return NextResponse.json({ error: "not found" }, { status: 404 });
    cv = v.content as CvDocument;
    name = `${slug(v.name)}-v${v.version}`;
  }
  const file = `${slug(cv.header.name) || "cv"}-${name}.${format}`;
  const body = format === "pdf" ? Buffer.from(await cvToPdf(cv)) : await cvToDocx(cv);
  return new NextResponse(new Uint8Array(body), {
    headers: {
      "content-type": format === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "content-disposition": `attachment; filename="${file}"`,
      "cache-control": "no-store",
    },
  });
}
