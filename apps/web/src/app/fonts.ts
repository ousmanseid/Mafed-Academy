import localFont from 'next/font/local';

/**
 * The school's typefaces, kept in the project (src/app/fonts): no page and no build waits for Google's font server.
 * Inter, Plus Jakarta Sans, Merriweather and Noto Sans Ethiopic, all under the SIL Open Font License. The files hold
 * only the letters and weights the site uses. Only the two faces every screen shows are preloaded.
 * Those two are 'optional': a page keeps the letters it started with instead of being laid out a second time when the
 * files arrive late, which a phone pays for. On a slow first visit that is the look-alike system face; the files are
 * then kept, and later pages show the school's own.
 */
const inter = localFont({ src: './fonts/inter-latin.woff2', weight: '400 700', display: 'optional', variable: '--font-inter' });
const jakarta = localFont({ src: './fonts/jakarta-latin.woff2', weight: '500 800', display: 'optional', variable: '--font-jakarta' });
const merriweather = localFont({
  src: './fonts/merriweather-latin.woff2',
  weight: '400 900',
  display: 'swap',
  preload: false,
  adjustFontFallback: 'Times New Roman',
  declarations: [{ prop: 'unicode-range', value: 'U+0020-00A0, U+00A9, U+00B7, U+2010-2026, U+2122, U+2212' }],
  variable: '--font-merriweather',
});
// Letters with accents, downloaded only when a page shows one.
const merriweatherAccents = localFont({
  src: './fonts/merriweather-accents.woff2',
  weight: '400 900',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  variable: '--font-merriweather-accents',
  declarations: [{ prop: 'unicode-range', value: 'U+00A1-00A8, U+00AA-00B6, U+00B8-00FF, U+0131, U+0152-0153, U+02BB-02DC, U+2039-203A, U+2044, U+20AC' }],
});
const ethiopic = localFont({
  src: './fonts/ethiopic.woff2',
  weight: '400 700',
  display: 'swap',
  preload: false,
  adjustFontFallback: false,
  variable: '--font-ethiopic',
  // Downloaded only when a page shows Amharic letters.
  declarations: [{ prop: 'unicode-range', value: 'U+1200-139F, U+2D80-2DDF, U+AB00-AB2F' }],
});

export const fontVariables = [inter, jakarta, merriweather, merriweatherAccents, ethiopic].map((font) => font.variable).join(' ');
