import { StudentCasesPanel } from '@/components/student-records/student-cases-panel';

export default function RegistrarLeaversPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12">
      <h1 className="font-heading text-2xl font-extrabold text-slate-900">Withdrawals &amp; Approvals</h1>
      <p className="text-sm text-slate-600">Every transfer, withdrawal and graduation with its decision. Start a withdrawal from the student&apos;s row in Student Roster.</p>
      <StudentCasesPanel role="registrar" />
    </div>
  );
}
