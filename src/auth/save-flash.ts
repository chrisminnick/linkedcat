import type { RequestHandler, Response } from 'express';

/**
 * Finishes saving the session before a redirect that carries a flash message.
 * Otherwise express-session sends the redirect first, and the next page can
 * load before the message is stored.
 */
export const saveFlashBeforeRedirect: RequestHandler = (req, res, next) => {
  const redirect = res.redirect.bind(res) as (...args: unknown[]) => void;
  res.redirect = ((...args: unknown[]) => {
    // The session is gone after signing out.
    if (!(req.session as typeof req.session | undefined)?.flash) return redirect(...args);
    req.session.save((err: unknown) => (err ? next(err) : redirect(...args)));
  }) as Response['redirect'];
  next();
};
