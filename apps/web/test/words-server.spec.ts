import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import om from '@/lib/languages/om.json';

let readWords: typeof import('@/lib/server/words').readWords;
const api = vi.fn();
const gives = (corrections: unknown) => api.mockResolvedValue(new Response(JSON.stringify({ corrections })));
beforeEach(async () => {
  vi.useFakeTimers();
  vi.resetModules();
  api.mockReset();
  vi.stubGlobal('fetch', api);
  ({ readWords } = await import('@/lib/server/words'));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

it('asks for the corrections once a minute and shows a new one by then', async () => {
  gives({});
  expect((await readWords('om'))!.Results).toBe(om.Results);
  gives({ Results: 'Qabxii' });
  expect((await readWords('om'))!.Results).toBe(om.Results);
  expect(api).toHaveBeenCalledTimes(1);
  vi.advanceTimersByTime(61_000);
  expect((await readWords('om'))!.Results).toBe('Qabxii');
});

it('keeps working with the words it has when the API does not answer', async () => {
  api.mockRejectedValue(new Error('offline'));
  expect((await readWords('om'))!.Results).toBe(om.Results);
  vi.advanceTimersByTime(11_000);
  gives({ Results: 'Qabxii' });
  expect((await readWords('om'))!.Results).toBe('Qabxii');
  vi.advanceTimersByTime(61_000);
  api.mockRejectedValue(new Error('offline'));
  expect((await readWords('om'))!.Results).toBe('Qabxii');
});

it('asks nothing for English', async () => {
  expect(await readWords('en')).toBeNull();
  expect(api).not.toHaveBeenCalled();
});
