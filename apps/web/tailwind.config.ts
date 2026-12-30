import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  theme: {
    extend: {
      colors: {
        // Mafed Academy Crest Primary Oxford Navy (#0B1843 extracted from mafed-logo.png)
        stitch: {
          primary: {
            DEFAULT: '#0B1843',
            50: '#F2F4FA',
            100: '#E4E9F5',
            200: '#C5D0EA',
            300: '#9DB0DB',
            400: '#6B86C4',
            500: '#3E5CA5',
            600: '#223B82',
            700: '#162A63',
            800: '#0B1843', // Crest Navy Master
            900: '#07102E',
            950: '#04091B',
          },
          // Mafed Academy Crest Secondary Crimson / Burgundy (#540518 extracted from mafed-logo.png)
          crimson: {
            DEFAULT: '#540518',
            50: '#FDF2F4',
            100: '#FCE7EB',
            200: '#F5C2CD',
            300: '#EA98AB',
            400: '#CE536E',
            500: '#9E1B39',
            600: '#7A0E27',
            700: '#540518',
            800: '#3D0311',
            900: '#28010A',
          },
          // Mafed Academy Crest Trim Bronze-Gold (#987057 / #A77958 from mafed-logo.png)
          gold: {
            DEFAULT: '#B07D4F',
            50: '#FBF7F2',
            100: '#F5ECE0',
            200: '#E9D4B8',
            300: '#DFB478',
            400: '#C9985E',
            500: '#B07D4F', // Crest Rim Accent
            600: '#98673C',
            700: '#7A502C',
            800: '#5F3E22',
            900: '#492E18',
            950: '#2A180B',
          },
          // Neutral Academic Canvas & Surfaces
          surface: {
            DEFAULT: '#FAF9F6',
            card: '#FFFFFF',
            muted: '#F3F5F9',
            elevated: '#FFFFFF',
          },
          // Typography neutrals
          slate: {
            DEFAULT: '#1E293B',
            dark: '#0F172A',
            body: '#334155',
            muted: '#64748B',
            light: '#94A3B8',
          },
          // Card & Container borders
          border: {
            DEFAULT: '#E2E8F0',
            strong: '#CBD5E1',
            accent: '#540518',
            navy: '#0B1843',
            green: '#0B1843',
          },
          // Functional status indicators (kept distinct & clear)
          status: {
            active: '#059669',
            pending: '#D97706',
            verified: '#0284C7',
            error: '#DC2626',
            quarantine: '#991B1B',
          },
        },
      },
      // Quiet text only (never borders or fills): Tailwind's slate-500 is a little too faint on the light grey panels.
      textColor: { slate: { 500: '#576478' } },
      fontFamily: {
        sans: ['var(--font-inter)', 'var(--font-jakarta)', 'system-ui', 'sans-serif'],
        heading: ['var(--font-jakarta)', 'var(--font-inter)', 'sans-serif'],
        serif: ['var(--font-merriweather)', 'var(--font-merriweather-accents)', 'Georgia', '"Times New Roman"', 'serif'],
        ethiopic: ['var(--font-ethiopic)', 'Abyssinica SIL', 'sans-serif'],
      },
      boxShadow: {
        'stitch-card': '0 2px 8px -2px rgba(11, 24, 67, 0.06), 0 1px 4px -1px rgba(0, 0, 0, 0.04)',
        'stitch-hover': '0 10px 25px -5px rgba(11, 24, 67, 0.14), 0 8px 10px -6px rgba(0, 0, 0, 0.05)',
        'stitch-gold': '0 4px 14px 0 rgba(176, 125, 79, 0.30)',
      },
      keyframes: {
        'fade-in-up': {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        'slide-in-right': {
          '0%': { opacity: '0', transform: 'translateX(16px)' },
          '100%': { opacity: '1', transform: 'translateX(0)' },
        },
        'pulse-soft': {
          '0%, 100%': { opacity: '1' },
          '50%': { opacity: '0.45' },
        },
        shimmer: {
          '0%': { backgroundPosition: '-500px 0' },
          '100%': { backgroundPosition: '500px 0' },
        },
      },
      animation: {
        'fade-in-up': 'fade-in-up 350ms cubic-bezier(0.16, 1, 0.3, 1) both',
        'slide-in-right': 'slide-in-right 250ms cubic-bezier(0.16, 1, 0.3, 1) both',
        'pulse-soft': 'pulse-soft 2s ease-in-out infinite',
        shimmer: 'shimmer 1.6s linear infinite',
      },
    },
  },
  plugins: [],
};

export default config;
