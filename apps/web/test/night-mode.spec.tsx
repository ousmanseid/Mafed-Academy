import React, { act } from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss, { type AtRule, type Container, type Rule } from 'postcss';
import tailwind from 'tailwindcss';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NightChoice, NightMode, NightWhileWaiting, chooseScreenColours, readScreenColours } from '@/components/layout/night-mode';

const FILE = join(__dirname, '../src/app/(authenticated)/night.css');
let rules: Rule[] = [];
beforeAll(async () => {
  const { root } = await postcss([tailwind]).process(readFileSync(FILE, 'utf8'), { from: FILE });
  root!.walkRules((rule) => void rules.push(rule));
}, 60_000);

const media = (rule: Rule) => {
  const found: string[] = [];
  for (let at: Container | undefined = rule.parent as Container; at && at.type !== 'root'; at = at.parent as Container) if (at.type === 'atrule') found.push((at as AtRule).params);
  return found.join(' ');
};
const colourOf = (selector: string, prop: string) => rules.filter((r) => r.selector === selector).flatMap((r) => r.nodes).filter((n) => n.type === 'decl' && n.prop === prop).map((n) => (n as { value: string }).value).pop();
const light = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => (Math.max(light(a), light(b)) + 0.05) / (Math.min(light(a), light(b)) + 0.05);

describe('night colours', () => {
  it('wait for night mode and for a screen, so the day and every print stay as they are', () => {
    expect(rules.length).toBeGreaterThan(150);
    for (const rule of rules) {
      for (const selector of rule.selectors) expect(selector).toContain('html.dark');
      expect(media(rule), rule.selector).toContain('screen');
    }
  });

  it('leave the style file of the day alone, in whichever order the two are built', async () => {
    const DAY = join(__dirname, '../src/app/globals.css');
    const text = readFileSync(DAY, 'utf8');
    const build = async (first: string | null) => {
      const tool = postcss([tailwind]);
      if (first) await tool.process(readFileSync(first, 'utf8'), { from: first });
      return (await tool.process(text, { from: DAY })).css;
    };
    const alone = await build(null);
    expect(alone).toContain('.flex {');
    expect(alone).not.toContain('html.dark');
    expect(await build(FILE)).toBe(alone);
  }, 60_000);

  it('can be read on every panel', () => {
    const panels = ['white', 'slate-50', 'slate-100', 'stitch-surface', 'stitch-bg', 'amber-50', 'rose-50', 'red-50', 'emerald-50'].map((c) => colourOf(`html.dark .bg-${c}`, 'background-color')!);
    for (const name of ['slate-900', 'slate-700', 'slate-600', 'slate-500', 'stitch-primary', 'stitch-crimson', 'red-700', 'emerald-700', 'amber-800', 'stitch-gold-700']) {
      const text = colourOf(`html.dark .text-${name}`, 'color')!;
      for (const panel of panels) expect(contrast(text, panel), `${name} on ${panel}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast('#ffffff', colourOf('html.dark .bg-stitch-primary', 'background-color')!)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('choosing night mode', () => {
  let root: Root;
  let box: HTMLDivElement;
  let deviceIsDark = false;
  let tell: () => void = () => {};
  const dark = () => document.documentElement.classList.contains('dark');
  const forget = () => { document.cookie = 'mafed_screen=; path=/; max-age=0'; };
  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    forget();
    deviceIsDark = false;
    vi.stubGlobal('matchMedia', () => ({ get matches() { return deviceIsDark; }, addEventListener: (_: string, f: () => void) => { tell = f; }, removeEventListener: () => {} }));
    box = document.body.appendChild(document.createElement('div'));
    root = createRoot(box);
  });
  afterEach(async () => { await act(async () => root.render(null)); root.unmount(); box.remove(); forget(); vi.unstubAllGlobals(); });
  const press = (text: string) => act(async () => [...box.querySelectorAll('button')].find((b) => b.textContent!.includes(text))!.click());

  it('stays on day until somebody chooses, and remembers the choice', async () => {
    await act(async () => root.render(<><NightMode /><NightChoice /></>));
    expect(dark()).toBe(false);
    await press('Night');
    expect(dark()).toBe(true);
    expect(readScreenColours()).toBe('night');
    await press('Day');
    expect(dark()).toBe(false);
    expect(readScreenColours()).toBe('day');
  });

  it('follows the phone when asked to', async () => {
    chooseScreenColours('system');
    await act(async () => root.render(<NightMode />));
    expect(dark()).toBe(false);
    deviceIsDark = true;
    await act(async () => tell());
    expect(dark()).toBe(true);
  });

  it('is dark on the waiting screen for a family, and never for staff', async () => {
    chooseScreenColours('night');
    await act(async () => root.render(<NightWhileWaiting actors={['ACT-11', 'ACT-12']} />));
    const run = () => { document.documentElement.classList.remove('dark'); new Function(box.querySelector('script')!.textContent!)(); return dark(); };
    localStorage.setItem('mafed_user_session', JSON.stringify({ actorCode: 'ACT-08' }));
    expect(run()).toBe(false);
    localStorage.setItem('mafed_user_session', JSON.stringify({ actorCode: 'ACT-12' }));
    expect(run()).toBe(true);
    localStorage.clear();
    expect(run()).toBe(false);
  });

  it('brings the day back on pages without night colours', async () => {
    chooseScreenColours('night');
    await act(async () => root.render(<NightMode />));
    expect(dark()).toBe(true);
    await act(async () => root.render(null));
    expect(dark()).toBe(false);
  });
});
