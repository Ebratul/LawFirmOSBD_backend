import { logger } from '../config/logger.js';

/**
 * The provider refused the message, so it certainly was not delivered and may be sent again.
 * A real provider must throw this only then. After a timeout nobody knows, so it throws any other error.
 */
export class SmsRejected extends Error {}

/**
 * What a provider charges for. Plain English holds 160 letters, or 153 each in a longer text. One Bangla letter
 * turns the whole text to Unicode: 70, or 67 each. The signs left out of the pattern count double, so they go to Unicode here.
 * The frontend shows the same number in `src/lib/sms.ts`.
 */
export function smsParts(text: string): number {
  const [single, each] = /^[\n !-Z_a-z]*$/.test(text) ? [160, 153] : [70, 67];
  return text.length <= single ? 1 : Math.ceil(text.length / each);
}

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
