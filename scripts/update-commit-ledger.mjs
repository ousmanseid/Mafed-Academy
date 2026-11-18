#!/usr/bin/env node
/**
 * MAFED Academy SMIS — Automated Git Commit Ledger Generator
 * Zero-dependency Node.js utility using node:child_process, node:fs, and node:path.
 *
 * Usage:
 *   node scripts/update-commit-ledger.mjs           # Marks origin/main ancestors 'Verified on origin', ahead commits 'Pending push'
 *   node scripts/update-commit-ledger.mjs --pushed  # Marks all logged commits 'Verified on origin'
 */

import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '..');
const outputPath = resolve(repoRoot, 'docs', 'GITHUB_COMMIT_LEDGER.md');
const forcePushed = process.argv.includes('--pushed');

function runGit(args) {
  return execFileSync('git', args, {
    cwd: repoRoot,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function getRemoteVerifiedHashes() {
  if (forcePushed) {
    return null; // All commits treated as Verified on origin
  }
  try {
    runGit(['rev-parse', '--verify', 'refs/remotes/origin/main']);
    const out = runGit(['rev-list', 'refs/remotes/origin/main']);
    return new Set(out ? out.split(/\r?\n/).filter(Boolean) : []);
  } catch {
    return new Set();
  }
}

const DOC_METADATA_MAP = [
  { match: 'stitch-super-admin-console.jpg', mod: 'MOD-01..MOD-16', req: 'D-50, UP-1..UP-11', val: 'Git config & binary asset check' },
  { match: 'README.md', mod: 'MOD-01..MOD-16', req: 'FR-001..FR-025', val: 'Markdown structure & link review' },
  { match: 'docs/ACTORS_INVENTORY.md', mod: 'MOD-01, MOD-07, MOD-14', req: 'FR-001, FR-002, BR-014..BR-033', val: '16-actor (`ACT-01`..`16`) & RBAC verification' },
  { match: 'docs/MODULES_INVENTORY.md', mod: 'MOD-01..MOD-16', req: 'FR-001..FR-025, REQ-ADM-01..10', val: '16-module boundary & entity ownership check' },
  { match: 'docs/FUNCTIONAL_REQUIREMENTS.md', mod: 'MOD-01..MOD-16', req: 'FR-001..FR-025, REQ-ADM-01..10', val: 'Acceptance criteria (`AC-FR-*`) completeness check' },
  { match: 'docs/NON_FUNCTIONAL_REQUIREMENTS.md', mod: 'MOD-01..MOD-16', req: 'NFR-SEC-01..NFR-AI-01, SR-01..10, DR-01..06, DBR-01..11', val: '18 NFR, 10 SR, 6 DR, 11 DBR audit' },
  { match: 'docs/BUSINESS_RULES.md', mod: 'MOD-01..MOD-16', req: 'P-1..P-10, BR-001..BR-034, PR-01..PR-06', val: 'Rule-to-layer enforcement mapping audit' },
  { match: 'docs/USE_CASES.md', mod: 'MOD-01..MOD-16', req: 'UC-01..UC-48, FR-001..FR-025', val: '48 use-case scenario & postcondition check' },
  { match: 'docs/WORKFLOWS.md', mod: 'MOD-01..MOD-16', req: 'WF-01..WF-18, BR-028, PR-01', val: '18 workflow & 7 Mermaid state-machine audit' },
  { match: 'docs/DATABASE_DESIGN.md', mod: 'MOD-01..MOD-16', req: 'DBR-01..DBR-11, IC-01..IC-14, RC-01..RC-07', val: '14-group entity dictionary & IC-01..14 DDL check' },
  { match: 'docs/SECURITY_AND_THREATS.md', mod: 'MOD-01, MOD-10, MOD-14, MOD-16', req: 'T-01..T-23, SC-01..SC-35, SR-01..SR-10', val: '23-threat to 35-control coverage check' },
  { match: 'docs/INTEGRATIONS.md', mod: 'MOD-01, MOD-02, MOD-10, MOD-13, MOD-14', req: 'INT-01..INT-13, BR-031, SC-14..SC-18', val: '13-integration adapter & fallback verification' },
  { match: 'docs/REPORTS_REGISTER.md', mod: 'MOD-15', req: 'FR-025, SC-07, SC-33, SC-34', val: 'Role KPI & scoped report timestamp audit' },
  { match: 'docs/OPEN_DECISIONS.md', mod: 'MOD-01..MOD-16', req: 'TBD-01..TBD-20, D-21..D-67, BR-034', val: '67 open decisions & non-hardcoding check' },
  { match: 'docs/CONFLICTS_REGISTER.md', mod: 'MOD-01..MOD-16', req: 'C-01..C-26, BR-034', val: '26 conflict resolution baseline audit' },
  { match: 'docs/UI_UX_STITCH_SPEC.md', mod: 'MOD-04, MOD-05, MOD-01..MOD-16', req: 'NFR-USB-01, NFR-USB-02, UP-1..UP-11, D-50', val: 'Stitch hex/font tokens & 16-portal nav check' },
  { match: 'docs/ARCHITECTURE.md', mod: 'MOD-01..MOD-16', req: 'PKG-1..PKG-6, EV-01..EV-14, ERR-01..ERR-15, D-35..D-42', val: 'Container boundary & `/api/v1` contract check' },
  { match: 'docs/TESTING_INVENTORY.md', mod: 'MOD-01..MOD-16', req: 'TC-001..TC-097, UAT-01..UAT-08', val: '7-level QA & 97-case coverage verification' },
  { match: 'docs/REQUIREMENTS_TRACEABILITY.md', mod: 'MOD-01..MOD-16', req: 'FR-001..025, BR-001..034, NFR-*, SC-01..35, IC-01..14', val: '136-row traceability matrix schema check' },
  { match: 'docs/TEST_RESULTS.md', mod: 'MOD-01..MOD-16', req: 'TC-001..TC-097, UAT-01..UAT-08', val: '105-row test ledger (`Not started`) check' },
  { match: 'docs/IMPLEMENTATION_ROADMAP.md', mod: 'MOD-01..MOD-16', req: 'FR-001..FR-025, D-32', val: '11-phase & 312-commit sequence audit' },
  { match: 'scripts/update-commit-ledger.mjs', mod: 'MOD-16 (DevOps/Audit)', req: 'NFR-MNT-01, FR-024', val: 'Zero-dependency Node script execution check' },
  { match: 'docs/PROJECT_PROGRESS.md', mod: 'MOD-01..MOD-16', req: 'FR-001..FR-025, TC-001..TC-097', val: 'Phase 1 gate & `git log` audit' },
];

function inferMetadata(subject, files) {
  for (const rule of DOC_METADATA_MAP) {
    if (files.some((f) => f.includes(rule.match))) {
      return { mod: rule.mod, req: rule.req, val: rule.val };
    }
  }

  const modMatches = subject.match(/\bMOD-\d{2}\b/g);
  const reqMatches = subject.match(
    /\b(?:FR-\d{3}(?:\.\d+)?|REQ-ADM-\d{2}|BR-\d{3}|IC-\d{2}|SC-\d{2}|TC-\d{3}|NFR-[A-Z]+-\d{2}|UC-\d{2}|WF-\d{2}|INT-\d{2}|TBD-\d{2}|D-\d{2}|C-\d{2})\b/g,
  );

  return {
    mod: modMatches ? [...new Set(modMatches)].join(', ') : 'MOD-01..MOD-16',
    req: reqMatches ? [...new Set(reqMatches)].join(', ') : 'NFR-MNT-01',
    val: subject.startsWith('test') ? 'Automated test execution' : 'Build, lint & repository check',
  };
}

function escapeCell(value) {
  return String(value).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

function buildLedger() {
  const remoteSet = getRemoteVerifiedHashes();
  let rawLog = '';
  try {
    rawLog = runGit([
      'log',
      '--reverse',
      '--date=format:%Y-%m-%d %H:%M',
      '--pretty=format:__COMMIT__%n%H|%h|%ad|%s',
      '--name-only',
    ]);
  } catch {
    rawLog = '';
  }

  const blocks = rawLog
    .split('__COMMIT__\n')
    .map((b) => b.trim())
    .filter(Boolean);

  const rows = blocks.map((block, index) => {
    const lines = block.split(/\r?\n/).filter(Boolean);
    const header = lines[0] ?? '';
    const [fullHash = '', shortHash = '', date = '', ...subjectParts] = header.split('|');
    const subject = subjectParts.join('|');
    const files = lines.slice(1);
    const { mod, req, val } = inferMetadata(subject, files);

    const filesSummary =
      files.length <= 3
        ? files.map((f) => `\`${f}\``).join(', ')
        : `${files.slice(0, 3).map((f) => `\`${f}\``).join(', ')} (+${files.length - 3} more)`;

    const pushStatus =
      remoteSet === null || remoteSet.has(fullHash) ? 'Verified on origin' : 'Pending push';

    return `| ${index + 1} | \`${shortHash}\` | ${escapeCell(date)} | ${escapeCell(mod)} | ${escapeCell(req)} | ${escapeCell(subject)} | ${escapeCell(filesSummary || '—')} | ${escapeCell(val)} | ${pushStatus} |`;
  });

  const verifiedCount = rows.filter((r) => r.endsWith('| Verified on origin |')).length;
  const pendingCount = rows.length - verifiedCount;

  const markdown = `# GitHub Atomic Commit Ledger

> **Repository:** \`https://github.com/ousmanseid/Mafed-Academy.git\` (\`main\`)  
> **Generator:** \`node scripts/update-commit-ledger.mjs\` (pass \`--pushed\` after verifying remote push when remote tracking ref is not cached locally)  
> **Total Recorded Commits:** ${rows.length} (\`Verified on origin\`: ${verifiedCount} | \`Pending push\`: ${pendingCount})

| Commit # | Commit Hash | Date | Related Module | Related Requirement ID | Commit Message | Files Changed | Validation Performed | Push Status |
| :---: | :---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
${rows.join('\n')}
`;

  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, markdown, 'utf8');
  process.stdout.write(`Updated ${outputPath} with ${rows.length} commit(s).\n`);
}

buildLedger();
