'use client';

import { useEffect } from 'react';

/**
 * On a phone every table row becomes a card: the first column is its heading, and each value stands beside the name of
 * its column. Nothing is left out and nobody has to push a table sideways to find a button.
 *
 * It works on the tables as they are: each cell gets the name of its column (data-label), and globals.css draws the
 * card on narrow screens only. Tables that are read across as well as down stay tables: timetables, class registers
 * with many columns, and any table marked data-keep-table.
 */
const MAX_COLUMNS = 14;
const WEEKDAY = /^(mon|tues|wednes|thurs|fri|satur|sun)day$/i;
const parts = (table: Element, names: string[]) => Array.from(table.children).filter((el) => names.includes(el.tagName));
const cellsOf = (row: Element) => Array.from(row.children) as HTMLTableCellElement[];
const span = (cell: Element, name: 'colspan' | 'rowspan') => Math.max(1, Number(cell.getAttribute(name)) || 1);
const text = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();

/** The name of every column, group first ("Semester 1 Test"). null: this table stays a table. */
export function columnNames(table: HTMLTableElement): { names: string[]; groups: string[]; grouped: boolean } | null {
  const rows = parts(table, ['THEAD']).flatMap((h) => Array.from(h.children));
  if (rows.length === 0 || rows.length > 2 || table.hasAttribute('data-keep-table')) return null;
  const grid: string[][] = rows.map(() => []);
  const label: HTMLTableCellElement[] = [];
  rows.forEach((row, r) => {
    let c = 0;
    for (const cell of cellsOf(row)) {
      while (grid[r]![c] !== undefined) c += 1;
      for (let y = r; y < Math.min(rows.length, r + span(cell, 'rowspan')); y += 1) for (let x = 0; x < span(cell, 'colspan'); x += 1) grid[y]![c + x] = text(cell);
      c += span(cell, 'colspan');
      label.push(cell);
    }
  });
  const width = Math.max(...grid.map((g) => g.length));
  if (width < 4 || width > MAX_COLUMNS || label.some((cell) => WEEKDAY.test(text(cell)))) return null;
  const names: string[] = [];
  for (let c = 0; c < width; c += 1) names.push([...new Set(grid.map((g) => g[c] ?? ''))].filter(Boolean).join(' '));
  return { names, groups: grid[0]!, grouped: rows.length > 1 };
}

const put = (el: Element, name: string, value: string) => {
  if (el.getAttribute(name) !== value) el.setAttribute(name, value);
};

export function labelTable(table: HTMLTableElement): void {
  const head = columnNames(table);
  const rows = parts(table, ['TBODY', 'TFOOT']).flatMap((b) => Array.from(b.children));
  if (!head || rows.some((row) => cellsOf(row).some((cell) => span(cell, 'rowspan') > 1))) {
    table.removeAttribute('data-cards');
    return;
  }
  put(table, 'data-cards', head.grouped ? 'tiles' : 'rows');
  // Drawn as blocks, a table is no longer announced as one; the roles keep it a table for screen readers.
  put(table, 'role', 'table');
  for (const part of parts(table, ['THEAD', 'TBODY', 'TFOOT'])) put(part, 'role', 'rowgroup');
  for (const row of parts(table, ['THEAD']).flatMap((h) => Array.from(h.children))) {
    put(row, 'role', 'row');
    for (const cell of cellsOf(row)) {
      put(cell, 'role', 'columnheader');
      // "Select all" and sorting must stay within reach.
      if (cell.querySelector('button, input, select, a')) put(cell, 'data-control', '');
    }
  }
  for (const row of rows) {
    put(row, 'role', 'row');
    let c = 0;
    let titled = false;
    for (const cell of cellsOf(row)) {
      const wide = span(cell, 'colspan');
      const all = wide >= head.names.length;
      put(cell, 'role', cell.tagName === 'TH' ? 'rowheader' : 'cell');
      if (wide > 1) cell.style.setProperty('--span', String(wide));
      const name = wide > 1 ? (head.groups[c] ?? '') : (head.names[c] ?? '');
      // A tick box or running number comes before the heading, not instead of it.
      const small = !text(cell) || /^(#|no\.?|s\/?n)$/i.test(name);
      if (!titled && !all && !small) {
        put(cell, 'data-title', '');
        cell.removeAttribute('data-label');
        titled = true;
      } else if (all || !name || /^actions?$/i.test(name) || (!titled && small)) {
        put(cell, 'data-wide', '');
        cell.removeAttribute('data-label');
      } else {
        cell.removeAttribute('data-wide');
        put(cell, 'data-label', name);
      }
      c += wide;
    }
  }
}

/** Keeps the tables of the page labelled while the screen is narrow. Runs before the browser draws a change. */
export function PhoneTables() {
  useEffect(() => {
    const narrow = window.matchMedia?.('(max-width: 639px)');
    if (!narrow) return;
    let watch: MutationObserver | null = null;
    const label = (root: ParentNode) => root.querySelectorAll('table').forEach(labelTable);
    const update = () => {
      watch?.disconnect();
      watch = null;
      if (!narrow.matches) return;
      label(document);
      watch = new MutationObserver((changes) => {
        const tables = new Set<HTMLTableElement>();
        for (const change of changes) {
          const at = change.target instanceof Element ? change.target : change.target.parentElement;
          const own = at?.closest('table');
          if (own) tables.add(own);
          else change.addedNodes.forEach((n) => n instanceof Element && (n instanceof HTMLTableElement ? tables.add(n) : n.querySelectorAll('table').forEach((t) => tables.add(t))));
        }
        tables.forEach(labelTable);
      });
      watch.observe(document.body, { childList: true, subtree: true });
    };
    update();
    narrow.addEventListener?.('change', update);
    return () => {
      watch?.disconnect();
      narrow.removeEventListener?.('change', update);
    };
  }, []);
  return null;
}
