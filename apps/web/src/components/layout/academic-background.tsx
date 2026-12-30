'use client';

import React, { useEffect, useState } from 'react';

/**
 * Slowly drifting chemistry, physics and mathematics drawings behind every signed-in page.
 *
 * It is mounted once, in the console shell, so it covers every actor and never restarts on navigation. It sits
 * behind the content (z-index -1 inside the isolated shell), takes no clicks and is hidden from screen readers and
 * from print. The movement is CSS only (`academic-float` in globals.css): the browser moves finished pictures on the
 * graphics side, no JavaScript runs, nothing is laid out again. Reduced-motion users see it standing still.
 * The drawings are added once the page itself is there and the browser has nothing else to do.
 */

const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const text = { fill: 'currentColor', fontFamily: 'Georgia, "Times New Roman", serif', textAnchor: 'middle' } as const;

/** One written sign or equation. `w` is the width of its box; the height is always 40. */
const written = (value: string, w: number, size = 24) => ({
  box: `0 0 ${w} 40`,
  art: (
    <text x={w / 2} y={28} fontSize={size} fontStyle="italic" {...text}>
      {value}
    </text>
  ),
});

const DRAWINGS = {
  atom: {
    box: '0 0 100 100',
    art: (
      <g {...line}>
        <ellipse cx="50" cy="50" rx="44" ry="16" />
        <ellipse cx="50" cy="50" rx="44" ry="16" transform="rotate(60 50 50)" />
        <ellipse cx="50" cy="50" rx="44" ry="16" transform="rotate(120 50 50)" />
        <circle cx="50" cy="50" r="5" fill="currentColor" />
        <circle cx="94" cy="50" r="3" fill="currentColor" />
        <circle cx="28" cy="12" r="3" fill="currentColor" />
        <circle cx="28" cy="88" r="3" fill="currentColor" />
      </g>
    ),
  },
  benzene: {
    box: '0 0 100 100',
    art: (
      <g {...line}>
        <path d="M50 14 81 32v36L50 86 19 68V32Z" />
        <circle cx="50" cy="50" r="19" />
        <path d="M81 32 95 24M19 68 5 76" />
      </g>
    ),
  },
  naphthalene: {
    box: '0 0 130 84',
    art: (
      <g {...line}>
        <path d="M38 10 65 26v32L38 74 11 58V26ZM65 26 92 10l27 16v32L92 74 65 58" />
        <path d="M38 19 57 30M57 54 38 65M19 30v24M92 19l19 11M111 54 92 65" />
      </g>
    ),
  },
  water: {
    box: '0 0 100 80',
    art: (
      <g {...line}>
        <path d="M41 32 24 51M59 32 76 51M54 14l6-6M46 14l-6-6" />
        <circle cx="50" cy="24" r="11" />
        <circle cx="18" cy="58" r="8" />
        <circle cx="82" cy="58" r="8" />
        <text x="50" y="29" fontSize="13" stroke="none" {...text}>O</text>
        <text x="18" y="62" fontSize="11" stroke="none" {...text}>H</text>
        <text x="82" y="62" fontSize="11" stroke="none" {...text}>H</text>
      </g>
    ),
  },
  flask: {
    box: '0 0 80 100',
    art: (
      <g {...line}>
        <path d="M30 8h20M33 8v30L12 82q-4 10 7 10h42q11 0 7-10L47 38V8" />
        <path d="M22 62q9-6 18 0t18 0" />
        <circle cx="34" cy="76" r="3" />
        <circle cx="48" cy="72" r="2" />
      </g>
    ),
  },
  wave: {
    box: '0 0 160 70',
    art: (
      <g {...line}>
        <path d="M6 35h148M12 6v58" strokeOpacity="0.6" />
        <path d="M12 35C24 4 36 4 48 35s24 31 36 0 24-31 36 0 24 31 34 4" />
        <path d="M48 58h72m-6-4 6 4-6 4M54 54l-6 4 6 4" />
        <text x="84" y="52" fontSize="12" fontStyle="italic" stroke="none" {...text}>λ</text>
      </g>
    ),
  },
  projectile: {
    box: '0 0 130 90',
    art: (
      <g {...line}>
        <path d="M10 6v74h112M6 11l4-6 4 6M117 76l6 4-6 4" />
        <path d="M10 80Q62-34 112 80" strokeDasharray="5 5" />
        <circle cx="61" cy="23" r="4" fill="currentColor" />
        <path d="M61 23h26m-5-4 5 4-5 4M61 23v24m-4-5 4 5 4-5" />
      </g>
    ),
  },
  pendulum: {
    box: '0 0 90 100',
    art: (
      <g {...line}>
        <path d="M15 8h60M45 8 70 74" />
        <path d="M45 8v72" strokeDasharray="4 5" />
        <circle cx="72" cy="81" r="8" />
        <path d="M45 34q6 2 9-1" />
      </g>
    ),
  },
  axes: {
    box: '0 0 110 100',
    art: (
      <g {...line}>
        <path d="M8 60h94M48 94V6M97 56l6 4-6 4M44 11l4-6 4 6" />
        <path d="M20 14q28 92 56 0" />
        <path d="M24 57v6M72 57v6M45 36h6M45 84h6" />
      </g>
    ),
  },
  bars: {
    box: '0 0 100 80',
    art: (
      <g {...line}>
        <path d="M8 6v66h86" />
        <path d="M20 72V48h12v24M42 72V34h12v38M64 72V18h12v54" />
        <path d="M18 38 48 22 80 8" strokeDasharray="4 4" />
      </g>
    ),
  },
  triangle: {
    box: '0 0 110 90',
    art: (
      <g {...line}>
        <path d="M12 76h82L12 14Z" />
        <path d="M12 64h12v12M78 76q-1-6 4-9" />
        <text x="5" y="50" fontSize="13" fontStyle="italic" stroke="none" {...text}>a</text>
        <text x="50" y="89" fontSize="13" fontStyle="italic" stroke="none" {...text}>b</text>
        <text x="62" y="40" fontSize="13" fontStyle="italic" stroke="none" {...text}>c</text>
      </g>
    ),
  },
  circle: {
    box: '0 0 100 100',
    art: (
      <g {...line}>
        <circle cx="50" cy="50" r="40" />
        <path d="M50 50h40M50 50 78 22M50 47v6M47 50h6M66 50q0-7-5-11" />
        <text x="72" y="63" fontSize="13" fontStyle="italic" stroke="none" {...text}>r</text>
        <text x="75" y="44" fontSize="12" fontStyle="italic" stroke="none" {...text}>θ</text>
      </g>
    ),
  },
  cube: {
    box: '0 0 100 100',
    art: (
      <g {...line}>
        <path d="M12 34h52v52H12ZM12 34 34 14h52v52L64 86M64 34l22-20" />
        <path d="M34 14v52h52M34 66 12 86" strokeDasharray="4 5" />
      </g>
    ),
  },
  book: {
    box: '0 0 110 80',
    art: (
      <g {...line}>
        <path d="M55 18Q34 4 8 12v54q26-8 47 6 21-14 47-6V12Q76 4 55 18Zm0 0v54" />
        <path d="M18 24q14-3 27 4M18 36q14-3 27 4M18 48q14-3 27 4M92 24q-14-3-27 4M92 36q-14-3-27 4M92 48q-14-3-27 4" />
      </g>
    ),
  },
  pi: written('π', 40, 34),
  sum: written('∑', 40, 32),
  root: written('√x', 46, 28),
  integral: written('∫ f(x) dx', 110),
  infinity: written('∞', 50, 34),
  theta: written('θ', 40, 32),
  psi: written('Ψ', 40, 32),
  energy: written('E = mc²', 104),
  newton: written('F = ma', 90),
  pythagoras: written('a² + b² = c²', 140),
  euler: written('eⁱᵖ + 1 = 0'.replace('ᵖ', '\u1d56'), 130),
  salt: written('NaCl', 70),
  glucose: written('C₆H₁₂O₆', 110),
  reaction: written('2H₂ + O₂ → 2H₂O', 190, 22),
} as const;

