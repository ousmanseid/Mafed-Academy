import { afterEach, describe, expect, it } from 'vitest';
import { __resetToasts, subscribeToasts, toastResult, type ToastItem } from '../src/lib/toast';

function latest(): ToastItem | undefined {
  let items: ToastItem[] = [];
  const stop = subscribeToasts((next) => (items = next));
  stop();
  return items[items.length - 1];
}

describe('toastResult: a screen result message shown as a toast', () => {
  afterEach(() => __resetToasts());

  it('treats "Error: …" and failure wording as an error and drops the prefix', () => {
    toastResult('Error: Section assignment failed');
    expect(latest()).toMatchObject({ kind: 'error', title: 'Section assignment failed' });
    toastResult('Could not link guardian to student.');
    expect(latest()?.kind).toBe('error');
    toastResult('Credential delivery failed for abebe: SMTP');
    expect(latest()?.kind).toBe('error');
  });

  it('treats ordinary text as success, and an explicit ok wins', () => {
    toastResult('Updated guardian profile for Almaz.');
    expect(latest()).toMatchObject({ kind: 'success', title: 'Updated guardian profile for Almaz.' });
    toastResult('Imported 3 of 4', false);
    expect(latest()?.kind).toBe('error');
  });

  it('shows nothing for empty text', () => {
    expect(toastResult('')).toBeNull();
    expect(toastResult(null)).toBeNull();
    expect(latest()).toBeUndefined();
  });
});
