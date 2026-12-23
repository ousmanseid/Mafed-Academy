#!/usr/bin/env node
// MAFED SMIS performance harness.
//
//   PERF_MODE=actors  every actor in turn: login -> dashboard complete -> navigate all pages, R rounds
//   PERF_MODE=load    N concurrent virtual users (realistic role mix) for a ramp + steady period
//
// Env:
//   PERF_API_BASE     API origin (default http://127.0.0.1:4000); local or *staging/dev/test* hosts only
//   PERF_PASSWORD     password of the synthetic perf accounts (required; never hard-coded)
//   PERF_USERS        load mode: concurrent users (default 30)
//   PERF_RAMP_SEC / PERF_STEADY_SEC   load mode timings (default 20 / 60)
//   PERF_ROUNDS       actors mode: navigation rounds per actor (default 5)
//   PERF_WRITES=1     load mode: concurrent application submissions + parent payment initiations
//   PERF_REPORTS=1    load mode: concurrent executive-overview reports + board-pack generation
//   PERF_THINK_SCALE  load mode: multiplies the 5-15 s user think time (default 1; 0.1 = stress test)
//   PERF_SAMEIP=1     send no X-Forwarded-For (all users from one address, as behind a school NAT)
//   PERF_LABEL        output name (default <mode>-<users>)
//   PERF_OUT_DIR      output directory (default scripts/perf/results)
//
// Output: JSON summary with P50/P95/P99 per phase and per endpoint (incl. DB queries per request from
// the API's Server-Timing header). Check it against budgets with scripts/perf/check-budgets.mjs.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ACTORS, LAYOUT, userMix } from './actors.mjs';
import { assertSafeTarget, endpointTemplate, parseServerTiming, stats } from './lib.mjs';

