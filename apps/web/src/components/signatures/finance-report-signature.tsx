'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { errorText, recordsApi } from '@/components/student-records/api';
import { fetchAuthMe } from '@/lib/auth-me';
import { toast } from '@/lib/toast';
import { SignatureBlock, useSignatures, type SignatureLine } from './signature-block';

/** The Finance Officer signs the figures on screen. When a figure changes later, the signature no longer prints. */
export function FinanceReportSignature({ academicYearId }: { academicYearId: string }) {
  const { data, failed, reload } = useSignatures<{ version: string; lines: SignatureLine[] }>(`finance-report?academicYearId=${academicYearId}`);
  const [maySign, setMaySign] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void fetchAuthMe().then((me) => setMaySign(me.data?.user?.actorCode === 'ACT-07'));
  }, []);

  const sign = async () => {
    setBusy(true);
    try {
      await recordsApi('/api/v1/signatures/finance-report', { academicYearId, version: data!.version });
      toast.success('Report signed.');
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      await reload();
      setBusy(false);
    }
  };
  return (
    <div className="space-y-3">
      <SignatureBlock lines={data?.lines} failed={failed} />
      {maySign && data && !data.lines[0]?.signed && (
        <Button size="sm" disabled={busy} onClick={() => void sign()} className="print:hidden">{busy ? 'Signing…' : 'Sign this report'}</Button>
      )}
    </div>
  );
}