interface Item {
  what: keyof typeof DRAWINGS;
  /** Place in the window, in percent of its width and height (top-left corner of the drawing). */
  x: number;
  y: number;
  /** Width in pixels. Small ones are fainter and slower, so they seem further away. */
  w: number;
  /** Seconds for one full round, and how far it wanders (pixels, sideways and up). Minus: the other way. */
  s: number;
  dx: number;
  dy: number;
  /** Tilt in degrees at the far point. */
  r?: number;
  gold?: boolean;
  /** Also shown on phones; the others need the room of a larger screen. */
  phone?: boolean;
}

/** Hand-placed over a loose grid, so that sizes and subjects are spread evenly without looking lined up. */
const ITEMS: Item[] = [
  { what: 'atom', x: 3, y: 9, w: 104, s: 34, dx: 16, dy: 38, r: 14, phone: true },
  { what: 'pythagoras', x: 20, y: 5, w: 128, s: 41, dx: -20, dy: 24, r: -3 },
  { what: 'benzene', x: 39, y: 13, w: 74, s: 37, dx: 14, dy: -34, r: 20, gold: true, phone: true },
  { what: 'wave', x: 56, y: 4, w: 150, s: 46, dx: -22, dy: 26, r: 3 },
  { what: 'sum', x: 77, y: 11, w: 44, s: 29, dx: 12, dy: 40, r: -8, phone: true },
  { what: 'book', x: 89, y: 6, w: 96, s: 39, dx: -14, dy: 30, r: 5, gold: true },

  { what: 'integral', x: 10, y: 31, w: 104, s: 43, dx: 20, dy: -28, r: 3, gold: true },
  { what: 'projectile', x: 28, y: 29, w: 112, s: 48, dx: -16, dy: 30, r: -4 },
  { what: 'theta', x: 48, y: 36, w: 40, s: 31, dx: 14, dy: 36, r: 10, phone: true },
  { what: 'water', x: 65, y: 28, w: 78, s: 35, dx: -18, dy: -38, r: 12, gold: true, phone: true },
  { what: 'axes', x: 83, y: 33, w: 108, s: 44, dx: 14, dy: 28, r: -4 },

  { what: 'flask', x: 4, y: 54, w: 64, s: 36, dx: 16, dy: 34, r: -8, phone: true },
  { what: 'energy', x: 19, y: 57, w: 104, s: 40, dx: -18, dy: 32, r: 4, phone: true },
  { what: 'circle', x: 37, y: 53, w: 84, s: 45, dx: 18, dy: -26, r: 16 },
  { what: 'glucose', x: 55, y: 58, w: 92, s: 38, dx: -14, dy: 30, r: -4 },
  { what: 'pi', x: 73, y: 52, w: 50, s: 30, dx: 16, dy: 42, r: 8, gold: true, phone: true },
  { what: 'pendulum', x: 90, y: 57, w: 74, s: 42, dx: -12, dy: -30, r: 7 },

  { what: 'cube', x: 10, y: 79, w: 72, s: 47, dx: 18, dy: -32, r: 14, gold: true },
  { what: 'naphthalene', x: 26, y: 82, w: 108, s: 43, dx: -16, dy: -28, r: -8 },
  { what: 'infinity', x: 45, y: 78, w: 54, s: 33, dx: 20, dy: -36, r: 5, phone: true },
  { what: 'triangle', x: 60, y: 81, w: 92, s: 39, dx: -14, dy: -34, r: 6, gold: true, phone: true },
  { what: 'newton', x: 77, y: 77, w: 82, s: 36, dx: 16, dy: -30, r: -4 },
  { what: 'bars', x: 88, y: 84, w: 84, s: 44, dx: -18, dy: -26, r: 4 },
];

