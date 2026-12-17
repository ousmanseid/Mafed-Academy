'use client';

import React, { useState } from 'react';
import { Loader2, Mail, RefreshCw } from 'lucide-react';
import { toast } from '@/lib/toast';

export interface GuardianInvitationResult {
  invited?: boolean;
  accountStatus?: string;
  emailSent?: boolean;
  emailStatus?: string;
  reusedExistingGuardian?: boolean;
  error?: string;
}

/**
 * After the application is submitted, the guardian named on it receives an invitation to activate their own
 * Parent Portal account (they set their own password). This panel says what happened and lets the applicant ask
 * for the invitation again; it is only ever sent to the guardian email on the application.
 */
export function GuardianInvitationPanel({
  applicationNumber,
  email,
  initial,
}: {
  applicationNumber: string;
  email: string;
  initial?: GuardianInvitationResult | null;
}) {
  const [busy, setBusy] = useState(false);

  const describe = (r?: GuardianInvitationResult | null): string => {
    if (!r) return 'The guardian named on the application receives an email to activate their Parent Portal account.';
    if (r.invited === false) return 'The guardian invitation could not be sent yet. Use the button to try again.';
    if (r.accountStatus === 'Active' || r.emailStatus === 'ALREADY_ACTIVE') {
      return 'The guardian already has an active Parent Portal account; the application was added to it. They sign in with their existing password.';
    }
    if (r.emailSent) return 'An invitation was emailed to the guardian. They open the link and set their own password to activate their Parent Portal account.';
    if (r.emailStatus === 'INVITATION_ALREADY_SENT') return 'The guardian was already sent an invitation. They can use the link in that email.';
    return 'The guardian invitation email could not be delivered. Use the button to send it again.';
  };

  const resend = async () => {
    setBusy(true);
    try {
      const res = await fetch(`/api/v1/admissions/applications/${encodeURIComponent(applicationNumber)}/guardian-invitation`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-applicant-email': email },
        credentials: 'include',
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || body?.success === false) throw new Error(body?.error?.message || body?.message || 'The invitation could not be sent.');
      const out = body?.data && !body.applicationNumber ? body.data : body;
      const text = out?.message || (out?.emailSent ? 'A new invitation was emailed to the guardian.' : describe(out));
      // Delivered (or nothing more to send) is a success; an invitation that still did not go out is a warning.
      const delivered =
        Boolean(out?.emailSent) ||
        out?.accountStatus === 'Active' ||
        out?.emailStatus === 'ALREADY_ACTIVE' ||
        out?.emailStatus === 'INVITATION_ALREADY_SENT';
      if (delivered) toast.success(text);
      else toast.warning(text);
    } catch (e: any) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 text-xs space-y-2" data-testid="guardian-invitation-panel">
      <p className="font-bold text-slate-800 flex items-center gap-1.5">
        <Mail className="w-3.5 h-3.5 text-[#B07D4F]" /> Guardian Parent Portal account
      </p>
      <p className="text-slate-600">{describe(initial)}</p>
      {email && (
        <button
          type="button"
          onClick={() => void resend()}
          disabled={busy}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          data-testid="resend-guardian-invitation"
        >
          {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />} Send the guardian invitation again
        </button>
      )}
    </div>
  );
}
