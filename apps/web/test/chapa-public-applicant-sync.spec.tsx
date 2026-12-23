import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('Public applicant Chapa payment tracking (no /login redirect)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.resetModules();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('never opens EventSource or redirects to /login on /admissions/apply, /admissions/status, or /payments/chapa/return', async () => {
    const eventSourceSpy = vi.fn();
    vi.stubGlobal('EventSource', eventSourceSpy);

    const replaceSpy = vi.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, pathname: '/admissions/apply', replace: replaceSpy },
    });

    const { subscribeRealtime } = await import('@/hooks/use-realtime-sync');
    const off1 = subscribeRealtime(() => {});
    off1();

    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, pathname: '/admissions/status', replace: replaceSpy },
    });
    const off2 = subscribeRealtime(() => {});
    off2();

    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, pathname: '/payments/chapa/return', replace: replaceSpy },
    });
    const off3 = subscribeRealtime(() => {});
    off3();

    expect(eventSourceSpy).not.toHaveBeenCalled();
    expect(replaceSpy).not.toHaveBeenCalled();
  });

  it('watchChapaPayment keeps polling until receiptNumber and workflowSynced are both true when useRealtime is false', async () => {
    const eventSourceSpy = vi.fn();
    vi.stubGlobal('EventSource', eventSourceSpy);

    const responses = [
      { status: 'Verified', verified: true, receiptNumber: null, workflowSynced: false },
      { status: 'Receipted', verified: true, receiptNumber: 'RCT-2026-000013', workflowSynced: false },
      { status: 'Receipted', verified: true, receiptNumber: 'RCT-2026-000013', workflowSynced: true },
    ];
    let i = 0;
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => responses[Math.min(i++, responses.length - 1)],
    }));
    vi.stubGlobal('fetch', fetchMock);

    const { watchChapaPayment } = await import('@/lib/chapa-checkout');
    const onStatus = vi.fn();
    const onStop = vi.fn();

    const stop = watchChapaPayment('/api/v1/finance/chapa/applications/APP-2026-0009/transactions/TX1', 'TX1', {
      useRealtime: false,
      onStatus,
      onStop,
    });

    await vi.advanceTimersByTimeAsync(4100); // poll 1 -> Verified, unsynced
    expect(onStop).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(2600); // poll 2 -> Receipted, workflowSynced=false
    expect(onStop).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(2600); // poll 3 -> Receipted, workflowSynced=true
    expect(onStatus).toHaveBeenCalledTimes(3);
    expect(onStop).toHaveBeenCalledWith('final');
    expect(eventSourceSpy).not.toHaveBeenCalled();
    stop();
  });
});
