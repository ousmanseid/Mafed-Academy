'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useT } from '@/lib/i18n';
import { dayText, recordsApi } from '@/components/student-records/api';
import { useRealtimeSync } from '@/hooks/use-realtime-sync';

export interface SignatureLine {
  role: string;
  signed: boolean;
  name: string | null;
  signedAt: string | null;
  image: string | null;
  note?: string;
}
export interface ResultSignatures {
  semesters: number[];
  lines: SignatureLine[];
}

/** Reads the signatures of a printed page. `failed`: they are not shown as missing when they could not be read. */
export function useSignatures<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const current = useRef(path);
  current.current = path;
  const load = useCallback(async () => {
    if (!path) return;
    try {
      const next = await recordsApi<T>(`/api/v1/signatures/${path}`);
      if (current.current !== path) return;
      setData(next);
      setFailed(false);
    } catch {
      if (current.current !== path) return;
      setData(null);
      setFailed(true);
    }
  }, [path]);
  useEffect(() => {
    setData(null);
    void load();
  }, [load]);
  useRealtimeSync(['registrar', 'results', 'finance'], () => void load());
  return { data, failed, reload: load };
}

/** The signature row at the foot of a printed document. A signature appears only where that person approved the record. */
export function SignatureBlock({ lines, failed, caption }: { lines: SignatureLine[] | null | undefined; failed?: boolean; caption?: string }) {
  const tr = useT();
  if (failed) return <p className="pt-3 text-[11px] text-rose-700">{tr('The signatures could not be loaded. Refresh before printing.')}</p>;
  if (!lines || lines.length === 0) return null;
  return (
    <section aria-label={tr('Signatures')} data-testid="signatures" className="break-inside-avoid pt-4">
      <div className="flex flex-wrap gap-x-10 gap-y-4">
        {lines.map((l) => (
          <div key={l.role} className="w-48 text-center text-[11px] text-slate-600">
            {(l.signed || !l.note) && <div className="flex h-14 items-end justify-center border-b border-slate-500 pb-0.5">
              {l.image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={l.image} alt={`Signature of ${l.name}`} className="max-h-[52px] max-w-full object-contain" />
              ) : (
                !l.signed && <span className="pb-1 italic text-slate-500">{tr('Not signed yet')}</span>
              )}
            </div>}
            {l.name && <p className="mt-1 font-bold text-slate-900">{l.name}</p>}
            <p>{tr(l.role)}</p>
            {l.signedAt && <p>{tr('Approved {0}', [dayText(l.signedAt)])}</p>}
            {l.note && <p className="text-[10px]">{tr(l.note)}</p>}
          </div>
        ))}
      </div>
      {caption && <p className="mt-2 text-[10px] text-slate-500">{caption}</p>}
    </section>
  );
}

export function ResultSignatureBlock({ value, failed }: { value: ResultSignatures | null | undefined; failed?: boolean }) {
  const tr = useT();
  const semesters = value?.semesters ?? [];
  return <SignatureBlock lines={value?.lines} failed={failed} caption={semesters.length ? semesters.length === 1 ? tr('The signatures cover the published results only: Semester {0}.', semesters) : tr('The signatures cover the published results only: Semester 1 and Semester 2.') : undefined} />;
}

export function ReceiptSignature({ receiptId }: { receiptId: string }) {
  const { data, failed } = useSignatures<SignatureLine[]>(`receipt/${receiptId}`);
  return <SignatureBlock lines={data} failed={failed} />;
}

/** The Director's signature inside an ID card. */
export function IdCardSignature({ cardId }: { cardId: string }) {
  const { data, failed } = useSignatures<SignatureLine[]>(`id-card/${cardId}`);
  const line = data?.[0];
  if (!line && !failed) return null;
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg bg-white px-3 py-1.5 text-[9px] text-slate-600" data-testid="id-card-signature">
      <div>
        <span className="block font-bold text-slate-900">{line?.name || 'School Director'}</span>
        {line?.name && 'School Director'}
      </div>
      {line?.image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={line.image} alt={`Signature of ${line.name}`} className="max-h-9 max-w-[110px] object-contain" />
      ) : (
        <span className="italic">{failed ? 'Signature could not be loaded' : line?.signed ? 'Approved; no signature added' : 'Not signed yet'}</span>
      )}
    </div>
  );
}
