import { Router } from 'express';

/** Signed-in landing page. The feed (T16) replaces its content. */
export function homeRoutes(): Router {
  const router = Router();
  router.get('/', (_req, res) => {
    res.render('home');
  });
  return router;
}
