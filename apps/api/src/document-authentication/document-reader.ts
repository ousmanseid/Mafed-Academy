import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { Worker } from 'node:worker_threads';
import type { ReadDocument } from './document-checks.js';

const TIMEOUT_MS = 150_000;
/** The reader holds about 200 MB while loaded, so it is closed when nothing was read for a while. */
const IDLE_MS = 120_000;

/** The file itself is broken or protected, as opposed to a fault of this server. */
export class UnreadableFileError extends Error {}

/** Reads one document at a time in a separate thread. Callers must not start two reads at once. */
@Injectable()
export class DocumentReader implements OnModuleDestroy {
  private readonly logger = new Logger(DocumentReader.name);
  private worker: Worker | null = null;
  private idle: ReturnType<typeof setTimeout> | null = null;
  private jobs = 0;

  async read(file: string, mimeType: string): Promise<ReadDocument> {
    if (this.idle) clearTimeout(this.idle);
    const worker = (this.worker ??= this.start());
    const id = ++this.jobs;
    try {
      return await new Promise<ReadDocument>((resolve, reject) => {
        const timer = setTimeout(() => {
          this.stop();
          done(() => reject(new Error('Reading the document took too long.')));
        }, TIMEOUT_MS);
        const onMessage = (m: { id: number; result?: ReadDocument; error?: string }) => {
          if (m.id === id) done(() => (m.result ? resolve(m.result) : reject(new UnreadableFileError(m.error))));
        };
        const onExit = () => done(() => reject(new Error('The document reader stopped.')));
        const done = (finish: () => void) => {
          clearTimeout(timer);
          worker.off('message', onMessage);
          worker.off('exit', onExit);
          finish();
        };
        worker.on('message', onMessage);
        worker.on('exit', onExit);
        worker.postMessage({ id, file, mimeType });
      });
    } finally {
      this.idle = setTimeout(() => this.stop(), IDLE_MS);
      this.idle.unref();
    }
  }

  private start(): Worker {
    const worker = new Worker(new URL('./document-reader.worker.js', import.meta.url), { stdout: true, stderr: true });
    worker.unref();
    worker.on('error', (err) => this.logger.error(`Document reader failed: ${(err as Error)?.message}`));
    worker.on('exit', () => {
      if (this.worker === worker) this.worker = null;
    });
    return worker;
  }

  private stop(): void {
    const worker = this.worker;
    this.worker = null;
    void worker?.terminate();
  }

  onModuleDestroy(): void {
    if (this.idle) clearTimeout(this.idle);
    this.stop();
  }
}
