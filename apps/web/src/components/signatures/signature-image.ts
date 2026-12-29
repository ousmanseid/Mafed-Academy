/** Size of a stored signature, in pixels. */
export const WIDTH = 600;
export const HEIGHT = 200;

/**
 * Turns the picture of a signature on paper into ink on a transparent background. Paper is what most of the picture
 * is, also when the photo is a little grey; anything clearly darker is ink. Returns the box around the ink.
 */
export function inkOnly(px: Uint8ClampedArray, width: number, height: number): { x: number; y: number; w: number; h: number } | null {
  const light = (i: number) => 0.3 * px[i]! + 0.59 * px[i + 1]! + 0.11 * px[i + 2]!;
  const histogram = new Uint32Array(256);
  for (let i = 0; i < px.length; i += 4) histogram[Math.round(light(i))]!++;
  let paper = 0;
  for (let seen = 0; paper < 255 && (seen += histogram[paper]!) < (width * height) / 2; ) paper++;
  let [x1, y1, x2, y2] = [width, height, -1, -1];
  for (let i = 0; i < px.length; i += 4) {
    const alpha = Math.min(1, Math.max(0, (paper - 40 - light(i)) / 50));
    px[i + 3] = Math.round(alpha * 255);
    if (alpha < 0.3) continue;
    const x = (i / 4) % width;
    const y = Math.floor(i / 4 / width);
    x1 = Math.min(x1, x);
    x2 = Math.max(x2, x);
    y1 = Math.min(y1, y);
    y2 = Math.max(y2, y);
  }
  return x2 < 0 ? null : { x: x1, y: y1, w: x2 - x1 + 1, h: y2 - y1 + 1 };
}

/** Puts a chosen picture on the signature canvas: paper removed, cut to the ink, centred. */
export async function drawPicture(file: File, target: HTMLCanvasElement): Promise<void> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) throw new Error('This file is not a picture that can be read. Choose a JPG or PNG.');
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const work = document.createElement('canvas');
  work.width = Math.max(1, Math.round(bitmap.width * scale));
  work.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = work.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, work.width, work.height);
  ctx.drawImage(bitmap, 0, 0, work.width, work.height);
  bitmap.close();
  const image = ctx.getImageData(0, 0, work.width, work.height);
  const box = inkOnly(image.data, work.width, work.height);
  if (!box) throw new Error('No signature was found in this picture. Use dark ink on white paper.');
  ctx.putImageData(image, 0, 0);
  const fit = Math.min((WIDTH - 20) / box.w, (HEIGHT - 20) / box.h);
  const out = target.getContext('2d')!;
  out.clearRect(0, 0, WIDTH, HEIGHT);
  out.drawImage(work, box.x, box.y, box.w, box.h, (WIDTH - box.w * fit) / 2, (HEIGHT - box.h * fit) / 2, box.w * fit, box.h * fit);
}
