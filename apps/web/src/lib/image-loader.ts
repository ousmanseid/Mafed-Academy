import sizes from './image-sizes.json';

const PICTURES = sizes as Record<string, { name: string; widths: number[] }>;

/**
 * Chooses the ready-made small copy of a picture for next/image (see scripts/optimize-images.mjs). The live server
 * has no image converter, so without this every phone downloaded the full photographs. Pictures without copies are
 * served as they are.
 */
export default function imageLoader({ src, width }: { src: string; width: number; quality?: number }): string {
  const picture = PICTURES[src];
  if (!picture) return src;
  const best = picture.widths.find((w) => w >= width) ?? picture.widths[picture.widths.length - 1];
  return `/images/opt/${picture.name}-${best}.webp`;
}
