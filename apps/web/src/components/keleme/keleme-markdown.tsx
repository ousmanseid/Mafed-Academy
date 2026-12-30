'use client';

import React, { useState } from 'react';
import { Check, Copy, Terminal } from 'lucide-react';
import { cn } from '@/lib/utils';

const CODE_KEYWORDS = new Set([
  'const',
  'let',
  'var',
  'function',
  'return',
  'async',
  'await',
  'if',
  'else',
  'for',
  'while',
  'switch',
  'case',
  'break',
  'try',
  'catch',
  'finally',
  'throw',
  'new',
  'class',
  'extends',
  'import',
  'from',
  'export',
  'default',
  'type',
  'interface',
  'def',
  'print',
  'True',
  'False',
  'None',
  'true',
  'false',
  'null',
  'undefined',
  'SELECT',
  'FROM',
  'WHERE',
  'JOIN',
  'INNER',
  'LEFT',
  'ORDER',
  'BY',
  'GROUP',
  'INSERT',
  'INTO',
  'UPDATE',
]);

function highlightCodeLine(line: string): React.ReactNode[] {
  const tokenRe =
    /(\/\/.*$|#.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`|\b\d+(?:\.\d+)?\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let m: RegExpExecArray | null;
  let keyIdx = 0;

  while ((m = tokenRe.exec(line)) !== null) {
    if (m.index > lastIndex) {
      nodes.push(line.slice(lastIndex, m.index));
    }
    const tok = m[0];
    if (tok.startsWith('//') || tok.startsWith('#')) {
      nodes.push(
        <span key={keyIdx++} className="text-slate-500 italic">
          {tok}
        </span>,
      );
    } else if (tok.startsWith('"') || tok.startsWith("'") || tok.startsWith('`')) {
      nodes.push(
        <span key={keyIdx++} className="text-emerald-300">
          {tok}
        </span>,
      );
    } else if (/^\d/.test(tok)) {
      nodes.push(
        <span key={keyIdx++} className="text-amber-300">
          {tok}
        </span>,
      );
    } else if (CODE_KEYWORDS.has(tok)) {
      nodes.push(
        <span key={keyIdx++} className="text-sky-300 font-semibold">
          {tok}
        </span>,
      );
    } else {
      nodes.push(tok);
    }
    lastIndex = m.index + tok.length;
  }

  if (lastIndex < line.length) {
    nodes.push(line.slice(lastIndex));
  }
  return nodes.length > 0 ? nodes : [line];
}

function CodeBlockCard({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard?.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback unsupported
    }
  };

  const lines = code.replace(/\n$/, '').split('\n');

  return (
    <div className="my-2.5 rounded-xl overflow-hidden border border-slate-800 bg-[#0d1526] text-slate-100 shadow-sm">
      <div className="flex items-center justify-between px-3 py-1.5 bg-[#15203b] border-b border-slate-800 text-[11px] text-slate-300">
        <span className="inline-flex items-center gap-1.5 font-mono uppercase tracking-wide text-[10px]">
          <Terminal className="w-3 h-3 text-[#DFB478]" />
          {lang || 'code'}
        </span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[10px] font-medium text-slate-200 transition-colors cursor-pointer"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? 'Copied' : 'Copy code'}</span>
        </button>
      </div>
      <pre className="p-3 overflow-x-auto text-[12px] leading-relaxed font-mono">
        <code>
          {lines.map((line, i) => (
            <div key={i} className="whitespace-pre">
              {highlightCodeLine(line)}
            </div>
          ))}
        </code>
      </pre>
    </div>
  );
}

function formatMathExpression(expr: string): string {
  return expr
    .replace(/\\times\b/g, '×')
    .replace(/\\div\b/g, '÷')
    .replace(/\\cdot\b/g, '·')
    .replace(/\\pm\b/g, '±')
    .replace(/\\leq\b/g, '≤')
    .replace(/\\geq\b/g, '≥')
    .replace(/\\neq\b/g, '≠')
    .replace(/\\approx\b/g, '≈')
    .replace(/\\sqrt\{([^}]+)\}/g, '√($1)')
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '($1 / $2)');
}

