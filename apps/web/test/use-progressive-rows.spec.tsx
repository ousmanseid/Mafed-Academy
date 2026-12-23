import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useProgressiveRows } from '../src/lib/use-progressive-rows';

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement('div');
  root = createRoot(container);
});
afterEach(() => act(async () => root.unmount()));

const seen: number[] = [];
function Table({ rows }: { rows: number[] }) {
  const drawn = useProgressiveRows(rows);
  seen.push(drawn.length);
  return <ul>{drawn.map((r) => <li key={r}>{r}</li>)}</ul>;
}

describe('useProgressiveRows', () => {
  it('draws the first rows at once and ends with every row, in order', async () => {
    seen.length = 0;
    const rows = Array.from({ length: 900 }, (_, i) => i);
    await act(async () => root.render(<Table rows={rows} />));
    for (let i = 0; i < 6; i += 1) await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
    expect(seen[0]).toBe(40);
    expect([...container.querySelectorAll('li')].map((li) => Number(li.textContent))).toEqual(rows);
  });

  it('draws a short list whole, straight away', async () => {
    seen.length = 0;
    await act(async () => root.render(<Table rows={[1, 2, 3]} />));
    expect(seen).toEqual([3]);
  });
});
