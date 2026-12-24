/** Gives the end-to-end tests an empty database. Refuses anything but a local test database. */
import { databaseUrl } from '../src/config.js';
import { recreateDatabase } from '../tests/helpers/disposable-db.js';

await recreateDatabase(databaseUrl());