const ART = ITEMS.map((item, i) => {
  const { box, art } = DRAWINGS[item.what];
  const style = {
    left: `${item.x}%`,
    top: `${item.y}%`,
    width: item.w,
    // Nearer (larger) drawings are a little clearer; long equations count by their letters, not their width.
    opacity: item.w >= 100 ? 0.13 : item.w >= 70 ? 0.11 : 0.09,
    '--dx': `${item.dx}px`,
    '--dy': `${item.dy}px`,
    '--r': `${item.r ?? 0}deg`,
    animationDuration: `${item.s}s`,
    // A different starting point for each, already on its way when the page appears.
    animationDelay: `-${(i * 7.3) % item.s}s`,
  } as React.CSSProperties;
  return (
    <svg
      key={i}
      viewBox={box}
      className={`academic-float ${item.gold ? 'academic-float-gold' : ''} ${item.phone ? '' : 'hidden md:block'}`}
      style={style}
    >
      {art}
    </svg>
  );
});

/** `className` sets where it starts next to the sidebar. */
export const AcademicBackground = React.memo(function AcademicBackground({ className = '' }: { className?: string }) {
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    const draw = () => setDrawn(true);
    if (typeof window.requestIdleCallback !== 'function') {
      const timer = setTimeout(draw, 600);
      return () => clearTimeout(timer);
    }
    const id = window.requestIdleCallback(draw, { timeout: 3000 });
    return () => window.cancelIdleCallback(id);
  }, []);
  return (
    <div aria-hidden="true" data-print-hide data-testid="academic-background" className={`academic-background ${className}`}>
      {drawn && ART}
    </div>
  );
});
