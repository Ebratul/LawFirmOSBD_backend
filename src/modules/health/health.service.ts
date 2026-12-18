import type { HealthStatus } from './health.interface.js';

export function getHealth(): HealthStatus {
  return { status: 'ok', uptimeSeconds: Math.floor(process.uptime()) };
}
