import { defineConfig } from 'prisma/config';
import { directDatabaseUrl } from './src/config.js';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: { url: directDatabaseUrl() },
});
