/**
 * Makes the small WebP copies of the website's photographs that visitors download (public/images/opt) and the list
 * the pages choose from (src/lib/image-sizes.json). The live server has no image converter, so this is done once,
 * by hand, whenever a photograph in public/images is added or replaced; the results are committed.
 *
 *   node scripts/optimize-images.mjs [folder that contains node_modules/sharp]
 *
 * "sharp" is not a dependency of Mafed on purpose: it is needed only here. Install it anywhere and pass that folder.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const web = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sharp = createRequire(join(resolve(process.argv[2] ?? web), 'package.json'))('sharp');
const images = join(web, 'public/images');
const out = join(images, 'opt');

const LOGO_WIDTHS = [64, 96, 192, 336];
const PHOTO_WIDTHS = [384, 640, 828, 1024];
const LOGOS = new Set(['mafed-crest.png']);
// Printed or used in documents at full quality, or not shown on any page.
const SKIP = new Set(['mafed-stamp.png', 'mafed-logo.png']);

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const list = {};
for (const file of readdirSync(images).sort()) {
  if (!/\.(jpe?g|png)$/.test(file) || SKIP.has(file)) continue;
  const source = readFileSync(join(images, file));
  const { width } = await sharp(source).metadata();
  const isLogo = LOGOS.has(file);
  const widths = [...new Set((isLogo ? LOGO_WIDTHS : PHOTO_WIDTHS).map((w) => Math.min(w, width)))];
  // The picture's fingerprint is part of the name, so browsers may keep a file forever and still get a new picture.
  const name = `${file.replace(/\.\w+$/, '')}-${createHash('sha256').update(source).digest('hex').slice(0, 8)}`;
  for (const w of widths) {
    await sharp(source)
      .resize({ width: w })
      // The first slides lie under a dark veil with text on it: finer detail costs waiting time and is never seen.
      .webp({ quality: isLogo ? 86 : file.startsWith('hero-slide') ? 58 : 72, effort: 6 })
      .toFile(join(out, `${name}-${w}.webp`));
  }
  list[`/images/${file}`] = { name, widths };
}
writeFileSync(join(web, 'src/lib/image-sizes.json'), `${JSON.stringify(list, null, 2)}\n`);
console.log(`${Object.keys(list).length} pictures`);
