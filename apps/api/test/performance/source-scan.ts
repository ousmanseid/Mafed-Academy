import fs from 'node:fs';
import path from 'node:path';

/** Static scanners for query patterns that make pages slower as data grows. */

function walk(dir: string, files: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, files);
    else if (p.endsWith('.ts') && !p.endsWith('.d.ts')) files.push(p);
  }
  return files;
}

function closingParen(src: string, openIdx: number): number {
  let depth = 0;
  for (let i = openIdx; i < src.length; i++) {
    if (src[i] === '(') depth++;
    else if (src[i] === ')' && --depth === 0) return i;
  }
  return src.length;
}

function closingBrace(src: string, openIdx: number): number {
  let depth = 0;
  for (let i = openIdx; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}' && --depth === 0) return i;
  }
  return src.length;
}

const rel = (root: string, f: string) => path.relative(root, f).split(path.sep).join('/');

/**
 * `findMany(...)` calls with no `take:`. Many are naturally bounded by their `where` (one section,
 * one student); others load whole tables and slow down every year. Counted per file.
 */
export function countUnboundedFindMany(srcRoot: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const f of walk(srcRoot)) {
    const s = fs.readFileSync(f, 'utf8');
    const re = /\.findMany\(/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(s))) {
      const call = s.slice(m.index, closingParen(s, m.index + m[0].length - 1) + 1);
      if (!/\btake\s*:/.test(call)) out[rel(srcRoot, f)] = (out[rel(srcRoot, f)] ?? 0) + 1;
    }
  }
  return out;
}

/** Awaited Prisma calls inside loop bodies (N+1 candidates). Counted per file. */
export function countDbAwaitsInLoops(srcRoot: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const f of walk(srcRoot)) {
    const s = fs.readFileSync(f, 'utf8');
    const re = /\bfor\s*(?:await\s*)?\(|\.forEach\(|\bwhile\s*\(/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(s))) {
      const open = s.indexOf('{', m.index);
      if (open < 0) continue;
      const body = s.slice(open, closingBrace(s, open));
      const hits = body.match(/await\s+(?:this\.)?(?:prisma|tx|db)\.\w+\.\w+\(/g);
      if (hits) out[rel(srcRoot, f)] = (out[rel(srcRoot, f)] ?? 0) + hits.length;
    }
  }
  return out;
}

export interface RatchetResult {
  increased: Array<{ file: string; baseline: number; now: number }>;
  decreased: Array<{ file: string; baseline: number; now: number }>;
}

export function compareToBaseline(current: Record<string, number>, baseline: Record<string, number>): RatchetResult {
  const increased: RatchetResult['increased'] = [];
  const decreased: RatchetResult['decreased'] = [];
  for (const [file, now] of Object.entries(current)) {
    const base = baseline[file] ?? 0;
    if (now > base) increased.push({ file, baseline: base, now });
    else if (now < base) decreased.push({ file, baseline: base, now });
  }
  for (const [file, base] of Object.entries(baseline)) {
    if (!(file in current) && base > 0) decreased.push({ file, baseline: base, now: 0 });
  }
  return { increased, decreased };
}
