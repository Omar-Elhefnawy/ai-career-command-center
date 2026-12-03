/**
 * ATS-friendly exports: single column, real text (no images/tables), standard
 * section headings. PDF via pdf-lib (pure JS), DOCX via the `docx` package.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { Document, Packer, Paragraph, TextRun, AlignmentType, BorderStyle, ExternalHyperlink } from "docx";
import type { CvDocument } from "./model";

const WINANSI_EXTRA = new Set("–—‘’“”•…€™".split(""));
export function pdfSafe(s: string): string {
  return s
    .replace(/→/g, "->").replace(/←/g, "<-").replace(/≥/g, ">=").replace(/≤/g, "<=").replace(/✔|✓/g, "+").replace(/×/g, "x")
    .replace(/[^\x00-\xFF]/g, (c) => (WINANSI_EXTRA.has(c) ? c : c.normalize("NFKD").replace(/[^\x00-\xFF]/g, "") || "?"));
}

export async function cvToPdf(cv: CvDocument): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`${cv.header.name} — CV`);
  doc.setAuthor(cv.header.name);
  const reg = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ital = await doc.embedFont(StandardFonts.HelveticaOblique);
  const W = 595.28, H = 841.89, M = 50;
  let page: PDFPage = doc.addPage([W, H]);
  let y = H - M;

  const ensure = (h: number) => { if (y - h < M) { page = doc.addPage([W, H]); y = H - M; } };
  const wrap = (text: string, font: PDFFont, size: number, width: number) => {
    const words = pdfSafe(text).split(/\s+/);
    const lines: string[] = [];
    let cur = "";
    for (const w of words) {
      const t = cur ? `${cur} ${w}` : w;
      if (font.widthOfTextAtSize(t, size) > width && cur) { lines.push(cur); cur = w; } else cur = t;
    }
    if (cur) lines.push(cur);
    return lines;
  };
  const text = (t: string, o: { font?: PDFFont; size?: number; x?: number; width?: number; gap?: number; color?: [number, number, number]; center?: boolean } = {}) => {
    const font = o.font ?? reg, size = o.size ?? 10, x = o.x ?? M, width = o.width ?? W - M - x;
    for (const line of wrap(t, font, size, width)) {
      ensure(size + 3);
      const lx = o.center ? (W - font.widthOfTextAtSize(line, size)) / 2 : x;
      page.drawText(line, { x: lx, y: y - size, size, font, color: rgb(...(o.color ?? [0.1, 0.1, 0.12])) });
      y -= size + (o.gap ?? 3);
    }
  };
  const heading = (t: string) => {
    ensure(28);
    y -= 8;
    text(t.toUpperCase(), { font: bold, size: 10.5, color: [0.12, 0.25, 0.45] });
    page.drawLine({ start: { x: M, y: y + 1 }, end: { x: W - M, y: y + 1 }, thickness: 0.6, color: rgb(0.7, 0.75, 0.82) });
    y -= 5;
  };
  const rightText = (t: string, size: number, font: PDFFont, atY: number) => {
    const s = pdfSafe(t);
    page.drawText(s, { x: W - M - font.widthOfTextAtSize(s, size), y: atY - size, size, font, color: rgb(0.35, 0.35, 0.4) });
  };

  text(cv.header.name, { font: bold, size: 18, center: true, gap: 4 });
  if (cv.header.headline) text(cv.header.headline, { size: 10, center: true, color: [0.3, 0.3, 0.35] });
  const contact = [cv.header.email, cv.header.phone, cv.header.location, ...cv.header.links].filter(Boolean).join("  |  ");
  if (contact) text(contact, { size: 9, center: true, color: [0.3, 0.3, 0.35] });
  if (cv.summary) { heading("Summary"); text(cv.summary); }

  heading("Education");
  const eduTop = y;
  if (cv.education.university) text(cv.education.university, { font: bold, size: 10.5, width: W - 2 * M - 110 });
  if (cv.education.dates) rightText(cv.education.dates, 9, ital, eduTop);
  const edLine = [cv.education.degree, cv.education.gpa].filter(Boolean).join("  |  ");
  if (edLine) text(edLine);
  for (const d of cv.education.details) text(`•  ${d}`, { x: M + 8 });

  for (const s of cv.sections) {
    heading(s.title);
    for (const e of s.entries) {
      ensure(30);
      const top = y;
      text(e.title, { font: bold, size: 10.5, width: W - 2 * M - 120 });
      if (e.dates) rightText(e.dates, 9, ital, top);
      if (e.subtitle) text(e.subtitle, { font: ital, size: 9.5, color: [0.3, 0.3, 0.35] });
      for (const b of e.bullets) {
        const lines = wrap(b.text, reg, 9.8, W - 2 * M - 14);
        lines.forEach((ln, i) => { ensure(13); page.drawText(i === 0 ? "•" : "", { x: M + 3, y: y - 9.8, size: 9.8, font: reg }); page.drawText(ln, { x: M + 14, y: y - 9.8, size: 9.8, font: reg, color: rgb(0.1, 0.1, 0.12) }); y -= 12.6; });
      }
      if (e.links.length) text(e.links.join("  "), { size: 8.5, color: [0.15, 0.35, 0.65], x: M + 14 });
      y -= 4;
    }
  }
  if (cv.skills.length) {
    heading("Skills");
    for (const g of cv.skills) {
      const parts = [...g.demonstrated, ...g.learning.map((x) => `${x} (currently learning)`)];
      if (parts.length) text(`${g.group}: ${parts.join(", ")}`);
    }
  }
  return doc.save();
}

export async function cvToDocx(cv: CvDocument): Promise<Buffer> {
  const P = (children: (TextRun | ExternalHyperlink)[], o: { center?: boolean; spacing?: number; bullet?: boolean } = {}) =>
    new Paragraph({ children, alignment: o.center ? AlignmentType.CENTER : AlignmentType.LEFT, spacing: { after: o.spacing ?? 60 }, ...(o.bullet ? { bullet: { level: 0 } } : {}) });
  const H = (t: string) => new Paragraph({ children: [new TextRun({ text: t.toUpperCase(), bold: true, size: 22, color: "1F3F73" })], spacing: { before: 200, after: 80 }, border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "B4BFD0", space: 1 } } });
  const kids: Paragraph[] = [
    P([new TextRun({ text: cv.header.name, bold: true, size: 36 })], { center: true }),
    ...(cv.header.headline ? [P([new TextRun({ text: cv.header.headline, size: 20 })], { center: true })] : []),
    P([new TextRun({ text: [cv.header.email, cv.header.phone, cv.header.location, ...cv.header.links].filter(Boolean).join("  |  "), size: 18 })], { center: true }),
  ];
  if (cv.summary) kids.push(H("Summary"), P([new TextRun({ text: cv.summary, size: 20 })]));
  kids.push(H("Education"));
  if (cv.education.university) kids.push(P([new TextRun({ text: cv.education.university, bold: true, size: 21 }), ...(cv.education.dates ? [new TextRun({ text: `\t${cv.education.dates}`, italics: true, size: 18 })] : [])]));
  const edLine = [cv.education.degree, cv.education.gpa].filter(Boolean).join("  |  ");
  if (edLine) kids.push(P([new TextRun({ text: edLine, size: 20 })]));
  for (const d of cv.education.details) kids.push(P([new TextRun({ text: d, size: 20 })], { bullet: true }));
  for (const s of cv.sections) {
    kids.push(H(s.title));
    for (const e of s.entries) {
      kids.push(P([new TextRun({ text: e.title, bold: true, size: 21 }), ...(e.dates ? [new TextRun({ text: `  (${e.dates})`, italics: true, size: 18 })] : [])], { spacing: 20 }));
      if (e.subtitle) kids.push(P([new TextRun({ text: e.subtitle, italics: true, size: 19 })], { spacing: 20 }));
      for (const b of e.bullets) kids.push(P([new TextRun({ text: b.text, size: 20 })], { bullet: true, spacing: 20 }));
      for (const l of e.links) kids.push(P([new ExternalHyperlink({ link: l.startsWith("http") ? l : `https://${l}`, children: [new TextRun({ text: l, style: "Hyperlink", size: 18 })] })], { spacing: 40 }));
    }
  }
  if (cv.skills.length) {
    kids.push(H("Skills"));
    for (const g of cv.skills) {
      const parts = [...g.demonstrated, ...g.learning.map((x) => `${x} (currently learning)`)];
      if (parts.length) kids.push(P([new TextRun({ text: `${g.group}: `, bold: true, size: 20 }), new TextRun({ text: parts.join(", "), size: 20 })]));
    }
  }
  const doc = new Document({ creator: cv.header.name, title: `${cv.header.name} CV`, styles: { default: { document: { run: { font: "Calibri" } } } }, sections: [{ properties: { page: { margin: { top: 900, bottom: 900, left: 1000, right: 1000 } } }, children: kids }] });
  return Packer.toBuffer(doc);
}
