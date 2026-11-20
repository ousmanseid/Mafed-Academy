'use client';

import React, { useEffect, useRef, useState } from 'react';

export interface AnimatedCounterProps {
  value: number;
  duration?: number;
  prefix?: string;
  suffix?: string;
  format?: boolean;
  className?: string;
}

/**
 * AnimatedCounter component
 * Animates a number from 0 to the target value with smooth easeOutQuart easing.
 * Triggers when the element enters the viewport (or on load if already in view),
 * runs only once per page visit/refresh without unnecessary re-runs on scroll.
 */
export const AnimatedCounter: React.FC<AnimatedCounterProps> = ({
  value,
  duration = 2200,
  prefix = '',
  suffix = '',
  format = true,
  className = '',
}) => {
  const [displayValue, setDisplayValue] = useState<number>(0);
  const containerRef = useRef<HTMLSpanElement>(null);
  const hasAnimatedRef = useRef<boolean>(false);
  const rafIdRef = useRef<number | null>(null);

  useEffect(() => {
    // If user prefers reduced motion, jump directly to final value
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setDisplayValue(value);
      hasAnimatedRef.current = true;
      return;
    }

    const startAnimation = () => {
      if (hasAnimatedRef.current) return;
      hasAnimatedRef.current = true;

      const startTime = performance.now();
      const startVal = 0;
      const endVal = value;

      const step = (currentTime: number) => {
        const elapsed = currentTime - startTime;
        const progress = Math.min(elapsed / duration, 1);

        // Smooth cubic-out easing curve (starts briskly, smoothly glides to final value)
        const easeOut = 1 - Math.pow(1 - progress, 3);
        const current = Math.round(startVal + (endVal - startVal) * easeOut);

        setDisplayValue(current);

        if (progress < 1) {
          rafIdRef.current = requestAnimationFrame(step);
        } else {
          setDisplayValue(endVal);
        }
      };

      rafIdRef.current = requestAnimationFrame(step);
    };

    const element = containerRef.current;
    if (!element) {
      startAnimation();
      return;
    }

    // Use IntersectionObserver to start counting when element becomes visible
    if (typeof IntersectionObserver !== 'undefined') {
      const observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            if (entry.isIntersecting && !hasAnimatedRef.current) {
              startAnimation();
              observer.disconnect();
            }
          });
        },
        { threshold: 0.15 }
      );

      observer.observe(element);

      return () => {
        observer.disconnect();
        if (rafIdRef.current) cancelAnimationFrame(rafIdRef.current);
      };
    } else {
      // Fallback for environments without IntersectionObserver
      startAnimation();
      return () => {
        if (rafIdRef.current) cancelAnimationFrame(rafIdRef.current);
      };
    }
  }, [value, duration]);

  const formattedNumber = format
    ? displayValue.toLocaleString()
    : displayValue.toString();

  return (
    <span ref={containerRef} className={`inline-block tabular-nums ${className}`}>
      {prefix}
      {formattedNumber}
      {suffix}
    </span>
  );
};
