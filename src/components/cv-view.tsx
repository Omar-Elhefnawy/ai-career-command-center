import type { CvDocument } from "@/lib/cv/model";

/** Renders a structured CV as an on-screen preview. Rewritten bullets are marked. */
export function CvView({ cv, showSources = false }: { cv: CvDocument; showSources?: boolean }) {
  return (
    <div className="mx-auto max-w-3xl rounded-lg border border-line bg-white px-10 py-8 text-[13px] leading-relaxed text-slate-800 shadow-sm">
      <div className="text-center">
        <div className="text-xl font-bold">{cv.header.name}</div>
        {cv.header.headline && <div className="text-slate-600">{cv.header.headline}</div>}
        <div className="text-xs text-slate-500">{[cv.header.email, cv.header.phone, cv.header.location, ...cv.header.links].filter(Boolean).join("  |  ")}</div>
      </div>
      {cv.summary && <Sec title="Summary"><p>{cv.summary}</p></Sec>}
      <Sec title="Education">
        <div className="flex justify-between"><strong>{cv.education.university ?? "—"}</strong><em className="text-xs text-slate-500">{cv.education.dates}</em></div>
        <div>{[cv.education.degree, cv.education.gpa].filter(Boolean).join("  |  ")}</div>
        <ul className="ml-5 list-disc">{cv.education.details.map((d, i) => <li key={i}>{d}</li>)}</ul>
      </Sec>
      {cv.sections.map((s) => (
        <Sec key={s.key} title={s.title}>
          {s.entries.map((e) => (
            <div key={e.itemId} className="mb-2.5">
              <div className="flex justify-between gap-3"><strong>{e.title}</strong><em className="shrink-0 text-xs text-slate-500">{e.dates}</em></div>
              {e.subtitle && <div className="text-xs italic text-slate-600">{e.subtitle}</div>}
              <ul className="ml-5 list-disc">
                {e.bullets.map((b, i) => <li key={i}>{b.text}{showSources && b.origin === "REWRITTEN" && <span className="ml-1 rounded bg-violet-50 px-1 text-[10px] text-violet-700">reworded</span>}</li>)}
              </ul>
              {e.links.length > 0 && <div className="text-xs text-blue-700">{e.links.join("  ")}</div>}
              {showSources && typeof e.relevance === "number" && <div className="text-[10px] text-slate-400">relevance {e.relevance}</div>}
            </div>
          ))}
        </Sec>
      ))}
      {cv.skills.length > 0 && (
        <Sec title="Skills">
          {cv.skills.map((g) => (
            <div key={g.group}><strong>{g.group}:</strong> {[...g.demonstrated, ...g.learning.map((x) => `${x} (currently learning)`)].join(", ")}</div>
          ))}
        </Sec>
      )}
    </div>
  );
}

function Sec({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-4">
      <div className="mb-1.5 border-b border-slate-300 pb-0.5 text-[11px] font-bold uppercase tracking-wider text-[#1f3f73]">{title}</div>
      {children}
    </div>
  );
}
