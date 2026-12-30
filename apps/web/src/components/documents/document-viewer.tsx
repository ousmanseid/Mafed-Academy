'use client';

import React, { useEffect, useRef, useState } from 'react';
import { readable } from '@/lib/display-text';
import {
  ZoomIn,
  ZoomOut,
  RotateCcw,
  RotateCw,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  X,
  FileText,
  Maximize2,
  Loader2,
  AlertCircle,
} from 'lucide-react';

export interface ViewableDocumentItem {
  id?: string;
  documentFileId: string;
  fileName: string;
  mimeType: string;
  docRequirementCode?: string;
  verificationStatus?: string;
  viewUrl?: string;
  downloadUrl?: string;
}

interface DocumentViewerProps {
  document: ViewableDocumentItem | null;
  onClose?: () => void;
  title?: string;
  inline?: boolean;
}

/**
 * Full-resolution institutional document viewer supporting multi-page PDF rendering
 * via pdfjs-dist canvas (CSP 'self' safe via /pdf.worker.min.mjs) and crisp original images.
 * Features Zoom In/Out/Reset, Rotate Left/Right (-90/+90), PDF page navigation, and Download.
 */
export function DocumentViewer({ document: doc, onClose, title, inline = false }: DocumentViewerProps) {
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [numPages, setNumPages] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pdfDoc, setPdfDoc] = useState<any>(null);
  const [imageObjectUrl, setImageObjectUrl] = useState<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const viewUrl = doc?.viewUrl || (doc ? `/api/v1/files/${doc.documentFileId}/view` : '');
  const downloadUrl = doc?.downloadUrl || (doc ? `/api/v1/files/${doc.documentFileId}/download` : '');
  const isPdf = Boolean(
    doc && (doc.mimeType?.toLowerCase().includes('pdf') || doc.fileName?.toLowerCase().endsWith('.pdf')),
  );

  useEffect(() => {
    setZoom(1);
    setRotation(0);
    setCurrentPage(1);
    setNumPages(1);
    setPdfDoc(null);
    setError(null);
    setImageObjectUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });

    if (!doc) return;

    let cancelled = false;
    setLoading(true);

    (async () => {
      try {
        const res = await fetch(viewUrl, { credentials: 'include', cache: 'no-store' });
        if (!res.ok) {
          throw new Error(`Unable to load document (${res.status} ${res.statusText}).`);
        }

        if (isPdf) {
          const arrayBuffer = await res.arrayBuffer();
          if (cancelled) return;
          const pdfjsLib = await import('pdfjs-dist');
          pdfjsLib.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs';
          const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
          const loadedPdf = await loadingTask.promise;
          if (cancelled) return;
          setPdfDoc(loadedPdf);
          setNumPages(loadedPdf.numPages || 1);
          setCurrentPage(1);
        } else {
          const blob = await res.blob();
          if (cancelled) return;
          const objUrl = URL.createObjectURL(blob);
          setImageObjectUrl(objUrl);
        }
      } catch (err: any) {
        if (!cancelled) {
          setError(err?.message || 'Failed to load document preview.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [doc?.documentFileId, viewUrl, isPdf]);

  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;
    let renderTask: any = null;
    let cancelled = false;

    (async () => {
      try {
        const page = await pdfDoc.getPage(currentPage);
        if (cancelled || !canvasRef.current) return;
        const deviceScale = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
        const viewport = page.getViewport({
          scale: zoom * 1.35 * deviceScale,
          rotation: ((rotation % 360) + 360) % 360,
        });
        const canvas = canvasRef.current;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        canvas.width = viewport.width;
        canvas.height = viewport.height;
        canvas.style.width = `${Math.round(viewport.width / deviceScale)}px`;
        canvas.style.height = `${Math.round(viewport.height / deviceScale)}px`;

        renderTask = page.render({ canvasContext: ctx, viewport });
        await renderTask.promise;
      } catch (err: any) {
        if (!cancelled && err?.name !== 'RenderingCancelledException') {
          setError('Unable to render PDF page.');
        }
      }
    })();

    return () => {
      cancelled = true;
      if (renderTask?.cancel) {
        try {
          renderTask.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, [pdfDoc, currentPage, zoom, rotation]);

  useEffect(() => {
    return () => {
      if (imageObjectUrl) URL.revokeObjectURL(imageObjectUrl);
    };
  }, [imageObjectUrl]);

  if (!doc) return null;

  const containerClass = inline
    ? 'border border-slate-200 rounded-2xl bg-slate-900 text-white overflow-hidden shadow-lg'
    : 'fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6';

  const cardClass = inline
    ? 'flex flex-col h-[72vh]'
    : 'bg-slate-900 text-white border border-slate-700 rounded-2xl shadow-2xl w-full max-w-6xl h-[90vh] flex flex-col overflow-hidden';

  return (
    <div className={containerClass} data-dialog={inline ? undefined : true} role={inline ? 'group' : 'dialog'} aria-modal={inline ? undefined : true} aria-label="Document Verification Viewer">
      <div className={cardClass}>
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-slate-950 border-b border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <div className="h-9 w-9 rounded-lg bg-[#0B1843] flex items-center justify-center shrink-0">
              <FileText className="h-4 w-4 text-[#D9A574]" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-white truncate">
                {title || doc.fileName}
              </p>
              <p className="text-xs text-slate-400 truncate">
                {readable(doc.docRequirementCode) || 'Uploaded document'}
                {doc.verificationStatus ? ` · ${readable(doc.verificationStatus)}` : ''}
              </p>
            </div>
          </div>

          {/* Controls Toolbar */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.25) * 100) / 100))}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium flex items-center gap-1"
              title="Zoom Out"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="px-2 text-xs font-mono text-slate-200 min-w-[48px] text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(3, Math.round((z + 0.25) * 100) / 100))}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium flex items-center gap-1"
              title="Zoom In"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setRotation(0);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium flex items-center gap-1"
              title="Reset Zoom & Rotation"
            >
              <Maximize2 className="h-3.5 w-3.5" /> Reset
            </button>

            <span className="h-5 w-px bg-slate-700 mx-1" />

            <button
              type="button"
              onClick={() => setRotation((r) => r - 90)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium flex items-center gap-1"
              title="Rotate Left 90°"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setRotation((r) => r + 90)}
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium flex items-center gap-1"
              title="Rotate Right 90°"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>

            {isPdf && numPages > 1 && (
              <>
                <span className="h-5 w-px bg-slate-700 mx-1" />
                <button
                  type="button"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs"
                  title="Previous Page"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <span className="px-2 text-xs text-slate-200">
                  Page {currentPage} / {numPages}
                </span>
                <button
                  type="button"
                  disabled={currentPage >= numPages}
                  onClick={() => setCurrentPage((p) => Math.min(numPages, p + 1))}
                  className="px-2 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-xs"
                  title="Next Page"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </>
            )}

            <span className="h-5 w-px bg-slate-700 mx-1" />

            <a
              href={viewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium flex items-center gap-1 text-slate-200"
              title="Open Original in New Tab"
            >
              <ExternalLink className="h-3.5 w-3.5" /> Open
            </a>
            <a
              href={downloadUrl}
              download={doc.fileName}
              className="px-3 py-1.5 rounded-lg bg-[#0B1843] hover:bg-[#162A63] text-xs font-semibold flex items-center gap-1.5 text-white"
            >
              <Download className="h-3.5 w-3.5" /> Download
            </a>

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="ml-1 p-1.5 rounded-lg bg-rose-900/60 hover:bg-rose-800 text-rose-100"
                title="Close Viewer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Canvas Viewport */}
        <div className="flex-1 overflow-auto bg-slate-800/80 flex items-center justify-center p-6">
          {loading ? (
            <div className="flex flex-col items-center gap-3 text-slate-300">
              <Loader2 className="h-8 w-8 animate-spin text-[#8A5F38]" />
              <p className="text-sm font-medium">Loading...</p>
            </div>
          ) : error ? (
            <div className="max-w-md bg-rose-950/70 border border-rose-700/60 rounded-xl p-5 text-center space-y-2">
              <AlertCircle className="h-8 w-8 text-rose-400 mx-auto" />
              <p className="text-sm font-semibold text-rose-100">{error}</p>
              <a
                href={downloadUrl}
                download={doc.fileName}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 text-xs text-white hover:bg-slate-700"
              >
                <Download className="h-3.5 w-3.5" /> Download File Directly
              </a>
            </div>
          ) : isPdf ? (
            <div className="bg-white shadow-2xl rounded-sm overflow-hidden">
              <canvas ref={canvasRef} className="block" />
            </div>
          ) : imageObjectUrl ? (
            <div className="flex items-center justify-center">
              <img
                src={imageObjectUrl}
                alt={doc.fileName}
                style={{
                  transform: `scale(${zoom}) rotate(${rotation}deg)`,
                  transformOrigin: 'center center',
                  transition: 'transform 150ms ease',
                  maxWidth: zoom === 1 ? '100%' : 'none',
                  maxHeight: zoom === 1 ? '76vh' : 'none',
                }}
                className="object-contain shadow-2xl rounded bg-white"
              />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
