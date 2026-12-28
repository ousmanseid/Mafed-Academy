import { SCHOOL_STAMP_ALT, SCHOOL_STAMP_OPACITY, SCHOOL_STAMP_SRC } from '@/lib/school-stamp';

/**
 * The school stamp in the centre of a document, like ink on paper: the writing stays readable through it.
 * `page` stamps every printed sheet and is not shown on screen. `card` stamps a receipt or an ID card, on screen
 * too: put it in an element with `relative`. `light` is for the dark ID card, smaller so that
 * its QR code covers nothing.
 */
export function SchoolStamp({ on = 'page', light = false }: { on?: 'page' | 'card'; light?: boolean }) {
  const place = on === 'page' ? 'fixed inset-0 z-10 hidden print:flex' : 'absolute inset-0 flex';
  return (
    <div className={`pointer-events-none !m-0 items-center justify-center ${light ? '' : 'mix-blend-multiply'} ${place}`} data-testid="school-stamp">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={SCHOOL_STAMP_SRC}
        alt={SCHOOL_STAMP_ALT}
        style={{ opacity: SCHOOL_STAMP_OPACITY, filter: light ? 'brightness(0) invert(1)' : undefined }}
        className={on === 'page' ? 'h-[110mm] w-[110mm]' : light ? 'w-[200px]' : 'max-h-[92%] w-[min(80%,300px)] object-contain'}
      />
    </div>
  );
}
