import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import * as fs from 'node:fs/promises';
import * as path from 'node:path';

export interface ExtractedPdfPage {
  pageNumber: number;
  text: string;
}

export interface PdfExtractionResult {
  text: string;
  pageCount: number;
  sourceHash: string;
  pages: ExtractedPdfPage[];
  charCount: number;
  warnings: string[];
}

export interface ParsedSectionBlock {
  heading: string;
  headingPath: string;
  level: number;
  content: string;
}

const MAX_PDF_BYTES = 15 * 1024 * 1024; // 15 MB limit for policy PDFs

@Injectable()
export class PdfExtractorService {
  private readonly logger = new Logger(PdfExtractorService.name);

  /**
   * Extract clean reading-order text from a PDF buffer using pdfjs-dist.
   * Strips repeating page banners/footers and computes SHA-256 checksum for version tracking.
   */
  async extractFromBuffer(buffer: Buffer | Uint8Array): Promise<PdfExtractionResult> {
    const raw = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
    if (raw.length === 0) {
      throw new BadRequestException('Uploaded PDF file is empty.');
    }
    if (raw.length > MAX_PDF_BYTES) {
      throw new BadRequestException(`PDF exceeds maximum allowed size (${MAX_PDF_BYTES / (1024 * 1024)} MB).`);
    }
    const header = raw.subarray(0, 8).toString('latin1');
    if (!header.includes('%PDF-')) {
      throw new BadRequestException('Invalid PDF file signature: file must be a valid PDF document.');
    }

    const sourceHash = createHash('sha256').update(raw).digest('hex');
    const warnings: string[] = [];

    let pdfjs: any;
    try {
      pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    } catch (err: any) {
      this.logger.error(`Failed to load pdfjs-dist: ${err?.message || err}`);
      throw new BadRequestException('PDF parser runtime is unavailable.');
    }

    let doc: any;
    try {
      const loadingTask = pdfjs.getDocument({
        data: new Uint8Array(raw),
        verbosity: 0,
        useSystemFonts: false,
      });
      doc = await loadingTask.promise;
    } catch (err: any) {
      throw new BadRequestException(`Unable to parse PDF document: ${err?.message || 'corrupted or encrypted PDF'}`);
    }

    const pages: ExtractedPdfPage[] = [];
    const pageCount = Number(doc.numPages) || 0;

    try {
      for (let pageNo = 1; pageNo <= pageCount; pageNo++) {
        const page = await doc.getPage(pageNo);
        const textContent = await page.getTextContent();
        const items = Array.isArray(textContent?.items) ? textContent.items : [];
        const lines = this.reconstructPageLines(items);
        const cleaned = this.stripRepeatingHeadersFooters(lines, pageNo).join('\n').trim();
        if (cleaned.length > 0) {
          pages.push({ pageNumber: pageNo, text: cleaned });
        }
      }
    } finally {
      if (typeof doc.destroy === 'function') {
        await doc.destroy().catch(() => {});
      }
    }

    const fullText = this.normalizeExtractedText(pages.map((p) => p.text).join('\n\n'));
    if (!fullText) {
      warnings.push('No selectable text could be extracted from this PDF (it may be scanned imagery).');
    }

    return {
      text: fullText,
      pageCount,
      sourceHash,
      pages,
      charCount: fullText.length,
      warnings,
    };
  }

  /**
   * Read and extract a PDF from an explicit safe local filesystem path.
   */
  async extractFromFilePath(filePath: string): Promise<PdfExtractionResult> {
    const resolved = path.resolve(filePath);
    const data = await fs.readFile(resolved);
    return this.extractFromBuffer(data);
  }

  /**
   * Parse document text into hierarchical heading-aware sections (Markdown or numbered headings like "8. Assessment...").
   */
  parseStructuredSections(rawText: string, fallbackTitle = 'General Policy'): ParsedSectionBlock[] {
    const text = this.normalizeExtractedText(rawText);
    if (!text) return [];

    const lines = text.split('\n');
    const blocks: ParsedSectionBlock[] = [];
    let majorHeading = fallbackTitle;
    let subHeading = '';
    let bufferLines: string[] = [];

    const flush = () => {
      const content = bufferLines.join('\n').trim();
      bufferLines = [];
      if (!content) return;
      const heading = subHeading || majorHeading;
      const headingPath = subHeading && subHeading !== majorHeading
        ? `${majorHeading} > ${subHeading}`
        : majorHeading;
      blocks.push({
        heading,
        headingPath,
        level: subHeading ? 2 : 1,
        content,
      });
    };

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line) {
        if (bufferLines.length > 0 && bufferLines[bufferLines.length - 1] !== '') {
          bufferLines.push('');
        }
        continue;
      }

