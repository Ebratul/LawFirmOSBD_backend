import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globalSetup: 'tests/global-setup.ts',
    testTimeout: 20_000,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://lawfirmos_app:dev_app_password@127.0.0.1:5446/lawfirmos_test',
      APP_SECRET: 'test-secret-that-is-at-least-32-characters',
    },
  },
});
