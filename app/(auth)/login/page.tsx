import { redirect } from 'next/navigation';

import { LoginForm } from '@/components/auth/LoginForm';
import { env } from '@/lib/env';
import { getSessionUser } from '@/lib/rbac';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Вход' };

/**
 * Вход. Google-кнопка показывается, только если провайдер реально настроен —
 * иначе она ведёт на ошибку `Configuration`.
 */
export default async function LoginPage() {
  const user = await getSessionUser();
  if (user) redirect(user.role === 'child' ? '/child' : '/dashboard');

  return <LoginForm googleEnabled={Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET)} />;
}
