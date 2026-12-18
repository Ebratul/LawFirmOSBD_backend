import { z } from 'zod';

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(5000),
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    APP_SECRET: z.string().min(32),
    APP_URL: z.url().default('http://localhost:3000'),
    CORS_ORIGINS: z
      .string()
      .default('http://localhost:3000')
      .transform((value) => value.split(',').map((origin) => origin.trim()).filter(Boolean))
      .pipe(z.array(z.url()).min(1)),
    TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
    /** Cloudflare R2: https://<account id>.r2.cloudflarestorage.com. Any storage that speaks S3 works. */
    STORAGE_ENDPOINT: z.url({ protocol: /^https?$/ }),
    STORAGE_BUCKET: z.string().min(3),
    STORAGE_ACCESS_KEY_ID: z.string().min(1),
    STORAGE_SECRET_ACCESS_KEY: z.string().min(1),
    SMS_DRIVER: z.enum(['console']).default('console'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  })
  .refine((value) => value.NODE_ENV !== 'production' || value.SMS_DRIVER !== 'console', {
    path: ['SMS_DRIVER'],
    message: 'The console driver prints login codes. Connect a real SMS provider for production.',
  })
  .refine((value) => value.NODE_ENV !== 'production' || value.STORAGE_ENDPOINT.startsWith('https:'), {
    path: ['STORAGE_ENDPOINT'],
    message: 'Client files must travel encrypted. Use https in production.',
  })
  .refine((value) => value.NODE_ENV !== 'production' || !value.APP_SECRET.startsWith('development-'), {
    path: ['APP_SECRET'],
    message: 'The example secret is public. Generate a new one for production.',
  });

export type Env = z.infer<typeof envSchema>;

/** Throws at startup when configuration is invalid, so a bad deploy never serves traffic. */
export function parseEnv(source: NodeJS.ProcessEnv): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    throw new Error(`Invalid environment configuration:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}

export const env = parseEnv(process.env);
