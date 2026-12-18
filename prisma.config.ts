import { defineConfig } from 'prisma/config';

// Migrations run as the table owner. The API uses DATABASE_URL, a restricted role.
export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: { url: process.env.DATABASE_OWNER_URL ?? '' },
});