const env = process.env;
const BASE = (env.PERF_API_BASE || 'http://127.0.0.1:4000').replace(/\/+$/, '');
const MODE = process.argv.find((a) => a.startsWith('--mode='))?.slice(7) || env.PERF_MODE || 'load';
const PW = env.PERF_PASSWORD;
const USERS = Number(env.PERF_USERS || 30);
const RAMP = Number(env.PERF_RAMP_SEC || 20) * 1000;
const STEADY = Number(env.PERF_STEADY_SEC || 60) * 1000;
const ROUNDS = Number(env.PERF_ROUNDS || 5);
const WRITES = env.PERF_WRITES === '1';
const REPORTS = env.PERF_REPORTS === '1';
const SAMEIP = env.PERF_SAMEIP === '1';
const THINK = Number(env.PERF_THINK_SCALE || 1);
const LABEL = env.PERF_LABEL || `${MODE}-${MODE === 'load' ? USERS : 'all'}`;
const OUT_DIR = env.PERF_OUT_DIR || join(dirname(fileURLToPath(import.meta.url)), 'results');
const EXCLUDED_ACTORS = new Set(
  (env.PERF_EXCLUDE || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
);
const activeActorEntries = Object.entries(ACTORS).filter(([actor]) => !EXCLUDED_ACTORS.has(actor));

if (!PW) {
  console.error('PERF_PASSWORD is required (password of the synthetic perf accounts).');
  process.exit(2);
}
assertSafeTarget(BASE, { writes: WRITES || REPORTS });

const CSRF = `perf${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
const t0 = Date.now();
const requests = []; // { actor, ep, st, ms, queries, dbMs, at, phase }
const logins = []; // { actor, st, ms }
const dashboards = []; // { actor, ms, loginMs }
const pageViews = []; // { actor, ms, at, repeat }
const writes = []; // { kind, st, ms }

const headers = (vu, extra = {}) => ({
  cookie: [vu?.cookie, `XSRF-TOKEN=${CSRF}`].filter(Boolean).join('; '),
  'x-csrf-token': CSRF,
  ...(SAMEIP || !vu?.xff ? {} : { 'x-forwarded-for': vu.xff }),
  ...extra,
});

async function call(vu, method, path, body, phase = 'page') {
  const s = performance.now();
  let st;
  let timing = null;
  let text = '';
  try {
    const r = await fetch(BASE + path, {
      method,
      headers: headers(vu, body ? { 'content-type': 'application/json' } : {}),
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(60_000),
    });
    text = await r.text();
    st = r.status;
    timing = parseServerTiming(r.headers.get('server-timing'));
    if (method === 'POST' && path.endsWith('/auth/login') && r.ok) {
      vu.cookie = r.headers
        .getSetCookie()
        .map((c) => c.split(';')[0])
        .filter((c) => !c.startsWith('XSRF-TOKEN='))
        .join('; ');
    }
  } catch (e) {
    st = e?.name === 'TimeoutError' ? 'timeout' : 'neterr';
  }
  const ms = performance.now() - s;
  requests.push({
    actor: vu?.actor ?? 'anonymous',
    ep: `${method} ${endpointTemplate(path)}`,
    st,
    ms,
    queries: timing?.queries ?? null,
    dbMs: timing?.dbMs ?? null,
    at: Date.now() - t0,
    phase,
  });
  return { st, ms, text };
}

async function login(vu) {
  for (let attempt = 0; attempt < 5 && !vu.cookie; attempt++) {
    const r = await call(vu, 'POST', '/api/v1/auth/login', { identifier: vu.user, password: PW }, 'login');
    logins.push({ actor: vu.actor, st: r.st, ms: r.ms });
    if (r.st === 200 && vu.cookie) return true;
    await new Promise((x) => setTimeout(x, r.st === 429 ? 8000 : 1000));
  }
  return Boolean(vu.cookie);
}

async function page(vu, eps, { repeat = false } = {}) {
  const s = performance.now();
  const at = Date.now() - t0;
  const results = await Promise.all(eps.map((e) => call(vu, 'GET', e, undefined, repeat ? 'repeat' : 'page')));
  const ms = performance.now() - s;
  pageViews.push({ actor: vu.actor, ms, at, repeat });
  return results;
}

/** login click -> dashboard data complete (layout requests + the dashboard's own data). */
async function loginAndDashboard(vu) {
  const s = performance.now();
  if (!(await login(vu))) return null;
  const loginMs = performance.now() - s;
  const res = await page(vu, [...LAYOUT, ...ACTORS[vu.actor].pages[0]]);
  dashboards.push({ actor: vu.actor, ms: performance.now() - s, loginMs });
  return res;
}

const TINY_PDF = `data:application/pdf;base64,${Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n').toString('base64')}`;

async function writeScenario(vu, kind, idx) {
  if (kind === 'application') {
    const s = performance.now();
    const r = await call(
      { actor: 'ACT-13', xff: vu.xff },
      'POST',
      '/api/v1/admissions/applications',
      {
        studentName: `Perf Applicant ${idx}`,
        email: `perf.applicant.${t0}.${idx}@perf.local`,
        phone: `+2519${String(10000000 + idx).slice(-8)}`,
        gradeLevel: 'Grade 9',
        pathway: 'New',
        residentialAddress: 'Addis Ababa',
        fileDataUrl: TINY_PDF,
        documentName: 'Grade8_Ministry_Result.pdf',
      },
      'write',
    );
    writes.push({ kind, st: r.st, ms: performance.now() - s, error: r.st >= 400 ? r.text.slice(0, 160) : undefined });
  } else if (kind === 'payment') {
    const portal = await call(vu, 'GET', '/api/v1/parents/portal', undefined, 'write');
    const studentId = portal.text.match(/"studentId"\s*:\s*"([0-9a-f-]{36})"/)?.[1];
    if (!studentId) {
      writes.push({ kind, st: 'no-student', ms: 0 });
      return;
    }
    const r = await call(vu, 'POST', '/api/v1/finance/payments/initiate', { studentId, provider: 'bank_transfer', amountEtb: 3000 }, 'write');
    writes.push({ kind, st: r.st, ms: r.ms, error: r.st >= 400 ? r.text.slice(0, 160) : undefined });
  } else if (kind === 'report') {
    const r = await call(vu, 'GET', '/api/v1/reports/executive-overview', undefined, 'write');
    writes.push({ kind, st: r.st, ms: r.ms });
  } else if (kind === 'board-pack') {
    const r = await call(vu, 'POST', '/api/v1/reports/board-pack', { quarterLabel: `Perf ${idx}` }, 'write');
    writes.push({ kind, st: r.st, ms: r.ms, error: r.st >= 400 ? r.text.slice(0, 160) : undefined });
  }
}

let seed = 12345;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;

async function runActorsMode() {
  for (const [actor, def] of activeActorEntries) {
    const vu = { actor, user: def.user, xff: `10.200.0.${activeActorEntries.findIndex(([k]) => k === actor) + 1}` };
    const first = await loginAndDashboard(vu);
    if (!first) continue;
    for (let round = 0; round < ROUNDS; round++) {
      for (let i = 1; i <= def.pages.length; i++) {
        const eps = ['/api/v1/auth/me', ...def.pages[i % def.pages.length]];
        await page(vu, eps, { repeat: round > 0 });
      }
    }
  }
}

async function runLoadMode() {
  const vus = userMix(USERS)
    .filter((v) => !EXCLUDED_ACTORS.has(v.actor))
    .map((v, idx) => ({ ...v, xff: `10.${(idx >> 16) & 255}.${(idx >> 8) & 255}.${(idx & 255) + 1}` }));
  runLoadMode.count = vus.length;
  const end = t0 + RAMP + STEADY;
  const tasks = vus.map(async (vu, idx) => {
    await new Promise((x) => setTimeout(x, (RAMP * idx) / Math.max(1, vus.length)));
    if (!(await loginAndDashboard(vu))) return;
    const pages = ACTORS[vu.actor].pages;
    let n = 1;
    while (Date.now() < end) {
      await new Promise((x) => setTimeout(x, (5000 + rnd() * 10000) * THINK));
      if (Date.now() >= end) break;
      if (WRITES && vu.actor === 'ACT-12' && rnd() < 0.25) await writeScenario(vu, 'payment', n);
      else if (REPORTS && ['ACT-03', 'ACT-15', 'ACT-02'].includes(vu.actor) && rnd() < 0.5)
        // Board packs: only ACT-03 / ACT-15 (and ACT-01) may generate them; the Principal reads reports.
        await writeScenario(vu, vu.actor !== 'ACT-02' && rnd() < 0.2 ? 'board-pack' : 'report', n);
      else await page(vu, ['/api/v1/auth/me', ...pages[n++ % pages.length]], { repeat: n > pages.length });
    }
  });
  if (WRITES) {
    // Anonymous applicants: one submission every ~3 s during steady state, from distinct addresses.
    tasks.push(
      (async () => {
        await new Promise((x) => setTimeout(x, RAMP));
        let i = 0;
        const inflight = [];
        while (Date.now() < end) {
          inflight.push(writeScenario({ xff: `10.250.${(i >> 8) & 255}.${(i & 255) + 1}` }, 'application', i++));
          await new Promise((x) => setTimeout(x, 3000));
        }
        await Promise.all(inflight);
      })(),
    );
  }
  await Promise.all(tasks);
}

if (MODE === 'actors') await runActorsMode();
else await runLoadMode();

// ---------- summary ----------
const ok = (r) => r.st === 200 || r.st === 201 || r.st === 204;
const steadyReqs = requests.filter((r) => MODE === 'actors' || r.at >= RAMP);
const byStatus = (xs) => xs.reduce((a, r) => ((a[r.st] = (a[r.st] || 0) + 1), a), {});
const perEndpoint = {};
for (const r of steadyReqs) (perEndpoint[r.ep] ||= []).push(r);
const endpoints = Object.entries(perEndpoint)
  .map(([ep, xs]) => ({
    ep,
    ...stats(xs.map((x) => x.ms)),
    errors: xs.filter((x) => !ok(x)).length,
    queriesP95: stats(xs.map((x) => x.queries).filter((q) => q !== null)).p95,
    queriesMax: stats(xs.map((x) => x.queries).filter((q) => q !== null)).max,
    dbMsP95: stats(xs.map((x) => x.dbMs).filter((q) => q !== null)).p95,
  }))
  .sort((a, b) => (b.p95 ?? 0) - (a.p95 ?? 0));
const perActor = {};
for (const d of dashboards) (perActor[d.actor] ||= { dashboards: [], logins: [], pages: [] }).dashboards.push(d.ms);
for (const l of logins) (perActor[l.actor] ||= { dashboards: [], logins: [], pages: [] }).logins.push(l.ms);
for (const p of pageViews) (perActor[p.actor] ||= { dashboards: [], logins: [], pages: [] }).pages.push(p.ms);
const r1 = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v) : v]));
const summary = {
  label: LABEL,
  mode: MODE,
  target: new URL(BASE).host,
  startedAt: new Date(t0).toISOString(),
  users: MODE === 'load' ? (runLoadMode.count ?? USERS) : activeActorEntries.length,
  thinkScale: MODE === 'load' ? THINK : null,
  sameIp: SAMEIP,
  rampSec: RAMP / 1000,
  steadySec: STEADY / 1000,
  login: { ...r1(stats(logins.map((l) => l.ms))), byStatus: byStatus(logins), succeeded: dashboards.length },
  loginToDashboard: r1(stats(dashboards.map((d) => d.ms))),
  navigation: r1(stats(pageViews.filter((p) => !p.repeat && (MODE === 'actors' || p.at >= RAMP)).map((p) => p.ms))),
  repeatedNavigation: r1(stats(pageViews.filter((p) => p.repeat).map((p) => p.ms))),
  api: {
    ...r1(stats(steadyReqs.map((r) => r.ms))),
    rps: MODE === 'load' ? Math.round((steadyReqs.length / (STEADY / 1000)) * 100) / 100 : null,
    byStatus: byStatus(steadyReqs),
    errorRate: steadyReqs.length ? Math.round((steadyReqs.filter((r) => !ok(r)).length / steadyReqs.length) * 10000) / 10000 : 0,
  },
  writes: Object.fromEntries(
    Object.entries(writes.reduce((a, w) => ((a[w.kind] ||= []).push(w), a), {})).map(([k, xs]) => [
      k,
      { ...r1(stats(xs.map((x) => x.ms))), byStatus: byStatus(xs), sampleError: xs.find((x) => x.error)?.error },
    ]),
  ),
  actors: Object.fromEntries(
    Object.entries(perActor).map(([a, v]) => [
      a,
      { login: r1(stats(v.logins)), loginToDashboard: r1(stats(v.dashboards)), navigation: r1(stats(v.pages)) },
    ]),
  ),
  endpoints: endpoints.map(r1),
  // 5-second buckets over the whole run: shows when errors start and how fast service recovers.
  timeline: Object.entries(
    requests.reduce((a, r) => ((a[Math.floor(r.at / 5000) * 5] ||= []).push(r), a), {}),
  ).map(([sec, xs]) => ({
    sec: Number(sec),
    requests: xs.length,
    errors: xs.filter((x) => !ok(x)).length,
    p95: Math.round(stats(xs.map((x) => x.ms)).p95 ?? 0),
  })),
};
mkdirSync(OUT_DIR, { recursive: true });
const file = join(OUT_DIR, `${LABEL}.json`);
writeFileSync(file, JSON.stringify(summary, null, 2));
console.log(
  JSON.stringify({
    label: LABEL,
    login: summary.login,
    loginToDashboard: summary.loginToDashboard,
    navigation: summary.navigation,
    api: summary.api,
    writes: summary.writes,
    slowest: summary.endpoints.slice(0, 5).map((e) => `${e.ep} p95=${e.p95} q=${e.queriesMax}`),
  }),
);
console.error(`wrote ${file}`);
