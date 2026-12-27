import { GraduationPanel } from '@/components/student-exit/graduation-panel';

export default function GraduationPage() {
  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-12">
      <h1 className="font-heading text-2xl font-extrabold text-slate-900">Graduation Management</h1>
      <GraduationPanel />
    </div>
  );
}
