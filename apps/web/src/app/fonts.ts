import { Inter, Merriweather, Noto_Sans_Ethiopic, Plus_Jakarta_Sans } from 'next/font/google';

/**
 * Downloaded when the app is built and served with it, so no page waits for Google's font server.
 * Only the two faces every screen uses are preloaded.
 */
const inter = Inter({ subsets: ['latin'], weight: ['400', '500', '600', '700'], display: 'swap', variable: '--font-inter' });
const jakarta = Plus_Jakarta_Sans({ subsets: ['latin'], weight: ['500', '600', '700', '800'], display: 'swap', variable: '--font-jakarta' });
const merriweather = Merriweather({ subsets: ['latin'], weight: ['400', '700', '900'], display: 'swap', preload: false, variable: '--font-merriweather' });
const ethiopic = Noto_Sans_Ethiopic({ subsets: ['ethiopic'], weight: ['400', '500', '600', '700'], display: 'swap', preload: false, variable: '--font-ethiopic' });

export const fontVariables = [inter, jakarta, merriweather, ethiopic].map((font) => font.variable).join(' ');
