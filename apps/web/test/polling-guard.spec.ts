import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Prevents polling regressions: every timer that hits the network must run at most every 30 s and
 * skip hidden tabs. With 60 users, a 5 s poll on one dashboard is 12 requests/s on its own.
 */
const SRC = path.resolve(__dirname, '../src');
const MIN_NETWORK_POLL_MS = 30_000;
const NETWORKY = /\bfetch\s*\(|\bfetch[A-Z]\w*\(|\bload[A-Z]\w*\(|\brefresh\w*\(|\bsync\w*\(|\bpoll\w*\(|revalidate/;

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(p)) out.push(p);
  }
  return out;
}

export interface TimerFinding {
  file: string;
  line: number;
  delayMs: number | null;
  networky: boolean;
  checksVisibility: boolean;
}

export function findIntervalTimers(src: string, file = 'inline.ts'): TimerFinding[] {
  const findings: TimerFinding[] = [];
  const re = /\bsetInterval\s*\(/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    let depth = 0;
    let end = m.index + m[0].length - 1;
    for (; end < src.length; end++) {
      if (src[end] === '(') depth++;
      else if (src[end] === ')' && --depth === 0) break;
    }
    const call = src.slice(m.index, end + 1);
    const delay = call.match(/,\s*([\d_]+)\s*\)\s*$/);
    const delayMs = delay ? Number(delay[1]!.replace(/_/g, '')) : null;
    findings.push({
      file,
      line: src.slice(0, m.index).split('\n').length,
      delayMs,
      networky: NETWORKY.test(call),
      checksVisibility: /visibilityState|document\.hidden/.test(call),
    });
  }
  return findings;
}

describe('network polling guard', () => {
  it('detector classifies timers', () => {
    const [poll] = findIntervalTimers('setInterval(() => { void fetchProfile(); }, 5000)');
    expect(poll).toMatchObject({ delayMs: 5000, networky: true, checksVisibility: false });
    const [clock] = findIntervalTimers('setInterval(updateTime, 60000)');
    expect(clock).toMatchObject({ delayMs: 60000, networky: false });
  });

  it('no network timer runs more often than every 30 s or keeps polling in hidden tabs', () => {
    const violations = walk(SRC)
      .flatMap((f) => findIntervalTimers(fs.readFileSync(f, 'utf8'), path.relative(SRC, f).split(path.sep).join('/')))
      .filter((t) => t.networky && (t.delayMs === null || t.delayMs < MIN_NETWORK_POLL_MS || !t.checksVisibility))
      .map((t) => `${t.file}:${t.line} every ${t.delayMs ?? '?'} ms, visibility check: ${t.checksVisibility}`);
    expect(
      violations,
      `Polling timers must use a literal delay >= ${MIN_NETWORK_POLL_MS} ms and skip hidden tabs (document.visibilityState). Prefer the realtime SSE stream.`,
    ).toEqual([]);
  });
});
