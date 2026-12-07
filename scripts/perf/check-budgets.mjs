#!/usr/bin/env node
// Compares a load-test result with performance budgets (and optionally a previous run).
//   node scripts/perf/check-budgets.mjs <result.json> [--budgets budgets.json] [--baseline previous.json]
// Exit code 1 when any budget FAILs; WARN (>= warnAt of the budget) does not fail the run.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export function evaluate(result, budgets, baseline = null) {
  const rows = [];
  const warnAt = budgets.warnAt ?? 0.8;
  const add = (check, actual, limit, unit = 'ms') => {
    if (actual === null || actual === undefined || limit === undefined) return;
    const status = actual > limit ? 'FAIL' : actual >= limit * warnAt ? 'WARN' : 'PASS';
    rows.push({ check, actual, limit, unit, status });
  };
  const g = budgets.global ?? {};
  add('login p95', result.login?.p95, g.loginP95Ms);
  add('login -> dashboard p95', result.loginToDashboard?.p95, g.loginToDashboardP95Ms);
  add('login -> dashboard p99', result.loginToDashboard?.p99, g.loginToDashboardP99Ms);
  add('navigation p95', result.navigation?.p95, g.navigationP95Ms);
  add('repeated navigation p95', result.repeatedNavigation?.p95, g.repeatedNavigationP95Ms);
  add('API p95', result.api?.p95, g.apiP95Ms);
  add('API p99', result.api?.p99, g.apiP99Ms);
  add('API error rate', result.api?.errorRate, g.maxErrorRate, 'ratio');
  if (g.minLoginSuccessRatio !== undefined && result.users) {
    const ratio = (result.login?.succeeded ?? 0) / result.users;
    rows.push({
      check: 'logins succeeded',
      actual: Math.round(ratio * 1000) / 1000,
      limit: g.minLoginSuccessRatio,
      unit: 'ratio (min)',
      status: ratio < g.minLoginSuccessRatio ? 'FAIL' : 'PASS',
    });
  }
  for (const [kind, w] of Object.entries(result.writes ?? {})) add(`${kind} p95`, w.p95, budgets.writes?.[kind]?.p95Ms);

  const def = budgets.defaultEndpoint ?? {};
  for (const e of result.endpoints ?? []) {
    const b = { ...def, ...(budgets.endpoints?.[e.ep] ?? {}) };
    if ((e.n ?? 0) >= (budgets.minSamples ?? 3)) add(`${e.ep} p95`, e.p95, b.p95Ms);
    add(`${e.ep} DB queries/request`, e.queriesMax, b.maxQueries, 'queries');
  }

  if (baseline) {
    const tol = budgets.regression ?? { ratio: 1.25, minDeltaMs: 50 };
    const prev = new Map((baseline.endpoints ?? []).map((e) => [e.ep, e]));
    for (const e of result.endpoints ?? []) {
      const p = prev.get(e.ep);
      if (!p || e.p95 === null || p.p95 === null || (e.n ?? 0) < (budgets.minSamples ?? 3)) continue;
      if (e.p95 > p.p95 * tol.ratio && e.p95 - p.p95 > tol.minDeltaMs) {
        rows.push({ check: `${e.ep} p95 vs baseline`, actual: e.p95, limit: Math.round(p.p95 * tol.ratio), unit: 'ms', status: 'FAIL' });
      }
      if (e.queriesMax !== null && p.queriesMax !== null && e.queriesMax > p.queriesMax) {
        rows.push({ check: `${e.ep} queries vs baseline`, actual: e.queriesMax, limit: p.queriesMax, unit: 'queries', status: 'FAIL' });
      }
    }
  }
  return rows;
}

function main() {
  const args = process.argv.slice(2);
  const resultPath = args.find((a) => !a.startsWith('--'));
  if (!resultPath) {
    console.error('usage: check-budgets.mjs <result.json> [--budgets file] [--baseline file]');
    process.exit(2);
  }
  const opt = (name) => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const here = dirname(fileURLToPath(import.meta.url));
  const budgets = JSON.parse(readFileSync(opt('--budgets') ?? join(here, 'budgets.json'), 'utf8'));
  const result = JSON.parse(readFileSync(resultPath, 'utf8'));
  const baseline = opt('--baseline') ? JSON.parse(readFileSync(opt('--baseline'), 'utf8')) : null;
  const rows = evaluate(result, budgets, baseline);
  const shown = args.includes('--all') ? rows : rows.filter((r) => r.status !== 'PASS');
  console.log(`Performance budget check: ${result.label} (${result.mode}, ${result.users} users, target ${result.target})`);
  for (const r of shown) console.log(`${r.status.padEnd(4)}  ${r.check}: ${r.actual} ${r.unit} (budget ${r.limit})`);
  const fails = rows.filter((r) => r.status === 'FAIL').length;
  const warns = rows.filter((r) => r.status === 'WARN').length;
  console.log(`${rows.length} checks: ${rows.length - fails - warns} pass, ${warns} warn, ${fails} fail`);
  process.exit(fails ? 1 : 0);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
