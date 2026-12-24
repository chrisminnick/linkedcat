import { Router, type Response } from 'express';
import type { PrismaClient, User } from '../generated/prisma/client.js';
import { addCat, catsOf, removeCat, updateProfile } from '../profiles/profile.js';
import { CONTENT_TYPES, type ImageType } from '../profiles/image-type.js';
import { PHOTO_ERRORS, PHOTO_FILENAME, savePhoto } from '../profiles/photo.js';
import type { PhotoStore } from '../profiles/photo-store.js';
import type { UploadProblem } from '../profiles/photo-upload.js';
import { US_STATES } from '../profiles/us-states.js';
import { parseId } from './params.js';
import type { ProfileErrors, ProfileInput } from '../profiles/validation.js';

function field(body: unknown, name: string): string {
  const value = (body as Record<string, unknown> | undefined)?.[name];
  return typeof value === 'string' ? value : '';
}

const currentUser = (res: Response) => res.locals.currentUser as User;

export function profileRoutes(prisma: PrismaClient, photos: PhotoStore): Router {
  const router = Router();

  async function renderEdit(
    res: Response,
    status: number,
    opts: {
      values?: ProfileInput;
      errors?: ProfileErrors;
      catError?: string;
      catName?: string;
      photoError?: string;
      notice?: string;
    } = {},
  ) {
    const user = currentUser(res);
    res.status(status).render('profile-edit', {
      states: US_STATES,
      values: opts.values ?? {
        displayName: user.displayName,
        state: user.state ?? '',
        city: user.city ?? '',
      },
      errors: opts.errors ?? {},
      cats: await catsOf(prisma, user.id),
      catError: opts.catError ?? null,
      catName: opts.catName ?? '',
      photoError: opts.photoError ?? null,
      photoFilename: user.photoFilename,
      notice: opts.notice ?? null,
    });
  }

  router.get('/profile/edit', async (req, res) => {
    const notice =
      req.query.saved === '1'
        ? 'Your profile has been saved.'
        : req.query.cats === '1'
          ? 'Your cats have been updated.'
          : req.query.photo === '1'
            ? 'Your photo has been updated.'
            : undefined;
    await renderEdit(res, 200, { notice });
  });

  router.post('/profile/edit', async (req, res) => {
    const values = {
      displayName: field(req.body, 'displayName'),
      state: field(req.body, 'state'),
      city: field(req.body, 'city'),
    };
    const result = await updateProfile(prisma, currentUser(res).id, values);
    if (!result.ok) return renderEdit(res, 400, { values, errors: result.errors });
    res.redirect(303, '/profile/edit?saved=1');
  });

  router.post('/profile/cats', async (req, res) => {
    const name = field(req.body, 'name');
    const result = await addCat(prisma, currentUser(res).id, name);
    if (!result.ok) return renderEdit(res, 400, { catError: result.error, catName: name });
    res.redirect(303, '/profile/edit?cats=1');
  });

  router.post('/profile/cats/:id/delete', async (req, res) => {
    const catId = parseId(req.params.id);
    const removed = catId !== null && (await removeCat(prisma, currentUser(res).id, catId));
    if (!removed) {
      res
        .status(404)
        .render('error', { title: 'Cat not found', message: 'No such cat on your profile.' });
      return;
    }
    res.redirect(303, '/profile/edit?cats=1');
  });

  router.post('/profile/photo', async (req, res) => {
    const problem = res.locals.uploadProblem as UploadProblem | undefined;
    let error: string | undefined;
    if (problem === 'tooLarge') error = PHOTO_ERRORS.tooLarge;
    else if (problem) error = PHOTO_ERRORS.wrongType;
    else if (!req.file) error = PHOTO_ERRORS.missing;
    else {
      const result = await savePhoto(prisma, photos, currentUser(res).id, req.file.buffer);
      if (!result.ok) error = result.error;
    }
    if (error) return renderEdit(res, 400, { photoError: error });
    res.redirect(303, '/profile/edit?photo=1');
  });

  router.get('/photos/:name', async (req, res) => {
    const match = PHOTO_FILENAME.exec(req.params.name);
    const bytes = match && (await photos.read(req.params.name));
    if (!match || !bytes) {
      res.status(404).render('error', { title: 'Photo not found', message: 'No such photo.' });
      return;
    }
    res.set({
      'Content-Type': CONTENT_TYPES[match[1] as ImageType],
      // Names are random and never reused, so a photo never changes.
      'Cache-Control': 'private, max-age=31536000, immutable',
    });
    res.send(bytes);
  });

  return router;
}
