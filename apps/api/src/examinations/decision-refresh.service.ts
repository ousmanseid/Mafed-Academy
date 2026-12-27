import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { AcademicProgressionService } from './academic-progression.service.js';

/** After a start, decisions stored under an earlier promotion rule are evaluated again (see refreshOutdatedDecisions). */
@Injectable()
export class DecisionRefreshService implements OnModuleInit {
  private readonly logger = new Logger(DecisionRefreshService.name);

  constructor(private readonly progression: AcademicProgressionService) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    setTimeout(() => void this.run(), 10_000).unref?.();
  }

  async run() {
    try {
      const count = await this.progression.refreshOutdatedDecisions();
      if (count > 0) this.logger.log(`${count} annual decisions evaluated again under the current promotion rule.`);
    } catch (err) {
      this.logger.warn(`Annual decisions could not be refreshed: ${(err as Error)?.message ?? err}`);
    }
  }
}
