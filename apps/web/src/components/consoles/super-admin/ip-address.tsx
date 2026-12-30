import React from 'react';
import { describeIp } from '@/lib/ip-display';

export function IpAddress({ value }: { value?: string | null }) {
  const { address, note } = describeIp(value);
  if (!address) return <span className="font-sans text-slate-500">Not available</span>;
  return (
    <span>
      <span className="font-mono">{address}</span>
      {note && <span className="block font-sans text-[10px] text-slate-500">{note}</span>}
    </span>
  );
}
