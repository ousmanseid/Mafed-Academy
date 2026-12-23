import { plainMessage } from './display-text';

/**
 * The one notification pop-up system of the application (landing page, sign-in, every dashboard).
 *
 * - `toast.success / error / warning / info` show a message near the bottom-right of the screen.
 * - `toast.pending` shows a message that stays until it is updated (`toast.update`) or dismissed: use it for
 *   operations whose result the server has not confirmed yet, then turn it into a success or an error.
 * - `toast.promise` wraps a request: pending while it runs, success only when it resolved, error otherwise.
 *   A success toast is never shown before the server answered.
 *
 * It has no dependency on React state outside the <Toaster/> mounted once in the root layout.
 */

export type ToastKind = 'success' | 'error' | 'warning' | 'info' | 'pending';

export interface ToastOptions {
  /** Second line under the title. */
  description?: string;
  /** Milliseconds before it hides itself; 0 keeps it until dismissed. Defaults depend on the kind. */
  durationMs?: number;
  /** Re-using an id replaces the toast with that id instead of stacking a new one. */
  id?: string;
  action?: { label: string; onClick: () => void };
}

export interface ToastItem {
  id: string;
  kind: ToastKind;
  title: string;
  description?: string;
  durationMs: number;
  action?: { label: string; onClick: () => void };
  createdAt: number;
}

type Listener = (items: ToastItem[]) => void;

const DEFAULT_DURATION: Record<ToastKind, number> = {
  success: 4500,
  info: 5000,
  warning: 7000,
  // Errors stay long enough to read and act on (hover or focus pauses them); the user can always close them.
  error: 15000,
  pending: 0,
};

const MAX_VISIBLE = 5;
let items: ToastItem[] = [];
const listeners = new Set<Listener>();
let seq = 0;

function emit() {
  const snapshot = [...items];
  for (const l of [...listeners]) l(snapshot);
}

export function subscribeToasts(listener: Listener): () => void {
  listeners.add(listener);
  listener([...items]);
  return () => {
    listeners.delete(listener);
  };
}

function show(kind: ToastKind, title: string, opts: ToastOptions = {}): string {
  title = plainMessage(title);
  const description = opts.description && plainMessage(opts.description);
  // The same message again refreshes the one on screen instead of stacking a copy.
  const same = items.find((t) => t.kind === kind && t.title === title && t.description === description && !t.action);
  const id = opts.id ?? same?.id ?? `t${Date.now().toString(36)}${(seq++).toString(36)}`;
  const item: ToastItem = {
    id,
    kind,
    title,
    description,
    durationMs: opts.durationMs ?? DEFAULT_DURATION[kind],
    action: opts.action,
    createdAt: Date.now(),
  };
  const existing = items.findIndex((t) => t.id === id);
  if (existing >= 0) items = items.map((t, i) => (i === existing ? item : t));
  else items = [...items, item].slice(-MAX_VISIBLE);
  emit();
  return id;
}

export function dismissToast(id: string) {
  const next = items.filter((t) => t.id !== id);
  if (next.length === items.length) return;
  items = next;
  emit();
}

function errorText(err: unknown, fallback: string): string {
  const e = err as any;
  return (e?.error?.message || e?.message || (typeof e === 'string' ? e : '') || fallback).toString();
}

export const toast = {
  success: (title: string, opts?: ToastOptions) => show('success', title, opts),
  error: (title: string, opts?: ToastOptions) => show('error', title, opts),
  warning: (title: string, opts?: ToastOptions) => show('warning', title, opts),
  info: (title: string, opts?: ToastOptions) => show('info', title, opts),
  pending: (title: string, opts?: ToastOptions) => show('pending', title, opts),
  /** Changes an existing toast (usually a pending one) into another kind. */
  update: (id: string, kind: ToastKind, title: string, opts: Omit<ToastOptions, 'id'> = {}) => show(kind, title, { ...opts, id }),
  dismiss: dismissToast,
  async promise<T>(
    work: Promise<T>,
    msgs: { pending: string; success: string | ((v: T) => string); error?: string | ((e: unknown) => string) },
  ): Promise<T> {
    const id = show('pending', msgs.pending);
    try {
      const v = await work;
      show('success', typeof msgs.success === 'function' ? msgs.success(v) : msgs.success, { id });
      return v;
    } catch (e) {
      const text = typeof msgs.error === 'function' ? msgs.error(e) : errorText(e, msgs.error ?? 'The operation failed.');
      show('error', text, { id });
      throw e;
    }
  },
};

const FAILURE_TEXT = /^(error|failed|failure|could not|cannot|can't|unable|not allowed|denied|invalid|please (provide|select|enter|choose))\b|^[^.]{0,40}\b(failed|error)\b/i;

/**
 * Shows a screen's result message as a toast (the one place results appear, bottom-right). For screens that used
 * to put the text in a banner: `ok` decides the kind; without it, text such as "Error: …" or "Failed to …" is an
 * error and anything else a success. A leading "Error:" is dropped from the title. Empty text shows nothing.
 */
export function toastResult(text: string | null | undefined, ok?: boolean, opts?: ToastOptions): string | null {
  const raw = (text ?? '').toString().trim();
  if (!raw) return null;
  const failed = ok === undefined ? FAILURE_TEXT.test(raw) : !ok;
  const title = raw.replace(/^error:\s*/i, '');
  return failed ? show('error', title, opts) : show('success', title, opts);
}

/** For tests. */
export function __resetToasts() {
  items = [];
  emit();
}
