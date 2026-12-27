import { inflateSync } from 'node:zlib';
import { Errors } from '@mafed/shared';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
export const MAX_SIGNATURE_BYTES = 200_000;
const REFUSED = 'The signature picture could not be read. Draw it again or choose another picture.';

/** The PNG checksum (CRC-32), written anew: a picture with a wrong one is stored but never displayed. */
function checksum(data: Buffer): Buffer {
  let c = 0xffffffff;
  for (const byte of data) {
    c ^= byte;
    for (let i = 0; i < 8; i++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  const out = Buffer.alloc(4);
  out.writeUInt32BE((c ^ 0xffffffff) >>> 0);
  return out;
}

/**
 * The signature the browser drew: a transparent PNG of at most 800 x 300 pixels (8-bit RGBA, not interlaced, which is
 * what the printed documents can use). Only its picture data is kept; anything else in the file is dropped.
 */
export function readSignatureImage(dataUrl: unknown): Buffer {
  const match = typeof dataUrl === 'string' && dataUrl.length < MAX_SIGNATURE_BYTES * 1.4 ? /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl) : null;
  if (!match) throw Errors.validation(REFUSED);
  const file = Buffer.from(match[1]!, 'base64');
  if (file.length < 60 || file.length > MAX_SIGNATURE_BYTES || !file.subarray(0, 8).equals(PNG) || file.toString('latin1', 12, 16) !== 'IHDR') throw Errors.validation(REFUSED);
  const width = file.readUInt32BE(16);
  const height = file.readUInt32BE(20);
  if (width < 20 || width > 800 || height < 20 || height > 300 || file[24] !== 8 || file[25] !== 6 || file[28] !== 0) throw Errors.validation(REFUSED);

  const kept: Buffer[] = [PNG];
  const pixels: Buffer[] = [];
  for (let at = 8; at + 12 <= file.length; ) {
    const end = at + 12 + file.readUInt32BE(at);
    if (end > file.length) throw Errors.validation(REFUSED);
    const type = file.toString('latin1', at + 4, at + 8);
    if (['IHDR', 'IDAT', 'IEND'].includes(type)) kept.push(file.subarray(at, end - 4), checksum(file.subarray(at + 4, end - 4)));
    if (type === 'IDAT') pixels.push(file.subarray(at + 8, end - 4));
    at = end;
  }
  const row = width * 4 + 1;
  let raw: Buffer;
  try {
    raw = inflateSync(Buffer.concat(pixels), { maxOutputLength: row * height });
  } catch {
    throw Errors.validation(REFUSED);
  }
  if (raw.length !== row * height) throw Errors.validation(REFUSED);
  // The first byte of each row is only its filter: a picture without any other value is empty.
  if (!raw.some((v, i) => v !== 0 && i % row !== 0)) throw Errors.validation('The signature is empty. Draw it or choose a picture first.');
  return Buffer.concat(kept);
}
