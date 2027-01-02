import type { Config } from 'tailwindcss';
import plugin from 'tailwindcss/plugin';

/**
 * Night mode (src/app/(authenticated)/night.css): the same class names with other colours, all of them behind
 * `html.dark`. The day colours are not touched. A colour is chosen by its job: a light fill becomes a dark panel, dark
 * writing becomes light, and what was made for a navy background already (slate-100 to 400, white) stays.
 */
type Shades = Record<string, string>;
type Palette = Record<string, string | Shades>;

const PAGE = '#0b1120';
const PANEL = '#141d33';
const RAISED = '#1b2642';
const LINE = '#2b3959';
const BUTTON = '#2f4792';
const BUTTON_HOVER = '#3a56ab';
const NAVY_TEXT = '#b9c8f5';
const GOLD_TEXT = '#dfb478';

const mix = (colour: string, share: number, under = PANEL) =>
  `#${[1, 3, 5].map((i) => Math.round(parseInt(colour.slice(i, i + 2), 16) * share + parseInt(under.slice(i, i + 2), 16) * (1 - share)).toString(16).padStart(2, '0')).join('')}`;

// Tailwind's own shades of the hues the pages use: 300 to write with, 500 to tint with, 400 and above 500 as they are.
const HUES: Record<string, { 300: string; 500: string }> = {
  red: { 300: '#fca5a5', 500: '#ef4444' }, rose: { 300: '#fda4af', 500: '#f43f5e' }, orange: { 300: '#fdba74', 500: '#f97316' },
  amber: { 300: '#fcd34d', 500: '#f59e0b' }, yellow: { 300: '#fde047', 500: '#eab308' }, green: { 300: '#86efac', 500: '#22c55e' },
  emerald: { 300: '#6ee7b7', 500: '#10b981' }, teal: { 300: '#5eead4', 500: '#14b8a6' }, cyan: { 300: '#67e8f9', 500: '#06b6d4' },
  sky: { 300: '#7dd3fc', 500: '#0ea5e9' }, blue: { 300: '#93c5fd', 500: '#3b82f6' }, indigo: { 300: '#a5b4fc', 500: '#6366f1' },
  violet: { 300: '#c4b5fd', 500: '#8b5cf6' }, purple: { 300: '#d8b4fe', 500: '#a855f7' }, pink: { 300: '#f9a8d4', 500: '#ec4899' },
};
const hues = (shades: (hue: { 300: string; 500: string }) => Shades): Palette =>
  Object.fromEntries(Object.entries(HUES).map(([name, hue]) => [name, shades(hue)]));
const all = (keys: number[], colour: string): Shades => Object.fromEntries(keys.map((key) => [key, colour]));

const fills: Palette = {
  ...hues((h) => ({ 50: mix(h[500], 0.13), 100: mix(h[500], 0.24), 200: mix(h[500], 0.36) })),
  white: PANEL,
  slate: { 50: RAISED, 100: '#22304f', 200: LINE, 300: '#3d4e73' },
  stitch: {
    bg: PAGE,
    surface: { DEFAULT: RAISED, card: PANEL, muted: RAISED, elevated: PANEL } as unknown as string,
    primary: { DEFAULT: BUTTON, 50: RAISED, 100: '#22304f', 200: LINE, 600: BUTTON_HOVER, 700: BUTTON_HOVER, 800: BUTTON, 900: '#263a78' } as unknown as string,
    crimson: { DEFAULT: '#7a0e27', 50: mix('#ce536e', 0.15) } as unknown as string,
    gold: { 50: mix('#b07d4f', 0.14), 100: mix('#b07d4f', 0.26) } as unknown as string,
  },
};
const writing: Palette = {
  ...hues((h) => all([600, 700, 800, 900, 950], h[300])),
  slate: { 400: '#8a99b3', 500: '#9caac2', 600: '#b4c0d4', 700: '#cbd5e1', 800: '#e2e8f0', 900: '#f1f5f9', 950: '#f8fafc' },
  stitch: {
    primary: { DEFAULT: NAVY_TEXT, 600: NAVY_TEXT, 700: NAVY_TEXT, 800: NAVY_TEXT, 900: NAVY_TEXT } as unknown as string,
    crimson: { DEFAULT: '#f0a3b3', 600: '#f0a3b3', 700: '#f0a3b3' } as unknown as string,
    gold: { DEFAULT: GOLD_TEXT, 600: GOLD_TEXT, 700: GOLD_TEXT, 800: GOLD_TEXT } as unknown as string,
    slate: { DEFAULT: '#e2e8f0', dark: '#f1f5f9', body: '#cbd5e1', muted: '#9caac2', light: '#8a99b3' } as unknown as string,
  },
};
const lines: Palette = {
  ...hues((h) => ({ 100: mix(h[500], 0.3), 200: mix(h[500], 0.42), 300: mix(h[500], 0.58) })),
  slate: { 50: '#202c48', 100: '#25324f', 200: LINE, 300: '#40527a', 400: '#5a6d96', 800: '#8a99b3' },
  stitch: {
    border: { DEFAULT: LINE, strong: '#40527a', navy: '#6f8be0', accent: '#a52a45' } as unknown as string,
    primary: { DEFAULT: '#7f9cf0', 100: LINE, 200: '#3a4d7d', 300: '#5a6d96' } as unknown as string,
  },
};

/** Colours written as a value in the class name. What is not here keeps its day colour at night, on purpose. */
export const WRITTEN_COLOURS: Record<'bg' | 'text' | 'border', Record<string, string>> = {
  bg: {
    '#07102E': '#0a1226', '#0B1843': BUTTON, '#162A63': BUTTON, '#122359': BUTTON_HOVER, '#16275f': BUTTON_HOVER,
    '#540518': '#7a0e27', '#6e0821': '#93173a', '#F2F4FA': RAISED, '#F3F5F9': PAGE, '#e8f1fc': mix('#3b82f6', 0.16), '#f8efe6': mix('#b07d4f', 0.2),
  },
  text: {
    '#0B1843': NAVY_TEXT, '#162A63': NAVY_TEXT, '#1b5296': '#93c5fd', '#540518': '#f0a3b3', '#7d5228': GOLD_TEXT, '#8A5F38': GOLD_TEXT,
  },
  border: { '#0B1843': '#7f9cf0', '#162A63': '#7f9cf0', '#D4DCF0': LINE },
};
const PROPERTY = { bg: 'background-color', text: 'color', border: 'border-color' } as const;

const config: Config = {
  darkMode: 'class',
  important: 'html.dark',
  content: [
    './src/app/(authenticated)/{student,parent,messages,profile}/**/*.tsx',
    './src/app/(authenticated)/*.tsx',
    './src/components/{academics,dashboards,finance,keleme,layout,messaging,profile,signatures,student-exit,student-records,ui}/**/*.tsx',
  ],
  corePlugins: ['backgroundColor', 'textColor', 'borderColor', 'divideColor', 'ringColor', 'gradientColorStops'],
  theme: {
    backgroundColor: fills as never,
    textColor: writing as never,
    borderColor: lines as never,
    divideColor: lines as never,
    ringColor: lines as never,
    gradientColorStops: fills as never,
  },
  plugins: [
    plugin(({ addUtilities, e }) => {
      for (const [kind, colours] of Object.entries(WRITTEN_COLOURS) as Array<[keyof typeof PROPERTY, Record<string, string>]>) {
        for (const [colour, night] of Object.entries(colours)) addUtilities({ [`.${e(`${kind}-[${colour}]`)}`]: { [PROPERTY[kind]]: night } });
      }
    }),
  ],
};

export default config;
