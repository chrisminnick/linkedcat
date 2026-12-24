import { createApp } from './app.js';
import { createPrismaClient } from './db.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

const port = Number(process.env.PORT ?? 3000);
const prisma = createPrismaClient();

const server = createApp({ prisma }).listen(port, () => {
  console.log(`LinkedCat listening on http://localhost:${port}`);
});

/** Finishes requests in progress, then exits. The host sends SIGTERM on every deploy. */
let stopping = false;
function shutDown(): void {
  if (stopping) return;
  stopping = true;
  setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT_MS).unref();
  server.close(() => {
    prisma.$disconnect().then(
      () => process.exit(0),
      (err: unknown) => {
        console.error(err);
        process.exit(1);
      },
    );
  });
}
process.on('SIGTERM', shutDown);
process.on('SIGINT', shutDown);
