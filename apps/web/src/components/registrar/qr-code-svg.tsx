'use client';

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

export function QrCodeSvg({
  value,
  size = 112,
  className = '',
}: {
  value: string;
  size?: number;
  className?: string;
}) {
  const [svgHtml, setSvgHtml] = useState<string>('');

  useEffect(() => {
    let active = true;
    if (!value) {
      setSvgHtml('');
      return;
    }
    QRCode.toString(value, {
      type: 'svg',
      width: size,
      margin: 1,
      color: { dark: '#0B1843', light: '#FFFFFF' },
    })
      .then((svg) => {
        if (active) setSvgHtml(svg);
      })
      .catch(() => {
        if (active) setSvgHtml('');
      });
    return () => {
      active = false;
    };
  }, [value, size]);

  if (!svgHtml) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`bg-slate-100 rounded flex items-center justify-center text-[10px] text-slate-400 font-mono ${className}`}
      >
        QR
      </div>
    );
  }

  return (
    <div
      style={{ width: size, height: size }}
      className={`inline-flex items-center justify-center rounded bg-white p-1 ${className}`}
      dangerouslySetInnerHTML={{ __html: svgHtml }}
    />
  );
}
