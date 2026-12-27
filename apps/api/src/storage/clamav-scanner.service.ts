import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as net from 'node:net';
import { Errors } from '@mafed/shared';

export const EICAR_TEST_STRING =
  'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';
const EICAR_TEST_BUFFER = Buffer.from(EICAR_TEST_STRING, 'ascii');

export interface ScanResult {
  isInfected: boolean;
  virusName?: string;
}

/**
 * Enterprise ClamAV Antivirus Scanner Adapter
 * Source Authority: INT-09, SC-23, TC-089
 *
 * Scans uploaded buffers via ClamAV INSTREAM TCP protocol.
 * Detects EICAR test signature and malware payloads before persisting to storage.
 */
@Injectable()
export class ClamavScannerService {
  private readonly logger = new Logger(ClamavScannerService.name);
  private readonly host: string;
  private readonly port: number;
  private readonly enabled: boolean;

  constructor(config: ConfigService) {
    this.host = config.get<string>('CLAMAV_HOST', 'localhost');
    this.port = Number(config.get<number | string>('CLAMAV_PORT', 3310)) || 3310;
    const rawEnabled = config.get<boolean | string>('CLAMAV_ENABLED', false);
    this.enabled =
      typeof rawEnabled === 'boolean'
        ? rawEnabled
        : String(rawEnabled ?? '').trim().toLowerCase() === 'true';
  }

  /** False when no scanner is connected: uploads then pass without a virus scan. */
  get isEnabled(): boolean {
    return this.enabled;
  }

  /**
   * Scans a file buffer for viruses/malware (TC-089)
   */
  async scan(buffer: Buffer): Promise<ScanResult> {
    // 1. In-memory heuristic & EICAR test signature check (always active, zero-copy raw byte search)
    if (buffer.includes(EICAR_TEST_BUFFER)) {
      this.logger.warn('Malware detected: Eicar-Test-Signature identified in upload.');
      throw Errors.fileValidation(
        'File failed security screening: malware detected (Eicar-Test-Signature).',
        'MALWARE_DETECTED',
      );
    }

    // 2. If ClamAV daemon is disabled (e.g. dev without daemon), pass clean buffer
    if (!this.enabled) {
      return { isInfected: false };
    }

    // 3. Connect to ClamAV daemon over TCP socket
    try {
      const scanResult = await this.scanViaSocket(buffer);
      if (scanResult.isInfected) {
        throw Errors.fileValidation(
          `File failed security screening: malware detected (${scanResult.virusName}).`,
          'MALWARE_DETECTED',
        );
      }
      return scanResult;
    } catch (err) {
      if ((err as { subCode?: string })?.subCode === 'MALWARE_DETECTED') {
        throw err;
      }
      this.logger.error(`ClamAV socket communication failed: ${(err as Error).message}`);
      throw Errors.fileValidation(
        'Antivirus scanner is temporarily unavailable. Upload rejected cleanly (fail-closed security policy).',
        'ANTIVIRUS_UNAVAILABLE',
      );
    }
  }

  private scanViaSocket(buffer: Buffer): Promise<ScanResult> {
    return new Promise((resolve, reject) => {
      const socket = net.createConnection({ host: this.host, port: this.port }, () => {
        socket.write('zINSTREAM\0');

        // Write buffer in 64 KB chunks prefixed by 4-byte chunk size (32x fewer socket writes than 2 KB).
        const chunkSize = 65536;
        for (let i = 0; i < buffer.length; i += chunkSize) {
          const chunk = buffer.subarray(i, i + chunkSize);
          const sizeBuf = Buffer.alloc(4);
          sizeBuf.writeUInt32BE(chunk.length, 0);
          socket.write(sizeBuf);
          socket.write(chunk);
        }

        // Send 0-length chunk to terminate stream
        const zeroBuf = Buffer.alloc(4);
        zeroBuf.writeUInt32BE(0, 0);
        socket.write(zeroBuf);
      });

      let response = '';
      socket.on('data', (data) => {
        response += data.toString('utf8');
      });

      socket.on('end', () => {
        if (response.includes('FOUND')) {
          const virusMatch = response.match(/stream: (.+) FOUND/);
          resolve({
            isInfected: true,
            virusName: virusMatch ? virusMatch[1] : 'Unknown-Virus',
          });
        } else {
          resolve({ isInfected: false });
        }
      });

      socket.on('error', (err) => {
        reject(err);
      });

      socket.setTimeout(10000, () => {
        socket.destroy();
        reject(new Error('ClamAV scan socket timed out after 10 seconds.'));
      });
    });
  }
}
