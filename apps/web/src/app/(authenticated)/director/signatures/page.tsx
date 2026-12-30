'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from '@/components/ui/link';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';
import { dayText, errorText, pdfUrl, recordsApi } from '@/components/student-records/api';
import { ResultRegister } from '@/components/academics/result-register';
import { toast } from '@/lib/toast';

interface ResultRow { registerId: string; academicYear: string; grade: string; semester: number; sections: string | null; publishedAt: string; signedAt: string | null; state: 'Waiting' | 'Changed' | 'Signed' }
interface CardRow { id: string; cardSerial: string; studentName: string; studentCode: string; grade: string }
interface DocumentRow { id: string; documentNumber: string; documentType: string; issuedAt: string; studentName: string; studentCode: string }
interface Waiting {
  hasSignature: boolean;
  autoSign: boolean;
  results: ResultRow[];
  idCards: { total: number; rows: CardRow[] };
  documents: { total: number; rows: DocumentRow[] };
}
const STATE = { Waiting: 'Waiting for you', Changed: 'Marks changed after you signed', Signed: 'Signed' } as const;

/** What the Director signs. Until then a printed copy says that it is not signed yet. */
export default function DirectorSignaturesPage() {
  const [data, setData] = useState<Waiting | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await recordsApi<Waiting>('/api/v1/signatures/waiting'));
      setError(null);
    } catch (e) {
      setError(errorText(e));
    }
  }, []);
  useEffect(() => void load(), [load]);
  useRealtimeSync(['registrar', 'results'], () => void load());

  const sign = async (body: Record<string, unknown>) => {
    setBusy(true);
    try {
      const { signed } = await recordsApi<{ signed: number }>('/api/v1/signatures/sign', body);
      toast.success(signed === 1 ? 'Signed.' : `${signed} signed.`);
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      await load();
      setBusy(false);
    }
  };
  /** Turning it on also signs the documents on screen, so that no issued document stays without a signature. */
  const setAutoSign = async (on: boolean, waiting: string[]) => {
    setBusy(true);
    try {
      await recordsApi('/api/v1/signatures/auto', { on });
      if (on && waiting.length) await recordsApi('/api/v1/signatures/sign', { kind: 'OfficialDocument', ids: waiting });
      toast.success(on ? 'Transcripts and certificates are now signed automatically.' : 'Automatic signing is off.');
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      await load();
      setBusy(false);
    }
  };
  const blocked = busy || !data?.hasSignature;

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12">
      <div data-print-hide>
        <h1 className="font-heading text-2xl font-extrabold text-slate-900">Signatures</h1>
        <p className="mt-1 text-xs text-slate-600">Your signature is printed on a record after you sign it here.</p>
      </div>
      {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</p>}
      {!data && !error && <p role="status" className="text-sm text-slate-500">Loading…</p>}
      {data && !data.hasSignature && (
        <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          Add your signature first: <Link href="/director/profile?tab=signature" className="font-bold underline">open my signature</Link>.
        </p>
      )}
      {reading && <ResultRegister mode="director" />}
      {data && (
        <div data-print-hide className="space-y-6">
          <Card className="border-stitch-border bg-white p-5">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-sm font-bold text-slate-900">Published results</h2>
              <Button size="sm" variant="outline" aria-expanded={reading} onClick={() => {
                setReading(!reading);
                window.scrollTo({ top: 0 });
              }}>{reading ? 'Close the results' : 'Read the results'}</Button>
            </div>
            {data.results.length === 0 && <p className="text-xs text-slate-500">No results are published yet.</p>}
            <ul className="divide-y divide-slate-100">
              {data.results.map((r) => (
                <li key={`${r.registerId}-${r.semester}`} className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs text-slate-600">
                  <div>
                    <p className="font-bold text-slate-900">{r.grade} · Semester {r.semester} · {r.academicYear}</p>
                    <p>{r.sections || 'All sections'} · published {dayText(r.publishedAt)} · {STATE[r.state]}{r.state === 'Signed' ? ` ${dayText(r.signedAt)}` : ''}</p>
                  </div>
                  {r.state !== 'Signed' && (
                    <Button size="sm" disabled={blocked} onClick={() => void sign({ kind: 'Results', registerId: r.registerId, semester: r.semester, publishedAt: r.publishedAt })}>
                      {r.state === 'Changed' ? 'Sign again' : 'Sign'}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </Card>
          <Card className="flex flex-wrap items-center justify-between gap-4 border-stitch-border bg-white p-5">
            <div className="min-w-0 flex-1 text-xs text-slate-600">
              <h2 className="text-sm font-bold text-slate-900">Sign transcripts and certificates automatically: {data.autoSign ? 'on' : 'off'}</h2>
              <p className="mt-1">
                {data.autoSign
                  ? 'Your signature is printed on every transcript and certificate as soon as the Registrar issues it. You can still open each one.'
                  : `I allow my signature on every transcript and certificate that the Registrar issues, without signing each one.${data.documents.rows.length ? ` This also signs the ${data.documents.rows.length} waiting below.` : ''}`}
              </p>
            </div>
            <Button size="sm" variant={data.autoSign ? 'outline' : 'primary'} disabled={data.autoSign ? busy : blocked} onClick={() => void setAutoSign(!data.autoSign, data.documents.rows.map((d) => d.id))}>
              {data.autoSign ? 'Turn off' : 'Allow and turn on'}
            </Button>
          </Card>
          <Picker title="Transcripts and certificates issued by the Registrar" empty="No document is waiting for your signature." total={data.documents.total} blocked={blocked} onSign={(ids) => sign({ kind: 'OfficialDocument', ids })}
            rows={data.documents.rows.map((d) => ({ id: d.id, title: `${d.documentType} ${d.documentNumber}`, text: `${d.studentName} · ${d.studentCode} · issued ${dayText(d.issuedAt)}`, href: pdfUrl(d.id) }))} />
          <Picker title="Student ID cards" empty="No ID card is waiting for your signature." total={data.idCards.total} blocked={blocked} onSign={(ids) => sign({ kind: 'IdCard', ids })}
            rows={data.idCards.rows.map((c) => ({ id: c.id, title: c.studentName, text: `${c.studentCode} · ${c.grade} · card ${c.cardSerial}` }))} />
        </div>
      )}
    </div>
  );
}

interface Row { id: string; title: string; text: string; href?: string }
function Picker({ title, empty, total, rows, blocked, onSign }: { title: string; empty: string; total: number; rows: Row[]; blocked: boolean; onSign: (ids: string[]) => Promise<void> }) {
  const [picked, setPicked] = useState<string[]>([]);
  const chosen = picked.filter((id) => rows.some((r) => r.id === id));
  const all = rows.length > 0 && chosen.length === rows.length;
  return (
    <Card className="border-stitch-border bg-white p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-bold text-slate-900">{title}</h2>
        {rows.length > 0 && (
          <div className="flex items-center gap-3 text-xs">
            <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
              <input type="checkbox" checked={all} onChange={() => setPicked(all ? [] : rows.map((r) => r.id))} /> Choose all {rows.length}
            </label>
            <Button size="sm" disabled={blocked || chosen.length === 0} onClick={() => void onSign(chosen)}>Sign {chosen.length || ''}</Button>
          </div>
        )}
      </div>
      {rows.length === 0 && <p className="text-xs text-slate-500">{empty}</p>}
      {total > rows.length && <p className="mb-2 text-xs text-slate-600">Showing the first {rows.length} of {total}.</p>}
      <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
        {rows.map((r) => (
          <li key={r.id} className="flex items-center gap-3 py-2 text-xs text-slate-600">
            <input type="checkbox" aria-label={`Choose ${r.title}`} checked={chosen.includes(r.id)} onChange={(e) => setPicked(e.target.checked ? [...chosen, r.id] : chosen.filter((id) => id !== r.id))} />
            <div className="flex-1"><p className="font-bold text-slate-900">{r.title}</p><p>{r.text}</p></div>
            {r.href && <a href={r.href} target="_blank" rel="noreferrer" className="font-semibold text-[#0B1843] underline">Open</a>}
          </li>
        ))}
      </ul>
    </Card>
  );
}
