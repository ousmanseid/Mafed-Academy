import { deflateSync, inflateSync } from 'node:zlib';
import { SCHOOL_STAMP_OPACITY } from '@/lib/school-stamp';

/**
 * A small PDF writer for the school's official documents: text in the standard Helvetica typefaces, lines,
 * filled boxes and RGBA images. Coordinates are in points from the top left corner.
 */
type Font = 'regular' | 'bold';
type Rgb = [number, number, number];

const DIGITS = Array<number>(10).fill(556);
// Advance widths of the standard typefaces for characters 32 to 126.
const WIDTHS: Record<Font, number[]> = {
  regular: [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, ...DIGITS, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584],
  bold: [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, ...DIGITS, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584],
};
const TYPOGRAPHIC: Record<string, number> = { '–': 0x96, '—': 0x97, '‘': 0x91, '’': 0x92 };

function charWidth(ch: string, font: Font): number {
  if (ch === '—') return 1000;
  if (ch === '‘' || ch === '’') return font === 'bold' ? 278 : 222;
  const base = ch.normalize('NFD').charCodeAt(0); // an accented letter is as wide as its base letter
  return WIDTHS[font][base - 32] ?? 556;
}

export const textWidth = (text: string, size: number, font: Font = 'regular') =>
  ([...text].reduce((w, ch) => w + charWidth(ch, font), 0) * size) / 1000;

/** Text as a hexadecimal PDF string in WinAnsi encoding. Characters outside it are refused, never replaced. */
function encode(text: string): string {
  return `<${[...text]
    .map((ch) => {
      const code = TYPOGRAPHIC[ch] ?? ch.charCodeAt(0);
      if (ch.length !== 1 || code > 0xff || code < 0x20) throw new Error(`The character "${ch}" cannot be printed.`);
      return code.toString(16).padStart(2, '0');
    })
    .join('')}>`;
}

const n = (v: number) => String(Math.round(v * 100) / 100);
const colour = (c: Rgb) => c.map((v) => n(v / 255)).join(' ');

export interface TextOptions {
  size?: number;
  font?: Font;
  color?: Rgb;
  align?: 'left' | 'center' | 'right';
}

class PdfPage {
  readonly ops: string[] = [];
  constructor(readonly width: number, readonly height: number) {}

  /** `x` is the left edge, centre or right edge of the text, by `align`; `y` its baseline. */
  text(value: string, x: number, y: number, { size = 9, font = 'regular', color = [15, 23, 42], align = 'left' }: TextOptions = {}) {
    const w = align === 'left' ? 0 : textWidth(value, size, font);
    const left = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
    this.ops.push(`BT ${colour(color)} rg /${font === 'bold' ? 'F2' : 'F1'} ${n(size)} Tf ${n(left)} ${n(this.height - y)} Td ${encode(value)} Tj ET`);
  }
  line(x1: number, y1: number, x2: number, y2: number, width = 0.6, color: Rgb = [100, 116, 139]) {
    this.ops.push(`${colour(color)} RG ${n(width)} w ${n(x1)} ${n(this.height - y1)} m ${n(x2)} ${n(this.height - y2)} l S`);
  }
  box(x: number, y: number, w: number, h: number, { fill, stroke, width = 0.6 }: { fill?: Rgb; stroke?: Rgb; width?: number }) {
    const rect = `${n(x)} ${n(this.height - y - h)} ${n(w)} ${n(h)} re`;
    if (fill) this.ops.push(`${colour(fill)} rg ${rect} f`);
    if (stroke) this.ops.push(`${colour(stroke)} RG ${n(width)} w ${rect} S`);
  }
  /** One of the document's pictures (1 is the first), `w` points wide. `ink` lets the writing under it show. */
  image(x: number, y: number, w: number, h: number, picture = 1, ink = false) {
    this.ops.push(`q ${ink ? '/Ink gs ' : ''}${n(w)} 0 0 ${n(h)} ${n(x)} ${n(this.height - y - h)} cm /Im${picture} Do Q`);
  }
}

