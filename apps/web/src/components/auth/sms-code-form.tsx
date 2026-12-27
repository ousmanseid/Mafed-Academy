'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Lock } from 'lucide-react';

/** The server sends at most one code in this time. */
const WAIT_SECONDS = 120;
const input =
  'w-full px-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#162A63]/30 focus:border-[#162A63]';
const primary = 'w-full py-3 bg-[#162A63] hover:bg-[#122359] disabled:opacity-50 text-white text-sm font-bold rounded-xl transition-colors';

/** A forgotten password or a new account, with a code by SMS. The right code leads to the normal password page. */
export function SmsCodeForm() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [wait, setWait] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const post = async (path: string, body: object): Promise<any | null> => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/v1/auth/sms-code${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) return data?.data ?? data;
      setError(data?.error?.message || data?.message || 'This did not work. Please try again.');
    } catch {
      setError('No connection. Please try again.');
    } finally {
      setBusy(false);
    }
    return null;
  };

  const requestCode = async () => {
    if (!(await post('', { identifier: identifier.trim() }))) return;
    setSent(true);
    setCode('');
    setWait(WAIT_SECONDS);
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sent) return requestCode();
    const result = await post('/verify', { identifier: identifier.trim(), code });
    if (!result?.token) return;
    router.replace(`/activate?token=${encodeURIComponent(result.token)}${result.purpose === 'Recovery' ? '&mode=reset' : ''}`);
  };

  return (
    <div className="min-h-screen bg-[#F3F5F9] flex flex-col justify-center items-center p-4 sm:p-6 font-sans">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center space-y-2">
          <div className="w-14 h-14 rounded-2xl bg-[#162A63] flex items-center justify-center mx-auto shadow-md">
            <Lock className="w-7 h-7 text-[#C5A572]" />
          </div>
          <h1 className="text-2xl font-serif font-black text-[#162A63]">Get a code by SMS</h1>
          <p className="text-sm text-slate-600">For students, parents and teachers: activate a new account or reset a forgotten password. Office staff use the email link.</p>
        </div>
        <form onSubmit={submit} className="p-6 bg-white border border-slate-200 shadow-xl rounded-3xl space-y-4">
          <div>
            <label htmlFor="sms-identifier" className="block text-xs font-bold text-slate-700 mb-1.5">Username or email</label>
            <input id="sms-identifier" className={input} value={identifier} onChange={(e) => setIdentifier(e.target.value)} readOnly={sent} autoComplete="username" required minLength={3} />
          </div>
          {sent && (
            <>
              <p role="status" className="text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl p-3 leading-relaxed">
                If this account can use SMS codes, a 6-digit code is on its way to the phone number the school has for it. It works for 10 minutes.
                No SMS after 2 minutes? Use the email link, or ask the school office to check your phone number.
              </p>
              <div>
                <label htmlFor="sms-code" className="block text-xs font-bold text-slate-700 mb-1.5">Code from the SMS</label>
                <input
                  id="sms-code"
                  className={`${input} tracking-[0.4em] font-mono`}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  autoFocus
                  required
                />
              </div>
            </>
          )}
          {error && <p role="alert" className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-3">{error}</p>}
          <button type="submit" className={primary} disabled={busy || (sent && code.length !== 6)}>
            {busy ? 'Please wait…' : sent ? 'Continue' : 'Send me a code'}
          </button>
          {sent && (
            <div className="flex justify-between text-xs font-semibold text-[#162A63]">
              <button type="button" disabled={busy || wait > 0} onClick={() => void requestCode()} className="disabled:text-slate-400">
                {wait > 0 ? `Send a new code in ${wait} s` : 'Send a new code'}
              </button>
              <button type="button" disabled={busy} onClick={() => { setSent(false); setError(null); }}>Change username</button>
            </div>
          )}
        </form>
        <p className="text-center text-xs">
          <Link href="/login" className="font-semibold text-slate-600 hover:text-[#162A63]">Back to login</Link>
        </p>
      </div>
    </div>
  );
}
