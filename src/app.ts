import { randomUUID } from 'node:crypto';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { errorHandler } from './middlewares/error-handler.js';
import { notFound } from './middlewares/not-found.js';
import { browserKey, limitRequests } from './middlewares/rate-limit.js';
import { verifyOrigin } from './middlewares/verify-origin.js';
import { createApiRouter } from './modules/index.js';

/** `rateLimits: false` is for tests that send many requests from one address. */
export function createApp({ rateLimits = true }: { rateLimits?: boolean } = {}): Express {
  const app = express();
  app.set('trust proxy', env.TRUST_PROXY);
  app.set('rate limits', rateLimits);

  app.use(
    pinoHttp({
      logger,
      // The part after "?" can hold a client's name or phone, typed into a search.
      serializers: { req: ({ id, method, url }: { id: string; method: string; url: string }) => ({ id, method, url: url.split('?')[0] }) },
      genReqId: (_req, res) => {
        const id = randomUUID();
        res.setHeader('X-Request-Id', id);
        return id;
      },
    }),
  );
  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGINS, credentials: true }));
  // Mobile networks here put thousands of people behind one address, so a signed-in browser has its own
  // allowance. The larger one per address still stops a flood, also one that invents new cookies.
  app.use(limitRequests({ windowMinutes: 1, limit: 5000 }));
  app.use(cookieParser());
  app.use(limitRequests({ windowMinutes: 1, limit: 600, key: browserKey }));
  app.use(verifyOrigin);
  app.use(express.json({ limit: '100kb' }));

  app.use('/api/v1', createApiRouter());

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
