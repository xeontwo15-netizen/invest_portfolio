import { redirect } from 'next/navigation';

import { RegisterForm } from '@/components/auth/RegisterForm';
import { getSessionUser } from '@/lib/rbac';

export const dynamic = 'force-dynamic';

export const metadata = { title: 'Регистрация' };

export default async function RegisterPage() {
  const user = await getSessionUser();
  if (user) redirect(user.role === 'child' ? '/child' : '/dashboard');

  return <RegisterForm />;
}
