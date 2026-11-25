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
        // Stitch Primary Forest Green
        stitch: {
          primary: {
            DEFAULT: '#0C3B2E',
            50: '#F0F7F4',
            100: '#DCEEE6',
            200: '#BCDECF',
            300: '#94C7B4',
            400: '#64AC94',
            500: '#3D8F76',
            600: '#23735B',
            700: '#165744',
            800: '#0C3B2E', // Brand Master
            900: '#07241C',
            950: '#03140F',
          },
          // Stitch Accent Royal Gold
          gold: {
            DEFAULT: '#D99B26',
            50: '#FEF9EE',
            100: '#FCF1D6',
            200: '#F8E0AB',
            300: '#F3CB77',
            400: '#EDB143',
            500: '#D99B26', // Brand Accent
            600: '#B87B19',
            700: '#915B16',
            800: '#754718',
            900: '#613B18',
            950: '#381E0A',
          },
          // Stitch Canvas & Surfaces
          surface: {
            DEFAULT: '#FDFBF7', // Cream background
            card: '#FFFFFF',
            muted: '#F8F6F0',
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
            accent: '#D99B26',
            green: '#0C3B2E',
          },
          // Functional status indicators
          status: {
            active: '#10B981',
            pending: '#F59E0B',
            verified: '#0284C7',
            error: '#EF4444',
            quarantine: '#DC2626',
          },
        },
      },
      fontFamily: {
        sans: ['Inter', 'Plus Jakarta Sans', 'system-ui', 'sans-serif'],
        heading: ['Plus Jakarta Sans', 'Inter', 'sans-serif'],
        serif: ['"Playfair Display"', 'Merriweather', 'Georgia', 'serif'],
        ethiopic: ['Noto Sans Ethiopic', 'Abyssinica SIL', 'sans-serif'],
      },
      boxShadow: {
        'stitch-card': '0 2px 8px -2px rgba(12, 59, 46, 0.06), 0 1px 4px -1px rgba(0, 0, 0, 0.04)',
        'stitch-hover': '0 10px 25px -5px rgba(12, 59, 46, 0.12), 0 8px 10px -6px rgba(0, 0, 0, 0.05)',
        'stitch-gold': '0 4px 14px 0 rgba(217, 155, 38, 0.35)',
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
