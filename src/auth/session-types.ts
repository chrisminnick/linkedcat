import 'express-session';

declare module 'express-session' {
  interface SessionData {
    userId?: number;
    csrfToken?: string;
    /** A one-time message shown on the next page (then removed). */
    flash?: string;
  }
}
