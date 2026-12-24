import { Router, type Request, type Response } from 'express';
import type { PrismaClient, User } from '../generated/prisma/client.js';
import { categoryTree } from '../listings/categories.js';
import {
  createListing,
  deleteListing,
  editListing,
  findListing,
  canManage,
  formValues,
} from '../listings/listings.js';
import { pageNumber, parseId } from './params.js';
import { browseListings, listingDetails, resolveCategoryFilter } from '../listings/browse.js';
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
    deleteAction?: string;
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
    deleteAction: opts.deleteAction ?? null,
  });
}

const NEW_FORM = { action: '/listings', heading: 'Add a listing', submitLabel: 'Create listing' };

export function listingRoutes(prisma: PrismaClient): Router {
  const router = Router();

  router.get('/listings', async (req, res) => {
    const filter = await resolveCategoryFilter(prisma, req.query.category);
    const page = pageNumber(req.query.page);
    const result = await browseListings(prisma, filter, page);
    const pageLink = (n: number) =>
      `/listings?${new URLSearchParams({
        ...(filter && filter !== 'unknown' ? { category: String(filter.id) } : {}),
        page: String(n),
      }).toString()}`;
    res.render('listings', {
      ...result,
      filter,
      page,
      tree: await categoryTree(prisma),
      previousLink: page > 1 ? pageLink(page - 1) : null,
      nextLink: result.hasNext ? pageLink(page + 1) : null,
    });
  });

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
    res.redirect(303, '/listings');
  });

  const editForm = (id: number) => ({
    action: `/listings/${id}/edit`,
    heading: 'Edit listing',
    submitLabel: 'Save listing',
    deleteAction: `/listings/${id}/delete`,
  });
  const notFound = (res: Response) =>
    res.status(404).render('error', { title: 'Listing not found', message: 'No such listing.' });
  const forbidden = (res: Response) =>
    res.status(403).render('error', {
      title: 'Forbidden',
      message: 'You can only change your own listings.',
    });

  router.get('/listings/:id/edit', async (req, res) => {
    const id = parseId(req.params.id);
    const listing = id ? await findListing(prisma, id) : null;
    if (!listing) return notFound(res);
    if (!canManage(listing, res.locals.currentUser as User)) return forbidden(res);
    return renderListingForm(prisma, res, { ...editForm(listing.id), values: formValues(listing) });
  });

  router.post('/listings/:id/edit', async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) return notFound(res);
    const values = listingInput(req);
    const result = await editListing(prisma, id, res.locals.currentUser as User, values);
    if (!result.ok) {
      if (result.reason === 'invalid') {
        return renderListingForm(prisma, res, {
          ...editForm(id),
          status: 400,
          values,
          errors: result.errors,
        });
      }
      return result.reason === 'forbidden' ? forbidden(res) : notFound(res);
    }
    req.session.flash =
      result.status === STATUS_PENDING
        ? 'Your listing is waiting for review before others can see it.'
        : 'Your listing has been saved.';
    res.redirect(303, `/listings/${id}`);
  });

  router.post('/listings/:id/delete', async (req, res) => {
    const id = parseId(req.params.id);
    const result = id
      ? await deleteListing(prisma, id, res.locals.currentUser as User)
      : ({ ok: false, reason: 'not-found' } as const);
    if (!result.ok) return result.reason === 'forbidden' ? forbidden(res) : notFound(res);
    req.session.flash = 'Your listing has been deleted.';
    res.redirect(303, '/listings');
  });

  // After /listings/new and the edit routes, so "new" never reaches it.
  router.get('/listings/:id', async (req, res) => {
    const id = parseId(req.params.id);
    const listing = id ? await listingDetails(prisma, id, res.locals.currentUser as User) : null;
    if (!listing) return notFound(res);
    res.render('listing', { listing });
  });

  return router;
}
