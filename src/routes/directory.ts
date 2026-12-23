import { Router, type Response } from 'express';
import type { PrismaClient } from '../generated/prisma/client.js';
import { citiesInState, ownersInCity, statesWithOwners } from '../profiles/directory.js';
import { formatLocation } from '../profiles/format.js';
import { stateName } from '../profiles/us-states.js';
import { pageNumber } from './params.js';

function stateNotFound(res: Response) {
  res.status(404).render('error', {
    title: 'State not found',
    message: 'Use a two-letter US state code, such as TX.',
  });
}

export function directoryRoutes(prisma: PrismaClient): Router {
  const router = Router();

  router.get('/directory', async (_req, res) => {
    res.render('directory-states', { states: await statesWithOwners(prisma) });
  });

  router.get('/directory/:state', async (req, res) => {
    const code = req.params.state.toUpperCase();
    const name = stateName(code);
    if (!name) return stateNotFound(res);
    res.render('directory-cities', {
      code,
      stateName: name,
      cities: await citiesInState(prisma, code),
    });
  });

  router.get('/directory/:state/:city', async (req, res) => {
    const code = req.params.state.toUpperCase();
    const name = stateName(code);
    if (!name) return stateNotFound(res);
    const page = pageNumber(req.query.page);
    const found = await ownersInCity(prisma, code, req.params.city.trim(), page);
    const cityName = found.cityName ?? req.params.city.trim();
    res.render('directory-owners', {
      code,
      stateName: name,
      cityName,
      page,
      hasNext: found.hasNext,
      results: found.owners.map((o) => ({ ...o, location: formatLocation(o.city, o.state) })),
      pageBase: `/directory/${code}/${encodeURIComponent(cityName)}`,
    });
  });

  return router;
}
