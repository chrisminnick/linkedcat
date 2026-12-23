import { Router, type Request, type Response } from 'express';
import type { PrismaClient, User } from '../generated/prisma/client.js';
import { categoryTree } from '../listings/categories.js';
import { createListing } from '../listings/listings.js';
import type { ListingErrors, ListingInput } from '../listings/validation.js';
import { US_STATES } from '../profiles/us-states.js';
import { STATUS_PENDING } from '../updates/updates.js';

const FIELDS = ['name', 'categoryId', 'description', 'state', 'city', 'url'] as const;

export function listingInput(req: Request): ListingInput {
  const body = (req.body ?? {}) as Record<string, unknown>;
  return Object.fromEntries(
    FIELDS.map((f) => [f, typeof body[f] === 'string' ? (body[f] as string) : '']),
  ) as unknown as ListingInput;
}

export async function renderListingForm(
  prisma: PrismaClient,
  res: Response,
  opts: {
    status?: number;
    values?: ListingInput;
    errors?: ListingErrors;
    action: string;
    heading: string;
    submitLabel: string;
  },
) {
  res.status(opts.status ?? 200).render('listing-form', {
    tree: await categoryTree(prisma),
    states: US_STATES,
    values: opts.values ?? {
      name: '',
      categoryId: '',
      description: '',
      state: '',
      city: '',
      url: '',
    },
    errors: opts.errors ?? {},
    action: opts.action,
    heading: opts.heading,
    submitLabel: opts.submitLabel,
  });
}

const NEW_FORM = { action: '/listings', heading: 'Add a listing', submitLabel: 'Create listing' };

export function listingRoutes(prisma: PrismaClient): Router {
  const router = Router();

  router.get('/listings/new', (_req, res) => renderListingForm(prisma, res, NEW_FORM));

  router.post('/listings', async (req, res) => {
    const values = listingInput(req);
    const result = await createListing(prisma, (res.locals.currentUser as User).id, values);
    if (!result.ok) {
      return renderListingForm(prisma, res, {
        ...NEW_FORM,
        status: 400,
        values,
        errors: result.errors,
      });
    }
    req.session.flash =
      result.status === STATUS_PENDING
        ? 'Your listing is waiting for review before others can see it.'
        : 'Your listing has been created.';
    res.redirect(303, '/listings/new');
  });

  return router;
}
