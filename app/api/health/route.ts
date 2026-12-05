import { prisma } from '@/lib/prisma';

export const dynamic = 'force-dynamic';

/** Проверка живости для Docker HEALTHCHECK и балансировщика YC. */
export async function GET() {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return Response.json({ status: 'ok', db: 'up', ts: new Date().toISOString() });
  } catch (error) {
    console.error('[health] db check failed', error);
    return Response.json({ status: 'degraded', db: 'down' }, { status: 503 });
  }
}
