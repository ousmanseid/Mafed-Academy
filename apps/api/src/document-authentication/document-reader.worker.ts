import { parentPort } from 'node:worker_threads';
import { copyFile, mkdir, mkdtemp, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { createWorker, type Worker as OcrWorker } from 'tesseract.js';
import type { ReadDocument } from './document-checks.js';

/**
 * Reads the text of one document at a time, away from the thread that answers requests. Everything runs on this
 * server: neither the file nor its text is sent anywhere, and the language data is installed with the application.
 */
const MAX_PAGES = 3;
const OCR_LONG_SIDE = 2200;
const require = createRequire(import.meta.url);
let ocr: Promise<OcrWorker> | null = null;

async function startOcr(): Promise<OcrWorker> {
  const dir = await mkdtemp(path.join(tmpdir(), 'mafed-ocr-'));
  await mkdir(dir, { recursive: true });
  for (const lang of ['eng', 'amh']) {
    const pkg = path.dirname(require.resolve(`@tesseract.js-data/${lang}/package.json`));
    await copyFile(path.join(pkg, '4.0.0_best_int', `${lang}.traineddata.gz`), path.join(dir, `${lang}.traineddata.gz`));
  }
  return createWorker('eng+amh', 1, { langPath: dir, cacheMethod: 'none', gzip: true });
}

type Picture = { width: number; height: number };
type Page = { text: string; confidence: number; shortSide: number };

async function recognise(image: Picture, draw: Parameters<ReturnType<ReturnType<typeof createCanvas>['getContext']>['drawImage']>[0]): Promise<Page> {
  const scale = Math.min(1, OCR_LONG_SIDE / Math.max(image.width, image.height));
  const w = Math.max(1, Math.round(image.width * scale));
  const h = Math.max(1, Math.round(image.height * scale));
  const engine = await (ocr ??= startOcr());
  let best: Page | null = null;
  let bestScore = -1;
  // Sideways text is misread as a few short, doubtful words: the other directions are tried only then.
  for (const turns of [0, 1, 3, 2]) {
    const canvas = turns % 2 ? createCanvas(h, w) : createCanvas(w, h);
    const g = canvas.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.translate(canvas.width / 2, canvas.height / 2);
    g.rotate((turns * Math.PI) / 2);
    g.drawImage(draw, -w / 2, -h / 2, w, h);
    const { data } = await engine.recognize(await canvas.encode('png'));
    const page = { text: data.text, confidence: data.confidence, shortSide: Math.min(image.width, image.height) };
    const longWords = page.text.match(/\p{L}{4,}/gu)?.length ?? 0;
    const score = page.confidence * Math.min(longWords, 40);
    if (score > bestScore) [best, bestScore] = [page, score];
    if (page.confidence >= 75 && longWords >= 8) break;
  }
  return best!;
}

function combine(pages: Page[], pageCount: number): ReadDocument {
  return {
    text: pages.map((p) => p.text).join('\n'),
    confidence: Math.round(pages.reduce((n, p) => n + p.confidence, 0) / Math.max(1, pages.length)),
    source: 'ocr',
    pageCount,
    shortSide: Math.min(...pages.map((p) => p.shortSide)),
  };
}

async function read(file: string, mimeType: string): Promise<ReadDocument> {
  const bytes = await readFile(file);
  if (mimeType !== 'application/pdf') {
    const image = await loadImage(bytes);
    return combine([await recognise(image, image)], 1);
  }
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdf = await getDocument({ data: new Uint8Array(bytes), useSystemFonts: true, verbosity: 0 }).promise;
  try {
    const count = Math.min(pdf.numPages, MAX_PAGES);
    let text = '';
    for (let n = 1; n <= count; n++) {
      const content = await (await pdf.getPage(n)).getTextContent();
      for (const item of content.items) if ('str' in item) text += item.str + (item.hasEOL ? '\n' : ' ');
      text += '\n';
    }
    if (text.replace(/\s/g, '').length >= 60) return { text, confidence: 100, source: 'text', pageCount: pdf.numPages, shortSide: null };
    const pages: Page[] = [];
    for (let n = 1; n <= count; n++) {
      const page = await pdf.getPage(n);
      const size = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: OCR_LONG_SIDE / Math.max(size.width, size.height) });
      const canvas = createCanvas(Math.round(viewport.width), Math.round(viewport.height));
      await page.render({ canvas: canvas as never, canvasContext: canvas.getContext('2d') as never, viewport }).promise;
      pages.push(await recognise(canvas, canvas));
    }
    return combine(pages, pdf.numPages);
  } finally {
    await pdf.loadingTask.destroy();
  }
}

parentPort?.on('message', (job: { id: number; file: string; mimeType: string }) => {
  read(job.file, job.mimeType).then(
    (result) => parentPort!.postMessage({ id: job.id, result }),
    (error: unknown) => parentPort!.postMessage({ id: job.id, error: `${(error as Error)?.name}: ${(error as Error)?.message}`.slice(0, 500) }),
  );
});
