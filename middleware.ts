import { withAuth } from 'next-auth/middleware';
import { NextResponse } from 'next/server';

/**
 * Edge-middleware: только проверка JWT (без БД — Prisma в edge не работает).
 *
 * Матрица доступа:
 *   /dashboard/**  — parent, admin
 *   /child/**      — child, parent (parent дополнительно проверяется на
 *                    привязку ребёнка в app/(child)/layout.tsx через Prisma)
 *   /admin/**      — admin
 *
 * Неавторизованный пользователь уходит на /login?callbackUrl=...
 */
type Role = 'parent' | 'child' | 'admin';

const ROLE_HOME: Record<Role, string> = {
  parent: '/dashboard',
  admin: '/dashboard',
  child: '/child',
};

export default withAuth(
  function middleware(req) {
    const role = (req.nextauth.token?.role ?? 'parent') as Role;
    const { pathname } = req.nextUrl;

    // Ребёнок не должен видеть «взрослый» контур с реальными деньгами.
    if (pathname.startsWith('/dashboard') && role === 'child') {
      return NextResponse.redirect(new URL('/child', req.url));
    }

    // Админ не ходит в детский режим.
    if (pathname.startsWith('/child') && role === 'admin') {
      return NextResponse.redirect(new URL('/dashboard', req.url));
    }

    if (pathname.startsWith('/admin') && role !== 'admin') {
      return NextResponse.redirect(new URL(ROLE_HOME[role], req.url));
    }

    const response = NextResponse.next();
    // Базовая гигиена заголовков (HSTS и CSP удобнее на уровне nginx/Ingress).
    response.headers.set('X-Frame-Options', 'DENY');
    response.headers.set('X-Content-Type-Options', 'nosniff');
    response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    return response;
  },
  {
    pages: { signIn: '/login' },
    secret: process.env.NEXTAUTH_SECRET,
    callbacks: {
      // Пускаем только с валидным JWT; конкретные роли проверяются выше.
      authorized: ({ token }) => Boolean(token),
    },
  },
);

export const config = {
  // /asset/** — карточка актива. Живёт вне /dashboard, потому что это
  // самостоятельная сущность, на которую ссылаются из писем и календаря;
  // но защищать её обязан тот же JWT-фильтр.
  matcher: ['/dashboard/:path*', '/child/:path*', '/admin/:path*', '/asset/:path*'],
};
