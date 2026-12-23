import multer from 'multer';
import type { RequestHandler } from 'express';
import { MAX_PHOTO_BYTES } from './photo.js';

export type UploadProblem = 'tooLarge' | 'invalid';

const parser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_PHOTO_BYTES, files: 1, fields: 5, parts: 6 },
}).single('photo');

/**
 * Parses the photo form (multipart) so the CSRF check that follows can read
 * its token. Parse problems are recorded, not thrown, so the route can explain
 * them after the CSRF and sign-in checks have run.
 */
export const parsePhotoUpload: RequestHandler = (req, res, next) => {
  parser(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      res.locals.uploadProblem = (
        err.code === 'LIMIT_FILE_SIZE' ? 'tooLarge' : 'invalid'
      ) satisfies UploadProblem;
      req.file = undefined;
      return next();
    }
    next(err);
  });
};
