import React from 'react';
import { readable } from '@/lib/display-text';

export interface SheetComponent { id: string; name: string; maxScore: number }
export interface SheetLine {
  id: string;
  studentCode: string;
  studentName: string;
  totalWeightedScore: number;
  componentBreakdown?: Record<string, { name?: string | null; rawScore?: number | null; maxScore?: number | null }> | null;
}
export interface SheetApproval { id?: string; approvalStage: string; decision: string; comments?: string | null; approverName?: string | null; createdAt: string }

function componentRank(name: string): number {
  const n = name.toLowerCase();
  return n.includes('final') ? 2 : n.includes('assign') ? 1 : n.includes('test') ? 0 : 3;
}

/** Test, Assignment, Final Examination — from the first line's breakdown, else from the sheet's components. */
function sortedComponents(sheet: { components?: SheetComponent[]; lines?: SheetLine[] }): SheetComponent[] {
  const fromLine = Object.entries(sheet.lines?.[0]?.componentBreakdown ?? {}).map(([id, b]) => ({ id, name: b.name ?? 'Component', maxScore: Number(b.maxScore ?? 0) }));
  const list = fromLine.length > 0 ? fromLine : (sheet.components ?? []);
  return [...list].sort((a, b) => componentRank(a.name) - componentRank(b.name));
}

function cellFor(line: SheetLine, componentId: string, name: string): number | null {
  const b = line.componentBreakdown?.[componentId] ?? Object.values(line.componentBreakdown ?? {}).find((x) => x.name === name);
  return b && b.rawScore !== undefined && b.rawScore !== null ? Number(b.rawScore) : null;
}

/** What a reviewer's page needs of a mark sheet: columns, students by name, and how many have a mark missing. */
export function prepareSheet(sheet: { components?: SheetComponent[]; lines?: SheetLine[] }) {
  const comps = sortedComponents(sheet);
  const lines = [...(sheet.lines ?? [])].sort((a, b) => a.studentName.localeCompare(b.studentName));
  const incomplete = lines.filter((l) => comps.some((c) => cellFor(l, c.id, c.name) === null)).length;
  return { comps, lines, incomplete };
}

/** Every student's marks on one sheet, and the review history under them. */
export function MarkSheetDetails({ comps, lines, approvals }: { comps: SheetComponent[]; lines: SheetLine[]; approvals: SheetApproval[] }) {
  return (
    <div className="pt-3 border-t border-slate-100 space-y-3 text-xs">
      {lines.length > 0 ? (
        <div className="overflow-x-auto" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
          <table className="register-table">
            <thead>
              <tr>
                <th>Student ID</th>
                <th>Name</th>
                {comps.map((c) => (
                  <th key={c.id} className="num">
                    {c.name} ({c.maxScore})
                  </th>
                ))}
                <th className="num">Total</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.id}>
                  <td className="font-bold">{line.studentCode}</td>
                  <td>{line.studentName}</td>
                  {comps.map((c) => {
                    const v = cellFor(line, c.id, c.name);
                    return (
                      <td key={c.id} className={`num ${v === null ? 'text-red-600 font-bold' : ''}`}>
                        {v === null ? 'Missing' : v}
                      </td>
                    );
                  })}
                  <td className="num font-bold text-[#0B1843]">{line.totalWeightedScore}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-slate-500">This sheet has no student marks.</p>
      )}

      {approvals.length > 0 && (
        <div className="bg-slate-50 p-3 rounded-lg space-y-1">
          <p className="font-bold text-slate-700">Review history</p>
          {approvals.map((app, i) => (
            <p key={app.id || i} className="text-[11px] text-slate-600">
              <strong>{readable(app.approvalStage)}</strong> ({app.approverName || 'Reviewer'}): <strong>{app.decision}</strong>
              {app.comments ? ` — "${app.comments}"` : ''} · {new Date(app.createdAt).toLocaleString()}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
