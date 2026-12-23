import express, { type Express } from 'express';

export function createApp(): Express {
  const app = express();

  app.get('/health', (_req, res) => {
    res.type('html').send('<!doctype html><title>LinkedCat</title><h1>LinkedCat is running</h1>');
  });

  return app;
}
