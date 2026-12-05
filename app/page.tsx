import { redirect } from 'next/navigation';

import { getSessionUser } from '@/lib/rbac';

export const dynamic = 'force-dynamic';

/** Точка входа: разводим по контурам доступа. */
export default async function HomePage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');
  redirect(user.role === 'child' ? '/child' : '/dashboard');
}