function renderInline(text: string): React.ReactNode[] {
  const inlineRe =
    /(\[[^\]]+\]\((?:https?:\/\/|\/)[^)\s]+\)|`[^`]+`|\*\*[^*]+\*\*|__[^_]+__|~~[^~]+~~|\*[^*\n]+\*|\$[^$\n]+\$|\\\([^)]+\\\))/g;
  const out: React.ReactNode[] = [];
  let last = 0;
  let m: RegExpExecArray | null;
  let k = 0;

  while ((m = inlineRe.exec(text)) !== null) {
    if (m.index > last) {
      out.push(text.slice(last, m.index));
    }
    const tok = m[0];
    if (tok.startsWith('[') && tok.includes('](')) {
      const splitIdx = tok.indexOf('](');
      const label = tok.slice(1, splitIdx);
      const href = tok.slice(splitIdx + 2, -1);
      const isExternal = href.startsWith('http');
      out.push(
        <a
          key={k++}
          href={href}
          target={isExternal ? '_blank' : undefined}
          rel={isExternal ? 'noopener noreferrer' : undefined}
          className="text-[#0B1843] underline decoration-[#DFB478] underline-offset-2 font-medium hover:text-[#540518]"
        >
          {label}
        </a>,
      );
    } else if (tok.startsWith('`')) {
      out.push(
        <code
          key={k++}
          className="px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200/80 text-[#0B1843] font-mono text-[0.9em]"
        >
          {tok.slice(1, -1)}
        </code>,
      );
    } else if (tok.startsWith('**') || tok.startsWith('__')) {
      out.push(
        <strong key={k++} className="font-semibold text-slate-900">
          {renderInline(tok.slice(2, -2))}
        </strong>,
      );
    } else if (tok.startsWith('~~')) {
      out.push(
        <del key={k++} className="line-through text-slate-500">
          {tok.slice(2, -2)}
        </del>,
      );
    } else if (tok.startsWith('*')) {
      out.push(
        <em key={k++} className="italic text-slate-700">
          {renderInline(tok.slice(1, -1))}
        </em>,
      );
    } else if (tok.startsWith('$') || tok.startsWith('\\(')) {
      const inner = tok.startsWith('$') ? tok.slice(1, -1) : tok.slice(2, -2);
      out.push(
        <span
          key={k++}
          className="px-1.5 py-0.5 rounded bg-[#F2F4FA] text-[#0B1843] font-mono text-[0.92em]"
        >
          {formatMathExpression(inner)}
        </span>,
      );
    }
    last = m.index + tok.length;
  }

  if (last < text.length) {
    out.push(text.slice(last));
  }
  return out;
}

function isTableRow(line: string): boolean {
  const trimmed = line.trim();
  return trimmed.includes('|') && trimmed.split('|').length >= 3;
}

