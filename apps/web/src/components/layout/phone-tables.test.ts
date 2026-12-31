import { describe, expect, it } from 'vitest';
import { columnNames, labelTable } from './phone-tables';

function table(html: string): HTMLTableElement {
  const box = document.createElement('div');
  box.innerHTML = `<table>${html}</table>`;
  return box.querySelector('table')!;
}
const cell = (t: Element, row: number, col: number, part = 'tbody') => t.querySelectorAll(`${part} tr`)[row]!.children[col]!;
const labels = (t: Element) => Array.from(t.querySelector('tbody tr')!.children).map((c) => c.getAttribute('data-label'));

describe('tables on a phone', () => {
  it('names every value and keeps the buttons of the row', () => {
    const t = table('<thead><tr><th>Name</th><th>Role</th><th>Status</th><th>Actions</th></tr></thead><tbody><tr><td>Hana</td><td>HR</td><td>Active</td><td><button>Edit</button></td></tr></tbody>');
    labelTable(t);
    expect(t.getAttribute('data-cards')).toBe('rows');
    expect(labels(t)).toEqual([null, 'Role', 'Status', null]);
    expect(cell(t, 0, 0).hasAttribute('data-title')).toBe(true);
    expect(cell(t, 0, 3).hasAttribute('data-wide')).toBe(true);
    expect(cell(t, 0, 1).getAttribute('role')).toBe('cell');
  });

  it('puts the group before the column when there are two heading rows', () => {
    const t = table('<thead><tr><th rowspan="2">Subject</th><th colspan="2">Semester 1</th><th rowspan="2">Average</th></tr><tr><th>Test</th><th>Final</th></tr></thead><tbody><tr><th>Maths</th><td>18</td><td>50</td><td>68</td></tr><tr><th>Total</th><td colspan="2">68</td><td>68</td></tr></tbody>');
    labelTable(t);
    expect(t.getAttribute('data-cards')).toBe('tiles');
    expect(labels(t)).toEqual([null, 'Semester 1 Test', 'Semester 1 Final', 'Average']);
    expect(cell(t, 1, 1).getAttribute('data-label')).toBe('Semester 1');
  });

  it('keeps "select all" within reach', () => {
    const t = table('<thead><tr><th><input type="checkbox"></th><th>Name</th><th>Grade</th><th>Section</th></tr></thead><tbody><tr><td><input type="checkbox"></td><td>Hana</td><td>9</td><td>A</td></tr></tbody>');
    labelTable(t);
    expect(cell(t, 0, 0, 'thead').hasAttribute('data-control')).toBe(true);
    expect(cell(t, 0, 1).hasAttribute('data-title')).toBe(true);
  });

  it('leaves timetables, wide registers, small tables and rows that span as tables', () => {
    const head = (names: string[]) => `<thead><tr>${names.map((n) => `<th>${n}</th>`).join('')}</tr></thead>`;
    expect(columnNames(table(head(['Time', 'Monday', 'Tuesday', 'Wednesday'])))).toBeNull();
    expect(columnNames(table(head(Array.from({ length: 20 }, (_, i) => `S${i}`))))).toBeNull();
    expect(columnNames(table(head(['A', 'B', 'C'])))).toBeNull();
    const t = table(`${head(['A', 'B', 'C', 'D'])}<tbody><tr><td rowspan="2">1</td><td>2</td><td>3</td><td>4</td></tr><tr><td>2</td><td>3</td><td>4</td></tr></tbody>`);
    labelTable(t);
    expect(t.hasAttribute('data-cards')).toBe(false);
  });
});
