'use client';

import { useT } from '@/lib/i18n';
import React, { useEffect, useId, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { AlertTriangle, HelpCircle, PencilLine } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * The application's replacement for window.confirm / window.prompt / window.alert.
 *
 *   if (!(await confirmDialog({ title: 'Remove this fee?', message: '…', confirmLabel: 'Remove', tone: 'danger' }))) return;
 *
 *   const reason = await promptDialog({ title: 'Reject payment', label: 'Reason', required: true });
 *   if (reason === null) return; // cancelled
 *
 * Nothing has to be mounted: the dialog adds itself to the page, one at a time. Enter confirms (in a
 * one-line prompt), Escape and Cancel give false / null, and focus returns to the control that opened it.
 * For a plain message use `toast` from '@/lib/toast' instead.
 */
export interface ConfirmOptions {
  title: string;
  message?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** `danger` for deletions and other steps that cannot be undone: red button, focus starts on Cancel. */
  tone?: 'default' | 'danger';
}

export interface PromptOptions extends ConfirmOptions {
  label: string;
  placeholder?: string;
  defaultValue?: string;
  /** Refuses an empty answer. */
  required?: boolean;
  minLength?: number;
  /** A text area instead of one line (default true). */
  multiline?: boolean;
}

type Request =
  | { id: number; kind: 'confirm'; options: ConfirmOptions; resolve: (value: boolean) => void }
  | { id: number; kind: 'prompt'; options: PromptOptions; resolve: (value: string | null) => void };

let queue: Request[] = [];
let sequence = 0;
let root: Root | null = null;
let container: HTMLElement | null = null;

function render() {
  if (typeof document === 'undefined') return;
  if (!root || !container?.isConnected) {
    container = document.createElement('div');
    container.setAttribute('data-print-hide', '');
    document.body.appendChild(container);
    root = createRoot(container);
  }
  const current = queue[0];
  root.render(current ? <DialogView key={current.id} request={current} /> : null);
}

function settle(request: Request, value: boolean | string | null) {
  if (!queue.includes(request)) return;
  queue = queue.filter((r) => r !== request);
  (request.resolve as (v: unknown) => void)(value);
  render();
}

export function confirmDialog(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    queue = [...queue, { id: ++sequence, kind: 'confirm', options, resolve }];
    render();
  });
}

/** Resolves with the trimmed text, or null when cancelled. */
export function promptDialog(options: PromptOptions): Promise<string | null> {
  return new Promise((resolve) => {
    queue = [...queue, { id: ++sequence, kind: 'prompt', options, resolve }];
    render();
  });
}

function DialogView({ request }: { request: Request }) {
  const tr = useT();
  const { options } = request;
  const prompt = request.kind === 'prompt' ? request.options : null;
  const danger = options.tone === 'danger';
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const fieldRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const [value, setValue] = useState(prompt?.defaultValue ?? '');
  const [error, setError] = useState('');
  const ids = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    const opener = document.activeElement as HTMLElement | null;
    // The native modal dialog keeps focus inside and makes the page behind it inert.
    if (dialog && !dialog.open) {
      if (typeof dialog.showModal === 'function') dialog.showModal();
      else dialog.setAttribute('open', '');
    }
    (prompt ? fieldRef.current : danger ? cancelRef.current : confirmRef.current)?.focus();
    return () => {
      if (dialog?.open && typeof dialog.close === 'function') dialog.close();
      if (opener?.isConnected) opener.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const cancel = () => settle(request, request.kind === 'prompt' ? null : false);
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!prompt) return settle(request, true);
    const text = value.trim();
    const min = prompt.minLength ?? (prompt.required ? 1 : 0);
    if (text.length < min) {
      setError(min > 1 ? tr('Please enter at least {0} characters.', [min]) : tr('{0} is required.', [tr(prompt.label)]));
      fieldRef.current?.focus();
      return;
    }
    settle(request, text);
  };

  const Icon = danger ? AlertTriangle : prompt ? PencilLine : HelpCircle;
  const field = {
    ref: fieldRef,
    id: `${ids}-field`,
    value,
    placeholder: prompt?.placeholder,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': error ? `${ids}-error` : undefined,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
      setValue(e.target.value);
      if (error) setError('');
    },
    className:
      'mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-stitch-primary focus:outline-none focus:ring-2 focus:ring-stitch-primary/20',
  };

  return (
    <dialog
      ref={dialogRef}
      role="alertdialog"
      aria-modal="true"
      aria-labelledby={`${ids}-title`}
      aria-describedby={options.message ? `${ids}-message` : undefined}
      data-testid="app-dialog"
      onCancel={(e) => {
        e.preventDefault();
        cancel();
      }}
      onKeyDown={(e) => {
        // Pages behind close their own panels on Escape; this key press belongs to the dialog.
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          e.nativeEvent.stopPropagation();
          cancel();
        }
      }}
      className="m-auto w-[calc(100%-2rem)] max-w-md animate-fade-in-up rounded-2xl border border-slate-200 bg-white p-0 text-left text-slate-900 shadow-2xl backdrop:bg-stitch-primary/40"
    >
      <form onSubmit={submit} noValidate>
        <div className="flex items-start gap-4 px-5 pb-4 pt-5">
          <span
            className={cn(
              'flex h-10 w-10 shrink-0 items-center justify-center rounded-full',
              danger ? 'bg-red-50 text-red-600' : 'bg-stitch-gold-50 text-stitch-gold-700',
            )}
          >
            <Icon className="h-5 w-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id={`${ids}-title`} className="font-heading text-base font-bold leading-snug text-stitch-primary">
              {tr(options.title)}
            </h2>
            {options.message && (
              <div id={`${ids}-message`} className="mt-1.5 whitespace-pre-line break-words text-sm leading-relaxed text-slate-600">
                {tr(options.message)}
              </div>
            )}
            {prompt && (
              <div className="mt-3">
                <label htmlFor={`${ids}-field`} className="text-xs font-semibold text-slate-700">
                  {tr(prompt.label)}
                </label>
                {prompt.multiline === false ? <input type="text" {...field} /> : <textarea rows={3} {...field} />}
                {error && (
                  <p id={`${ids}-error`} role="alert" className="mt-1 text-xs font-medium text-red-700">
                    {tr(error)}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
        <div className="flex flex-col-reverse gap-2 rounded-b-2xl border-t border-slate-100 bg-slate-50 px-5 py-3 sm:flex-row sm:justify-end">
          <button
            ref={cancelRef}
            type="button"
            onClick={cancel}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-100"
          >
            {tr(options.cancelLabel) ?? tr('Cancel')}
          </button>
          <button
            ref={confirmRef}
            type="submit"
            className={cn(
              'rounded-lg px-4 py-2 text-sm font-semibold text-white',
              danger ? 'bg-red-700 hover:bg-red-800' : 'bg-stitch-primary hover:bg-stitch-primary-700',
            )}
          >
            {tr(options.confirmLabel) ?? (prompt ? tr('Save') : tr('Confirm'))}
          </button>
        </div>
      </form>
    </dialog>
  );
}
