import { getToken } from 'next-auth/jwt';
import { NextResponse, type NextRequest } from 'next/server';

import { consumeRateLimit } from '@/lib/security/rate-limit';

/**
 * Edge-middleware: проверка JWT и грубый лимит на API.
 *
 * Матрица доступа (страницы):
 *   /dashboard/**  — parent, admin
 *   /child/**      — child, parent (привязка ребёнка проверяется в
 *                    app/(child)/layout.tsx через Prisma: в edge БД нет)
 *   /admin/**      — admin
 *   /asset/**      — parent, admin
 *
 * API (`/api/brokers/**`, `/api/import/**`) здесь НЕ закрывается сессией:
 * роуты сами отвечают 401 в формате `{error:{code,message}}`, редирект на /login
 * сломал бы fetch-клиенты. Middleware делает только две вещи: считает поток с
 * одного IP (защита от флуда и от перебора брокерских эндпоинтов) и ставит
 * заголовки безопасности. Точный лимит «10 в минуту на пользователя» живёт в
 * роутах (lib/security/guards.ts), где известен actor.
 */

type Role = 'parent' | 'child' | 'admin';

const ROLE_HOME: Record<Role, string> = {
  parent: '/dashboard',
  admin: '/dashboard',
  child: '/child',
};

/**
 * Лимиты по IP. Заметно щедрее пользовательских: один IP — это офис, мобильный
 * оператор или наш собственный SSR-процесс, и наказывать всех за одного нельзя.
 * Задача этих лимитов — отсечь автоматический поток, а не считать квоту.
 */
const IP_RULES = {
  brokers: { limit: 60, windowMs: 60_000 },
  imports: { limit: 30, windowMs: 60_000 },
} as const;

const API_SCOPES: Array<{ prefix: string; scope: keyof typeof IP_RULES }> = [
  { prefix: '/api/brokers', scope: 'brokers' },
  { prefix: '/api/import', scope: 'imports' },
];

function securityHeaders(response: NextResponse): NextResponse {
  // Базовая гигиена. HSTS и CSP удобнее на уровне nginx/Ingress (там известен
  // домен и можно собрать nonce), здесь — то, что не зависит от окружения.
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  response.headers.set('X-DNS-Prefetch-Control', 'off');
  return response;
}

/** IP для лимита: за прокси реальный адрес в первом элементе X-Forwarded-For. */
function clientIp(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  return request.headers.get('x-real-ip')?.trim() ?? 'unknown';
}

function rateLimitedResponse(
  scope: string,
  retryAfterSec: number,
  limit: number,
  resetAt: number,
): NextResponse {
  const response = NextResponse.json(
    {
      error: {
        code: 'rate_limit',
        message: `Слишком много запросов. Разрешено ${limit} в минуту, повторите через ${retryAfterSec} с.`,
        details: { scope, limit, retryAfterSec },
      },
    },
    {
      status: 429,
      headers: {
        'Retry-After': String(retryAfterSec),
        'X-RateLimit-Limit': String(limit),
        'X-RateLimit-Remaining': '0',
        'X-RateLimit-Reset': String(Math.ceil(resetAt / 1000)),
      },
    },
  );
  return securityHeaders(response);
}

export default async function middleware(request: NextRequest): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;

  // --- 1. API: грубый лимит по IP, без редиректов -------------------------
  const apiScope = API_SCOPES.find((entry) => pathname.startsWith(entry.prefix));
  if (apiScope) {
    const decision = consumeRateLimit(
      `${apiScope.scope}:ip`,
      clientIp(request),
      IP_RULES[apiScope.scope],
    );
    if (!decision.allowed) {
      return rateLimitedResponse(
        apiScope.scope,
        decision.retryAfterSec,
        decision.limit,
        decision.resetAt,
      );
    }
    return securityHeaders(NextResponse.next());
  }

  // --- 2. Страницы: JWT и роли --------------------------------------------
  const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });

  if (!token) {
    const loginUrl = new URL('/login', request.url);
    loginUrl.searchParams.set('callbackUrl', `${pathname}${search}`);
    return securityHeaders(NextResponse.redirect(loginUrl));
  }

  const role = (token.role ?? 'parent') as Role;

  // Ребёнок не должен видеть «взрослый» контур с реальными деньгами.
  if (pathname.startsWith('/dashboard') && role === 'child') {
    return securityHeaders(NextResponse.redirect(new URL('/child', request.url)));
  }

  // Админ не ходит в детский режим.
  if (pathname.startsWith('/child') && role === 'admin') {
    return securityHeaders(NextResponse.redirect(new URL('/dashboard', request.url)));
  }

  if (pathname.startsWith('/admin') && role !== 'admin') {
    return securityHeaders(NextResponse.redirect(new URL(ROLE_HOME[role], request.url)));
  }

  return securityHeaders(NextResponse.next());
}

export const config = {
  // /asset/** — карточка актива. Живёт вне /dashboard, потому что это
  // самостоятельная сущность, на которую ссылаются из писем и календаря;
  // но защищать её обязан тот же JWT-фильтр.
  //
  // /api/brokers/** — токены и походы в чужие API, /api/import/** — разбор
  // файлов: оба контура дорогие, поэтому на них работает лимит по IP.
  matcher: [
    '/dashboard/:path*',
    '/child/:path*',
    '/admin/:path*',
    '/asset/:path*',
    '/api/brokers/:path*',
    '/api/import/:path*',
  ],
};
