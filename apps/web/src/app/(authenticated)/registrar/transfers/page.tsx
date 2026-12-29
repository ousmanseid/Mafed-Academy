import { TransfersPanel } from '@/components/student-exit/transfers-panel';

export default function TransfersPage() {
  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-12">
      <h1 className="font-heading text-2xl font-extrabold text-slate-900">Transfer Management</h1>
      <TransfersPanel />
    </div>
  );
}