/** Pixels of a non-interlaced 8-bit RGBA PNG, split into colour and transparency. */
export function readRgbaPng(file: Buffer): { width: number; height: number; rgb: Buffer; alpha: Buffer } {
  const width = file.readUInt32BE(16);
  const height = file.readUInt32BE(20);
  if (file[24] !== 8 || file[25] !== 6 || file[28] !== 0) throw new Error('The image must be a non-interlaced 8-bit RGBA PNG.');
  const parts: Buffer[] = [];
  for (let at = 8; at < file.length; ) {
    const length = file.readUInt32BE(at);
    if (file.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(file.subarray(at + 8, at + 8 + length));
    at += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(parts));
  const stride = width * 4;
  const px = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let i = 0; i < stride; i++) {
      const left = i >= 4 ? px[y * stride + i - 4]! : 0;
      const up = y > 0 ? px[(y - 1) * stride + i]! : 0;
      const corner = i >= 4 && y > 0 ? px[(y - 1) * stride + i - 4]! : 0;
      let guess = 0;
      if (filter === 1) guess = left;
      else if (filter === 2) guess = up;
      else if (filter === 3) guess = (left + up) >> 1;
      else if (filter === 4) {
        const p = left + up - corner;
        const [a, b, c] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - corner)];
        guess = a <= b && a <= c ? left : b <= c ? up : corner;
      }
      px[y * stride + i] = (raw[y * (stride + 1) + 1 + i]! + guess) & 0xff;
    }
  }
  const rgb = Buffer.alloc(width * height * 3);
  const alpha = Buffer.alloc(width * height);
  for (let i = 0; i < width * height; i++) {
    px.copy(rgb, i * 3, i * 4, i * 4 + 3);
    alpha[i] = px[i * 4 + 3]!;
  }
  return { width, height, rgb, alpha };
}

export class PdfDocument {
  readonly pages: PdfPage[] = [];
  private readonly more: Array<ReturnType<typeof readRgbaPng>> = [];
  constructor(private readonly title: string, private readonly picture?: ReturnType<typeof readRgbaPng>) {}

  /** Adds a picture and returns its number for `page.image`. */
  addPicture(picture: ReturnType<typeof readRgbaPng>): number {
    return this.more.push(picture) + 1;
  }

  addPage(width = 595, height = 842): PdfPage {
    const page = new PdfPage(width, height);
    this.pages.push(page);
    return page;
  }

  build(): Buffer {
    const objects: Buffer[] = [];
    const add = (body: string | Buffer) => objects.push(Buffer.isBuffer(body) ? body : Buffer.from(body, 'latin1'));
    const stream = (dict: string, data: Buffer) => {
      const packed = deflateSync(data);
      return Buffer.concat([Buffer.from(`<< ${dict} /Filter /FlateDecode /Length ${packed.length} >>\nstream\n`, 'latin1'), packed, Buffer.from('\nendstream', 'latin1')]);
    };
    // 1 catalog, 2 page tree, 3-4 typefaces, 5-6 first picture, 7 information; then a page and its content in turn;
    // then the other pictures, each followed by its transparency.
    const FIRST = 8;
    const moreAt = (i: number) => FIRST + (this.pages.length + i) * 2;
    add('<< /Type /Catalog /Pages 2 0 R >>');
    add(`<< /Type /Pages /Count ${this.pages.length} /Kids [${this.pages.map((_, i) => `${FIRST + i * 2} 0 R`).join(' ')}] >>`);
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const pic = this.picture;
    const addImage = (p: ReturnType<typeof readRgbaPng>, maskAt: number) => {
      add(stream(`/Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /SMask ${maskAt} 0 R`, p.rgb));
      add(stream(`/Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceGray /BitsPerComponent 8`, p.alpha));
    };
    if (pic) addImage(pic, 6);
    else for (let i = 0; i < 2; i++) add('null');
    add(`<< /Title ${encode(this.title)} /Producer (Mafed Academy) >>`);
    this.pages.forEach((p, i) => {
      add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${p.width} ${p.height}] /Contents ${FIRST + i * 2 + 1} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> /ExtGState << /Ink << /ca ${SCHOOL_STAMP_OPACITY} /BM /Multiply >> >>${pic || this.more.length ? ` /XObject << ${pic ? '/Im1 5 0 R ' : ''}${this.more.map((_, m) => `/Im${m + 2} ${moreAt(m)} 0 R `).join('')}>>` : ''} >> >>`);
      add(stream('', Buffer.from(p.ops.join('\n'), 'latin1')));
    });
    this.more.forEach((p, i) => addImage(p, moreAt(i) + 1));

    const out: Buffer[] = [Buffer.from('%PDF-1.5\n%\xe2\xe3\xcf\xd3\n', 'latin1')];
    let at = out[0]!.length;
    const offsets: number[] = [];
    objects.forEach((body, i) => {
      const block = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`, 'latin1'), body, Buffer.from('\nendobj\n', 'latin1')]);
      offsets.push(at);
      at += block.length;
      out.push(block);
    });
    out.push(
      Buffer.from(
        `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 7 0 R >>\nstartxref\n${at}\n%%EOF\n`,
        'latin1',
      ),
    );
    return Buffer.concat(out);
  }
}
