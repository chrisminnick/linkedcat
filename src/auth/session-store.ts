import session from 'express-session';
import type { PrismaClient } from '../generated/prisma/client.js';

import './session-types.js';

const DEFAULT_TTL_MS = 7 * 24 * 60 * 60 * 1000;
type Callback = (err?: unknown) => void;

function expiryOf(sess: session.SessionData): Date {
  const expires = sess.cookie?.expires;
  return expires ? new Date(expires) : new Date(Date.now() + DEFAULT_TTL_MS);
}

/** Keeps express-session data in the Session table, so sign-ins survive restarts. */
export class PrismaSessionStore extends session.Store {
  constructor(private readonly prisma: PrismaClient) {
    super();
  }

  override get(sid: string, cb: (err: unknown, sess?: session.SessionData | null) => void): void {
    this.prisma.session
      .findUnique({ where: { sid } })
      .then((row) => {
        if (!row || row.expiresAt.getTime() <= Date.now()) return cb(null, null);
        cb(null, JSON.parse(row.data) as session.SessionData);
      })
      .catch((err: unknown) => cb(err));
  }

  override set(sid: string, sess: session.SessionData, cb?: Callback): void {
    const data = JSON.stringify(sess);
    const expiresAt = expiryOf(sess);
    const userId = sess.userId ?? null;
    this.prisma.session
      .upsert({
        where: { sid },
        create: { sid, data, expiresAt, userId },
        update: { data, expiresAt, userId },
      })
      .then(() => this.prisma.session.deleteMany({ where: { expiresAt: { lte: new Date() } } }))
      .then(() => cb?.())
      .catch((err: unknown) => cb?.(err));
  }

  override destroy(sid: string, cb?: Callback): void {
    this.prisma.session
      .deleteMany({ where: { sid } })
      .then(() => cb?.())
      .catch((err: unknown) => cb?.(err));
  }

  override touch(sid: string, sess: session.SessionData, cb?: Callback): void {
    this.prisma.session
      .updateMany({ where: { sid }, data: { expiresAt: expiryOf(sess) } })
      .then(() => cb?.())
      .catch((err: unknown) => cb?.(err));
  }
}
