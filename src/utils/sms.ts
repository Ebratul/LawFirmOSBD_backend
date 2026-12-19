import { logger } from '../config/logger.js';

/**
 * The provider refused the message, so it certainly was not delivered and may be sent again.
 * A real provider must throw this only then. After a timeout nobody knows, so it throws any other error.
 */
export class SmsRejected extends Error {}

/** What a provider charges for. One Bangla letter turns the whole text to Unicode: 70 letters, or 67 each in a longer one. */
export const smsParts = (text: string): number => (text.length <= 70 ? 1 : Math.ceil(text.length / 67));

/** Replace `send` with a real provider before production. */
export const sms = {
  async send(to: string, text: string): Promise<void> {
    process.stdout.write(`\n[DEV SMS] ${to}\n${text}\n\n`);
  },
};

/** Sends without making the caller wait, so response time does not reveal whether an SMS was sent. */
export function sendSms(to: string, text: string): void {
  sms.send(to, text).catch((error: unknown) => logger.error({ err: error }, 'SMS failed'));
}
