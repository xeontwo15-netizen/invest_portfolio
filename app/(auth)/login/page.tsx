import { redirect } from 'next/navigation';

import { getSessionUser } from '@/lib/rbac';

export const dynamic = 'force-dynamic';

/**
 * Заглушка страницы входа (UI вне рамок каркаса).
 * Форма должна вызывать next-auth signIn('credentials') / signIn('google').
 * Готовый обработчик: app/api/auth/[...nextauth]/route.ts
 */
export default async function LoginPage() {
  const user = await getSessionUser();
  if (user) redirect(user.role === 'child' ? '/child' : '/dashboard');

  return (
    <section>
      <h1>Вход</h1>
      <p>Credentials- и Google-провайдеры настроены в lib/auth.ts.</p>
      <p className="muted">TODO: форма входа (next-auth signIn) — по условию задачи UI не пишем.</p>
      <p className="muted">
        Регистрация: <code>POST /api/auth/register</code> (TODO реализовать).
      </p>
    </section>
  );
}
