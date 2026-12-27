'use client';

import { useEffect, useRef, useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { dayText, errorText, recordsApi } from '@/components/student-records/api';
import { extractApiError } from '@/lib/api-error';
import { toast } from '@/lib/toast';
import { drawPicture, HEIGHT, WIDTH } from './signature-image';

interface Mine { maySign: boolean; signature: { image: string; createdAt: string } | null }
const URL_MINE = '/api/v1/signatures/mine';

/** The signed-in person's own signature: drawn with the mouse or a finger, or taken from a picture. */
export function SignaturePanel() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [mine, setMine] = useState<Mine | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drawn, setDrawn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);

  useEffect(() => {
    recordsApi<Mine>(URL_MINE).then(setMine).catch((e) => setError(errorText(e)));
  }, []);

  const point = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - box.left) * WIDTH) / box.width, y: ((e.clientY - box.top) * HEIGHT) / box.height };
  };
  const stroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!last.current) return;
    const ctx = e.currentTarget.getContext('2d')!;
    const to = point(e);
    ctx.strokeStyle = '#0b1843';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(to.x, to.y);
    ctx.stroke();
    last.current = to;
    setDrawn(true);
  };
  const clear = () => {
    canvas.current?.getContext('2d')!.clearRect(0, 0, WIDTH, HEIGHT);
    setDrawn(false);
  };
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const save = () =>
    run(async () => {
      setMine(await recordsApi<Mine>(URL_MINE, { image: canvas.current!.toDataURL('image/png') }));
      clear();
      toast.success('Your signature was saved.');
    });
  const remove = () =>
    run(async () => {
      const res = await fetch(URL_MINE, { method: 'DELETE', credentials: 'include' });
      if (!res.ok) throw new Error(await extractApiError(res, 'Your signature could not be removed.'));
      setMine((await res.json()).data);
      setRemoving(false);
      toast.success('Your signature was removed.');
    });

  return (
    <Card className="space-y-4 border-stitch-border bg-white p-6">
      <div>
        <h2 className="text-base font-bold text-slate-900">My signature</h2>
        <p className="mt-1 text-xs text-slate-600">
          It is printed only on records you approved, issued or signed, including earlier ones. Only you can add or change it.
        </p>
      </div>
      {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">{error}</p>}
      {mine?.signature && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-slate-700">In use since {dayText(mine.signature.createdAt)}</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={mine.signature.image} alt="Your saved signature" className="h-24 rounded-lg border border-slate-200 bg-white p-2" />
          {removing ? (
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
              <span>It will disappear from every printed document. Your approvals stay.</span>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void remove()} className="border-rose-200 text-rose-700">Remove signature</Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => setRemoving(false)}>Keep it</Button>
            </div>
          ) : (
            <Button size="sm" variant="outline" onClick={() => setRemoving(true)}>Remove</Button>
          )}
        </div>
      )}
      {mine?.maySign && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-slate-700">{mine.signature ? 'Change it: draw a new one here' : 'Draw your signature here'}</p>
          <canvas
            ref={canvas}
            width={WIDTH}
            height={HEIGHT}
            aria-label="Signature drawing area"
            className="w-full max-w-xl cursor-crosshair touch-none rounded-lg border-2 border-dashed border-slate-300 bg-white"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              last.current = point(e);
            }}
            onPointerMove={stroke}
            onPointerUp={() => (last.current = null)}
            onPointerCancel={() => (last.current = null)}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" disabled={!drawn || busy} onClick={() => void save()}>{busy ? 'Saving…' : 'Save signature'}</Button>
            <Button size="sm" variant="outline" disabled={!drawn || busy} onClick={clear}>Clear</Button>
            <label className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 focus-within:ring-2 focus-within:ring-stitch-primary hover:bg-slate-50">
              Use a picture
              <input
                type="file"
                accept="image/png,image/jpeg"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void run(async () => {
                    await drawPicture(file, canvas.current!);
                    setDrawn(true);
                  });
                }}
              />
            </label>
          </div>
          <p className="text-[11px] text-slate-500">For a picture, sign with dark ink on white paper. The paper is removed automatically.</p>
        </div>
      )}
    </Card>
  );
}