function isTableSeparator(line: string): boolean {
  return /^\|?(\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?$/.test(line.trim());
}

function parseTableCells(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

/**
 * Clean ChatGPT-style Markdown renderer supporting headings, nested lists, GFM tables,
 * syntax-highlighted fenced code blocks with copy button, blockquotes, and math blocks.
 */
export function KelemeMarkdownContent({
  text,
  isStreaming = false,
  className,
}: {
  text: string;
  isStreaming?: boolean;
  className?: string;
}) {
  const content = String(text || '');
  const segments = content.split(/(```[a-zA-Z0-9_-]*\n[\s\S]*?(?:```|$)|\$\$[\s\S]*?\$\$|\\\[[\s\S]*?\\\])/g);

  return (
    <div className={cn('space-y-2.5 text-[13.5px] leading-relaxed text-slate-800 break-words', className)}>
      {segments.map((seg, segIdx) => {
        if (!seg) return null;

        if (seg.startsWith('```')) {
          const firstNewline = seg.indexOf('\n');
          const lang = firstNewline > 3 ? seg.slice(3, firstNewline).trim() : '';
          const body = firstNewline >= 0 ? seg.slice(firstNewline + 1).replace(/```$/, '') : seg.slice(3);
          return <CodeBlockCard key={segIdx} lang={lang} code={body} />;
        }

        if ((seg.startsWith('$$') && seg.endsWith('$$')) || (seg.startsWith('\\[') && seg.endsWith('\\]'))) {
          const inner = seg.slice(2, -2).trim();
          return (
            <div
              key={segIdx}
              className="my-2 px-4 py-2.5 rounded-xl bg-[#F2F4FA] border border-[#D4DCF0] font-mono text-center text-[#0B1843] overflow-x-auto"
            >
              {formatMathExpression(inner)}
            </div>
          );
        }

        const lines = seg.split(/\r?\n/);
        const blocks: React.ReactNode[] = [];
        let i = 0;

        while (i < lines.length) {
          const line = lines[i]!;
          const trimmed = line.trim();

          if (!trimmed) {
            i++;
            continue;
          }

          if (/^---+$|^\*\*\*+$/.test(trimmed)) {
            blocks.push(<hr key={`${segIdx}-hr-${i}`} className="border-slate-200 my-2" />);
            i++;
            continue;
          }

          // Headings (# .. ####)
          const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
          if (headingMatch) {
            const level = headingMatch[1]!.length;
            const label = headingMatch[2]!;
            const cls =
              level === 1
                ? 'text-base font-bold text-[#0B1843] mt-3 mb-1'
                : level === 2
                  ? 'text-[14.5px] font-bold text-[#0B1843] mt-2.5 mb-1'
                  : 'text-[13.5px] font-semibold text-slate-900 mt-2 mb-0.5';
            blocks.push(
              <div key={`${segIdx}-h-${i}`} className={cls}>
                {renderInline(label)}
              </div>,
            );
            i++;
            continue;
          }

          // GFM Table
          if (i + 1 < lines.length && isTableRow(line) && isTableSeparator(lines[i + 1]!)) {
            const headers = parseTableCells(line);
            i += 2;
            const rows: string[][] = [];
            while (i < lines.length && isTableRow(lines[i]!)) {
              rows.push(parseTableCells(lines[i]!));
              i++;
            }
            blocks.push(
              <div key={`${segIdx}-tbl-${i}`} className="my-2 overflow-x-auto rounded-xl border border-slate-200" tabIndex={0} role="group" aria-label="Table, scrolls sideways">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-[#F2F4FA] text-[#0B1843] font-semibold">
                    <tr>
                      {headers.map((h, hi) => (
                        <th key={hi} className="px-3 py-2 border-b border-slate-200 whitespace-nowrap">
                          {renderInline(h)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {rows.map((row, ri) => (
                      <tr key={ri} className="hover:bg-slate-50/70">
                        {headers.map((_, ci) => (
                          <td key={ci} className="px-3 py-2 text-slate-700">
                            {renderInline(row[ci] ?? '')}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>,
            );
            continue;
          }

          // Blockquote
          if (trimmed.startsWith('>')) {
            const quoteLines: string[] = [];
            while (i < lines.length && lines[i]!.trim().startsWith('>')) {
              quoteLines.push(lines[i]!.trim().replace(/^>\s?/, ''));
              i++;
            }
            blocks.push(
              <blockquote
                key={`${segIdx}-bq-${i}`}
                className="border-l-3 border-[#DFB478] bg-slate-50 pl-3 py-1.5 pr-2 rounded-r-lg text-slate-700 italic"
              >
                {renderInline(quoteLines.join(' '))}
              </blockquote>,
            );
            continue;
          }

          // Unordered list (-, *, •)
          if (/^[-*•]\s+/.test(trimmed)) {
            const items: string[] = [];
            while (i < lines.length && /^\s*[-*•]\s+/.test(lines[i]!)) {
              items.push(lines[i]!.replace(/^\s*[-*•]\s+/, ''));
              i++;
            }
            blocks.push(
              <ul key={`${segIdx}-ul-${i}`} className="list-disc pl-5 space-y-1">
                {items.map((item, li) => (
                  <li key={li}>{renderInline(item)}</li>
                ))}
              </ul>,
            );
            continue;
          }

          // Ordered list (1. 2.)
          if (/^\d+\.\s+/.test(trimmed)) {
            const items: string[] = [];
            while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i]!)) {
              items.push(lines[i]!.replace(/^\s*\d+\.\s+/, ''));
              i++;
            }
            blocks.push(
              <ol key={`${segIdx}-ol-${i}`} className="list-decimal pl-5 space-y-1">
                {items.map((item, li) => (
                  <li key={li}>{renderInline(item)}</li>
                ))}
              </ol>,
            );
            continue;
          }

          // Paragraph block
          const paraLines: string[] = [];
          while (
            i < lines.length &&
            lines[i]!.trim() !== '' &&
            !/^#{1,4}\s+/.test(lines[i]!.trim()) &&
            !/^[-*•]\s+/.test(lines[i]!.trim()) &&
            !/^\d+\.\s+/.test(lines[i]!.trim()) &&
            !lines[i]!.trim().startsWith('>') &&
            !(i + 1 < lines.length && isTableRow(lines[i]!) && isTableSeparator(lines[i + 1]!))
          ) {
            paraLines.push(lines[i]!);
            i++;
          }

          blocks.push(
            <p key={`${segIdx}-p-${i}`} className="leading-relaxed">
              {paraLines.map((pl, pi) => (
                <React.Fragment key={pi}>
                  {renderInline(pl)}
                  {pi < paraLines.length - 1 ? <br /> : null}
                </React.Fragment>
              ))}
            </p>,
          );
        }

        return <React.Fragment key={segIdx}>{blocks}</React.Fragment>;
      })}

      {isStreaming && (
        <span
          aria-hidden="true"
          className="inline-block w-2 h-4 ml-1 align-middle bg-[#0B1843] rounded-xs animate-pulse"
        />
      )}
    </div>
  );
}

export function KelemeTypingDots({ label }: { label?: string | null }) {
  return (
    <div className="inline-flex items-center gap-2 text-xs text-slate-500 py-1" role="status">
      <span className="inline-flex items-center gap-1">
        <span className="w-1.5 h-1.5 rounded-full bg-[#0B1843] animate-bounce [animation-delay:-0.25s]" />
        <span className="w-1.5 h-1.5 rounded-full bg-[#540518] animate-bounce [animation-delay:-0.12s]" />
        <span className="w-1.5 h-1.5 rounded-full bg-[#DFB478] animate-bounce" />
      </span>
      <span>{label || 'Keleme is thinking...'}</span>
    </div>
  );
}
