import { Controller, Get } from '@nestjs/common';
import {
  HealthCheck,
  HealthCheckResult,
  HealthCheckService,
  HealthIndicatorResult,
  MemoryHealthIndicator,
} from '@nestjs/terminus';

@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly memory: MemoryHealthIndicator,
  ) {}

  /**
   * Liveness Probe
   * Indicates whether the application process is live and running.
   * Kubernetes/Docker restarts container if this fails.
   */
  @Get()
  @HealthCheck()
  checkLiveness(): Promise<HealthCheckResult> {
    return this.health.check([
      (): Promise<HealthIndicatorResult> => Promise.resolve({ app: { status: 'up' } }),
    ]);
  }

  /**
   * Readiness Probe
   * Indicates whether the application is ready to accept incoming traffic.
   * Evaluates memory limits and system vital metrics.
   */
  @Get('ready')
  @HealthCheck()
  checkReadiness(): Promise<HealthCheckResult> {
    return this.health.check([
      // Check that heap usage does not exceed 1024MB (production container threshold)
      (): Promise<HealthIndicatorResult> =>
        this.memory.checkHeap('memory_heap', 1024 * 1024 * 1024),
      // Check that RSS usage does not exceed 1536MB
      (): Promise<HealthIndicatorResult> => this.memory.checkRSS('memory_rss', 1536 * 1024 * 1024),
    ]);
  }
}
