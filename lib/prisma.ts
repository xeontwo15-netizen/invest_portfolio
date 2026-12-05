import { PrismaClient } from '@prisma/client';

/**
 * Единственный экземпляр PrismaClient на процесс.
 * В dev Next.js сбрасывает модули при HMR — без globalThis получим
 * "too many connections" на managed PostgreSQL.
 */
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}
