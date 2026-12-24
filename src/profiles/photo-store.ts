import type { PrismaClient } from '../generated/prisma/client.js';

/**
 * Where profile photos are kept. Everything else goes through this interface,
 * so moving to object storage means adding one implementation.
 */
export interface PhotoStore {
  /** Rejects if the name is already taken. */
  save(filename: string, bytes: Buffer): Promise<void>;
  read(filename: string): Promise<Buffer | null>;
  /** Does nothing if the photo does not exist. */
  remove(filename: string): Promise<void>;
}

/** Keeps photos in the Photo table. No other query should load its bytes. */
export class PostgresPhotoStore implements PhotoStore {
  constructor(private readonly prisma: PrismaClient) {}

  async save(filename: string, bytes: Buffer): Promise<void> {
    await this.prisma.photo.create({
      data: { filename, bytes: new Uint8Array(bytes) },
      select: { filename: true },
    });
  }

  async read(filename: string): Promise<Buffer | null> {
    const photo = await this.prisma.photo.findUnique({ where: { filename } });
    return photo && Buffer.from(photo.bytes);
  }

  async remove(filename: string): Promise<void> {
    await this.prisma.photo.deleteMany({ where: { filename } });
  }
}
