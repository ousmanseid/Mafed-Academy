import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SchoolStamp } from '../src/components/signatures/school-stamp';
import { readRgbaPng } from '../src/lib/server/pdf-writer';
import { downloadCsv } from '../src/lib/export-csv';

describe('the school stamp on exports', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('names the school and its phone number, and is a picture the PDF writer can read', () => {
    expect(renderToStaticMarkup(<SchoolStamp />)).toContain('Mafed Academy, phone +251 912 344 908');
    expect(readRgbaPng(readFileSync('public/images/mafed-stamp.png')).width).toBe(720);
  });

  it('opens a spreadsheet export with the name and phone number, then the data', async () => {
    let file: Blob | undefined;
    vi.stubGlobal('URL', { createObjectURL: (b: Blob) => ((file = b), 'blob:x'), revokeObjectURL: () => {} });
    vi.stubGlobal('document', { createElement: () => ({ click() {}, remove() {} }), body: { appendChild() {} } });
    downloadCsv('x.csv', ['A'], [['=1']]);
    expect((await file!.text()).replace('\uFEFF', '').split('\r\n')).toEqual(['"Mafed Academy","Phone: +251 912 344 908"', '', '"A"', `"'=1"`]);
  });
});
