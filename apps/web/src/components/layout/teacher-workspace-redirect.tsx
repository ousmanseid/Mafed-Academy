'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';

export function TeacherWorkspaceRedirect({ target }: { target: string }) {
  const router = useRouter();

  useEffect(() => {
    router.replace(target);
  }, [router, target]);

  return (
    <div className="min-h-[50vh] flex flex-col items-center justify-center gap-3 text-slate-500">
      <Loader2 className="w-6 h-6 animate-spin text-[#0C3B2E]" />
      <p className="text-xs font-medium">
        Redirecting to integrated Teacher Dashboard workspace ({target})...
      </p>
    </div>
  );
}
