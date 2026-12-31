import { DirectorMarks } from '@/components/academics/director-marks';

export default function DirectorMarksPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12">
      <div>
        <h1 className="font-heading text-2xl font-extrabold text-slate-900">Marks to Approve</h1>
        <p className="mt-1 text-sm text-slate-600">
          Only marks that a Department Head or Head of Grade may not approve, because the marks are their own work.
        </p>
      </div>
      <DirectorMarks />
    </div>
  );
}
