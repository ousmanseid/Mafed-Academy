'use client';

import Link from '@/components/ui/link';
import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { dayText } from '@/components/student-records/api';
import { yearLabel } from '@/lib/display-text';
import type { ExitSummary } from './graduation-panel';
import { Chip, EXIT_API, LEFT_LABEL, ListTable, Tabs, useExitList, useExitRead, Who } from './shared';
import { StudentHistoryDialog } from './student-history';

interface Row { studentId: string; studentCode: string; studentName: string; status: string; gradeName: string | null; academicYear: string | null; leftOn: string | null; destinationSchool: string | null; documents: number }
const TABS = [['', 'All'], ['Graduated', 'Graduated'], ['Transferred_Out', 'Transferred'], ['Withdrawn', 'Withdrawn']] as const;

export function FormerPanel({ readOnly }: { readOnly?: boolean }) {
  const [status, setStatus] = useState<(typeof TABS)[number][0]>('');
  const list = useExitList<Row>('former', { status });
  const { data: s } = useExitRead<ExitSummary>(`${EXIT_API}/summary`);
  const [open, setOpen] = useState<Row | null>(null);
  return (
    <Card className="space-y-4 border-stitch-border bg-white p-4">
      <Tabs label="How they left" tabs={TABS} value={status} onChange={setStatus} counts={s ? { ...s.former, '': Object.values(s.former).reduce((a, b) => a + b, 0) } : undefined} />
      <ListTable list={list} searchLabel="Search by name or student ID" empty="No former students." head={['Student', 'Last class', 'Left', 'Status', 'Documents', '']}>
        {(r) => (
          <tr key={r.studentId} className="align-top" data-testid="former-row">
            <td className="px-2 py-2"><Who name={r.studentName} code={r.studentCode} /></td>
            <td className="px-2 py-2">{r.gradeName ?? '–'}<span className="block text-slate-500">{yearLabel(r.academicYear ?? '')}</span></td>
            <td className="px-2 py-2">{dayText(r.leftOn)}{r.destinationSchool && <span className="block text-slate-500">to {r.destinationSchool}</span>}</td>
            <td className="px-2 py-2"><Chip tone={r.status === 'Graduated' ? 'good' : 'plain'}>{LEFT_LABEL[r.status]}</Chip></td>
            <td className="px-2 py-2">{r.documents}</td>
            <td className="px-2 py-2 text-right"><Button size="sm" variant="outline" onClick={() => setOpen(r)}>History</Button></td>
          </tr>
        )}
      </ListTable>
      {open && (
        <StudentHistoryDialog studentId={open.studentId} name={open.studentName} onClose={() => setOpen(null)}>
          {!readOnly && open.status !== 'Graduated' && <p>Coming back? <Link className="font-semibold text-[#0B1843] underline" href="/registrar?tab=returning">Register as a returning student</Link>. The same student record and account are used.</p>}
        </StudentHistoryDialog>
      )}
    </Card>
  );
}
