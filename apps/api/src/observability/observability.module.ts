import { Global, Module } from '@nestjs/common';
import { PerformanceMetrics } from './performance-metrics.service.js';
import { PerformanceMonitorService } from './performance-monitor.service.js';
import { RequestMetricsMiddleware } from './request-metrics.middleware.js';
import { ObservabilityController } from './observability.controller.js';

@Global()
@Module({
  controllers: [ObservabilityController],
  providers: [PerformanceMetrics, PerformanceMonitorService, RequestMetricsMiddleware],
  exports: [PerformanceMetrics, PerformanceMonitorService],
})
export class ObservabilityModule {}
