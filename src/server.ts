import { createApp } from './app.js';
import { db } from './config/database.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { startCleanUp } from './modules/auth/cleanup.job.js';
import { startDeletions } from './modules/firm/deletion.job.js';
import { startReminders } from './modules/reminder/reminder.job.js';

const server = createApp().listen(env.PORT, (error) => {
  if (error) {
    logger.fatal({ err: error }, 'Server failed to start');
    process.exit(1);
  }
  logger.info(`API listening on port ${env.PORT}`);
});

const stopReminders = startReminders();
const stopCleanUp = startCleanUp();
const stopDeletions = startDeletions();

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, () => {
    logger.info(`${signal} received, shutting down`);
    stopCleanUp();
    server.close(() => {
      void Promise.all([stopReminders(), stopDeletions()])
        .then(() => db.$disconnect())
        .finally(() => process.exit(0));
    });
  });
}
