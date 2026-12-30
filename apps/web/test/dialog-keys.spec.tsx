import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useDialogKeys } from '../src/lib/use-dialog-keys';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;

function Screen({ onClose, closeOff = false, own = false }: { onClose: () => void; closeOff?: boolean; own?: boolean }) {
  useDialogKeys();
  return (
    <>
      <button id="behind">Behind</button>
      <div role="dialog" aria-modal="true" data-dialog={own ? undefined : true}>
        <button id="close" aria-label="Close" disabled={closeOff} onClick={onClose}>x</button>
        <input aria-label="Name" />
        <button id="save">Save</button>
      </div>
    </>
  );
}

const show = async (ui: React.ReactNode) => {
  root = createRoot(document.body.appendChild(document.createElement('div')));
  await act(async () => root!.render(ui));
};
const press = (key: string, shiftKey = false) =>
  act(async () => { (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true })); });
const at = () => (document.activeElement as HTMLElement).id;

// The test browser does no layout, so every element is given a box.
beforeEach(() => { vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList); });
afterEach(async () => {
  await act(async () => root?.unmount());
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('keyboard use of windows', () => {
  it('Escape presses the window\'s own Close button', async () => {
    const close = vi.fn();
    await show(<Screen onClose={close} />);
    await press('Escape');
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('Escape does nothing while closing is switched off', async () => {
    const close = vi.fn();
    await show(<Screen onClose={close} closeOff />);
    await press('Escape');
    expect(close).not.toHaveBeenCalled();
  });

  it('a window with its own key handling is left alone', async () => {
    const close = vi.fn();
    await show(<Screen onClose={close} own />);
    await press('Escape');
    expect(close).not.toHaveBeenCalled();
  });

  it('Tab stays inside the window', async () => {
    await show(<Screen onClose={() => undefined} />);
    document.getElementById('behind')!.focus();
    await press('Tab');
    expect(at()).toBe('close');
    await press('Tab', true);
    expect(at()).toBe('save');
    await press('Tab');
    expect(at()).toBe('close');
  });
});
