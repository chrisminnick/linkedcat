import { createApp } from './app.js';
import { createPrismaClient } from './db.js';

const port = Number(process.env.PORT ?? 3000);
const prisma = createPrismaClient();

createApp({ prisma }).listen(port, () => {
  console.log(`LinkedCat listening on http://localhost:${port}`);
});
