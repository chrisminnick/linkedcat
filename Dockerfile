FROM node:24-slim

# Prisma's migration engine needs OpenSSL; certificates are for the TLS connection to Postgres.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates openssl \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# The install step generates the Prisma client, so it needs the schema and its settings.
# npm runs that step in production mode, where prisma.config.ts insists on a database
# address. Generating never connects, so a placeholder for this one command is enough.
COPY package.json package-lock.json prisma.config.ts tsconfig.json ./
COPY prisma ./prisma
COPY src/config.ts ./src/config.ts
RUN DATABASE_URL=postgresql://unused-during-build npm ci --omit=dev \
  && npm cache clean --force

COPY src ./src
COPY views ./views
COPY public ./public
COPY scripts ./scripts

ENV NODE_ENV=production
USER node

# Migrations run here because Render's pre-deploy step needs a paid plan. If one
# fails, the new version does not start and the old one keeps running.
# exec lets the server receive the stop signal directly.
CMD ["sh", "-c", "node_modules/.bin/prisma migrate deploy && exec node --import tsx src/server.ts"]
