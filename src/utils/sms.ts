import { logger } from '../config/logger.js';

/** The notification engine (Phase 4) adds a real provider, retries and a delivery log. */
export const sms = {
  async send(to: string, text: string): Promise<void> {
    process.stdout.write(`\n[DEV SMS] ${to}\n${text}\n\n`);
  },
};

/** Sends without making the caller wait, so response time does not reveal whether an SMS was sent. */
export function sendSms(to: string, text: string): void {
  sms.send(to, text).catch((error: unknown) => logger.error({ err: error }, 'SMS failed'));
}
