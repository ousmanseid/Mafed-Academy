import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { usePagedRows } from '../src/lib/use-paged-rows';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

let container: HTMLDivElement;
let root: Root;
beforeEach(() => {
  container = document.createElement('div');
  root = createRoot(container);
});
afterEach(() => act(() => root.unmount()));

function Table({ rows, filter = '' }: { rows: number[]; filter?: string }) {
  const { shown, pager } = usePagedRows(rows, filter);
  return <><ul>{shown.map((r) => <li key={r}>{r}</li>)}</ul>{pager}</>;
}
const numbers = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
const shown = () => [...container.querySelectorAll('li')].map((li) => Number(li.textContent));
const next = () => act(() => ([...container.querySelectorAll('button')].find((b) => b.textContent === 'Next') as HTMLButtonElement).click());

describe('usePagedRows', () => {
  it('shows 25 rows at a time and reaches the last one', () => {
    act(() => root.render(<Table rows={numbers(60)} />));
    expect(shown()).toEqual(numbers(25));
    next();
    next();
    expect(shown()).toEqual([51, 52, 53, 54, 55, 56, 57, 58, 59, 60]);
  });

  it('starts again at the first page for a new filter, and stays on a page that exists when the list shrinks', () => {
    act(() => root.render(<Table rows={numbers(60)} />));
    next();
    next();
    act(() => root.render(<Table rows={numbers(30)} />));
    expect(shown()).toEqual([26, 27, 28, 29, 30]);
    act(() => root.render(<Table rows={numbers(60)} filter="grade 9" />));
    expect(shown()[0]).toBe(1);
  });

  it('has no page buttons for a short list', () => {
    act(() => root.render(<Table rows={[1, 2, 3]} />));
    expect(shown()).toEqual([1, 2, 3]);
    expect(container.querySelector('nav')).toBeNull();
  });
});
