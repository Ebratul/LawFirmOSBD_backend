import { describe, expect, it } from 'vitest';
import { parseEnv } from '../../src/config/env.js';

const valid = {
  DATABASE_URL: 'postgresql://app:pw@localhost:5432/db',
  APP_SECRET: 'x'.repeat(32),
};

describe('parseEnv', () => {
  it('applies defaults to optional variables', () => {
    expect(parseEnv(valid)).toMatchObject({ PORT: 5000, CORS_ORIGINS: ['http://localhost:3000'] });
  });

  it('splits a comma-separated origin list', () => {
    const { CORS_ORIGINS } = parseEnv({ ...valid, CORS_ORIGINS: 'https://a.test, https://b.test' });
    expect(CORS_ORIGINS).toEqual(['https://a.test', 'https://b.test']);
  });

  it.each([
    { DATABASE_URL: undefined },
    { DATABASE_URL: 'mysql://localhost/db' },
    { APP_SECRET: 'too short' },
    { PORT: 'abc' },
    { PORT: '70000' },
    { CORS_ORIGINS: '*' },
    { NODE_ENV: 'prod' },
  ])('rejects invalid configuration %o', (change) => {
    expect(() => parseEnv({ ...valid, ...change } as NodeJS.ProcessEnv)).toThrow(
      'Invalid environment configuration',
    );
  });

  it('refuses to print login codes or use the example secret in production', () => {
    const start = () => parseEnv({ ...valid, APP_SECRET: 'development-'.padEnd(40, 'x'), NODE_ENV: 'production' });
    expect(start).toThrow(/SMS_DRIVER/);
    expect(start).toThrow(/APP_SECRET/);
  });
});
