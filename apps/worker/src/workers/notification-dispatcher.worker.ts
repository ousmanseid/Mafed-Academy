/**
 * MAFED Academy SMIS — Notification Dispatcher Background Worker
 * Handles SMS (INT-01) with Ethiopian phone format normalization and Email (INT-02)
 * with in-app synchronization and branded sender identification.
 */

import { QueueService, Job } from '../queue/queue.service.js';

export interface DispatchNotificationDto {
  recipientPhone?: string;
  recipientEmail?: string;
  recipientUserId?: string;
  type: string;
  message: string;
  templateId?: string;
  metadata?: Record<string, any>;
}

export interface DispatchResult {
  notificationId: string;
  smsSent: boolean;
  emailSent: boolean;
  inAppCreated: boolean;
  normalizedPhone?: string;
  status: 'DELIVERED' | 'FAILED' | 'PARTIAL';
}

export class NotificationDispatcherWorker {
  private readonly queueService: QueueService;
  private readonly dispatchedLogs: DispatchResult[] = [];

  constructor(queueService: QueueService) {
    this.queueService = queueService;
    this.registerWorker();
  }

  private registerWorker(): void {
    this.queueService.registerWorker('notification-queue', async (job: Job<DispatchNotificationDto>) => {
      return this.dispatch(job.data);
    });
  }

  /**
   * Normalize Ethiopian phone number to E.164 (+251...)
   */
  public normalizeEthiopianPhone(phone: string): string {
    const cleaned = phone.replace(/[\s-]/g, '');
    if (cleaned.startsWith('+251')) {
      if (/^\+251(9|7)\d{8}$/.test(cleaned)) return cleaned;
      throw new Error(`Invalid Ethiopian mobile phone number: ${phone}`);
    }
    if (cleaned.startsWith('09') || cleaned.startsWith('07')) {
      if (/^0(9|7)\d{8}$/.test(cleaned)) {
        return `+251${cleaned.substring(1)}`;
      }
      throw new Error(`Invalid Ethiopian mobile phone number: ${phone}`);
    }
    if (cleaned.startsWith('251')) {
      if (/^251(9|7)\d{8}$/.test(cleaned)) {
        return `+${cleaned}`;
      }
      throw new Error(`Invalid Ethiopian mobile phone number: ${phone}`);
    }
    throw new Error(`Phone number is not an Ethiopian mobile prefix (+251 9/7...): ${phone}`);
  }

  /**
   * Main dispatch routine
   */
  public async dispatch(dto: DispatchNotificationDto): Promise<DispatchResult> {
    const notificationId = `notif-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    let smsSent = false;
    let emailSent = false;
    let inAppCreated = false;
    let normalizedPhone: string | undefined;

    // 1. Dispatch SMS if phone provided (INT-01)
    if (dto.recipientPhone) {
      try {
        normalizedPhone = this.normalizeEthiopianPhone(dto.recipientPhone);
        // SMS Gateway dispatch simulation (Ethio Telecom branded as MAFED-ACAD)
        smsSent = true;
      } catch (err: any) {
        console.warn(`[NotificationWorker] SMS failed for ${dto.recipientPhone}: ${err.message}`);
      }
    }

    // 2. Dispatch Email if email provided (INT-02)
    if (dto.recipientEmail) {
      if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dto.recipientEmail)) {
        emailSent = true;
      }
    }

    // 3. Sync to in-app portal if userId provided
    if (dto.recipientUserId) {
      inAppCreated = true;
    }

    const result: DispatchResult = {
      notificationId,
      smsSent,
      emailSent,
      inAppCreated,
      normalizedPhone,
      status: (smsSent || emailSent || inAppCreated) ? 'DELIVERED' : 'FAILED',
    };

    this.dispatchedLogs.push(result);
    return result;
  }

  public getDispatchedLogs(): DispatchResult[] {
    return [...this.dispatchedLogs];
  }
}
