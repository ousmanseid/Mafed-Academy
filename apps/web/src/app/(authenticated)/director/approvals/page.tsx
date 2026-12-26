import { DocumentApprovals } from '@/components/student-records/document-approvals';
import { StudentCasesPanel } from '@/components/student-records/student-cases-panel';

export default function DirectorApprovalsPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12">
      <h1 className="font-heading text-2xl font-extrabold text-slate-900">Student Approvals</h1>
      <StudentCasesPanel role="director" />
      <DocumentApprovals />
    </div>
  );
}