      const mdMatch = line.match(/^(#{1,3})\s+(.{2,140})$/);
      if (mdMatch) {
        flush();
        const level = mdMatch[1]!.length;
        const cleanHeading = mdMatch[2]!.trim();
        if (level === 1) {
          majorHeading = cleanHeading;
          subHeading = '';
        } else {
          subHeading = cleanHeading;
        }
        continue;
      }

      // Top-level numbered or Appendix headings from Mafed institutional PDFs
      const topHeadingMatch = line.match(/^((?:[1-9]|1[0-9]|2[0-9])\.\s+[A-Z][^.!?;]{3,110}|Appendix\s+[A-Z]\.\s+[^.!?;]{3,110})$/);
      if (topHeadingMatch && !line.endsWith('.') && line.length <= 120) {
        flush();
        majorHeading = topHeadingMatch[1]!.trim();
        subHeading = '';
        continue;
      }

      // Subheadings (standalone title-cased short lines without trailing period and not a bullet)
      const isBullet = /^[•\-*]/.test(line);
      const looksSubHeading =
        !isBullet &&
        line.length >= 4 &&
        line.length <= 72 &&
        !/[.?!:;]$/.test(line) &&
        /^[A-Z][A-Za-z0-9\s/&,→–-]+$/.test(line) &&
        !line.includes('  ') &&
        line.split(/\s+/).length <= 8 &&
        this.looksLikeKnownSubsection(line);

      if (looksSubHeading) {
        flush();
        subHeading = line;
        continue;
      }

      bufferLines.push(line);
    }

    flush();
    return blocks;
  }

  private looksLikeKnownSubsection(line: string): boolean {
    return /^(Three complementary components|Knowledge priority|Major functional domains|Core identity concepts|Role and appointment scope|Applicant pathways|Current owner-confirmed|Grade-specific admission evidence|Admission\s*→|Application status|Student lifecycle|Guardian invitation|Teaching and learning|Approval chain|Tariff lifecycle|Monthly obligations|Payment state integrity|Chapa|Payment questions|Layered design|Data ownership|Important data concepts|What belongs in RAG|What must not be treated|Recommended ingestion metadata|Retrieval flow|Read tools to provide|Write\/action tools|Agent tool-selection policy|Suggested knowledge collection names|Knowledge-base maintenance)/i.test(
      line,
    );
  }

  private reconstructPageLines(items: Array<{ str?: string; transform?: number[]; hasEOL?: boolean }>): string[] {
    interface PositionedItem {
      str: string;
      x: number;
      y: number;
      hasEOL: boolean;
    }

    const positioned: PositionedItem[] = [];
    for (const item of items) {
      const str = typeof item?.str === 'string' ? item.str : '';
      if (!str.trim() && !item?.hasEOL) continue;
      const t = Array.isArray(item?.transform) ? item.transform : [1, 0, 0, 1, 0, 0];
      positioned.push({
        str,
        x: Number(t[4]) || 0,
        y: Number(t[5]) || 0,
        hasEOL: Boolean(item?.hasEOL),
      });
    }

    // Group items onto rows by Y coordinate within +/- 2.5pt tolerance
    positioned.sort((a, b) => b.y - a.y || a.x - b.x);
    const rows: Array<{ y: number; parts: PositionedItem[] }> = [];
    for (const item of positioned) {
      const existingRow = rows.find((r) => Math.abs(r.y - item.y) <= 2.5);
      if (existingRow) {
        existingRow.parts.push(item);
      } else {
        rows.push({ y: item.y, parts: [item] });
      }
    }

    return rows.map((row) => {
      row.parts.sort((a, b) => a.x - b.x);
      return row.parts
        .map((p) => p.str.trim())
        .filter(Boolean)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
    }).filter(Boolean);
  }

  private stripRepeatingHeadersFooters(lines: string[], pageNo: number): string[] {
    return lines.filter((line) => {
      if (/^Mafed Academy\s*[•·-]\s*Keleme AI RAG Knowledge Base/i.test(line)) return false;
      if (new RegExp(`^Page\\s+${pageNo}$`, 'i').test(line)) return false;
      if (/^Version\s+\d+\.\d+\s*[•·]\s*\d{1,2}\s+\w+\s+\d{4}$/i.test(line) && pageNo > 1) return false;
      return true;
    });
  }

  private normalizeExtractedText(text: string): string {
    return text
      .replace(/\u00a0/g, ' ')
      .replace(/ﬁ/g, 'fi')
      .replace(/ﬂ/g, 'fl')
      .replace(/\r\n/g, '\n')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }
}
