'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { signIn } from 'next-auth/react';
import { useState } from 'react';

import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

import styles from './AuthForms.module.css';

type Errors = { email?: string; password?: string };

/**
 * Форма входа.
 *
 * Почему `signIn(..., { redirect: false })`: нужен свой текст ошибки и
 * сохранение введённого email. При `redirect: true` NextAuth уводит на
 * `/api/auth/error?error=CredentialsSignin`, где нет ни формы, ни подсказки.
 *
 * Сервер отвечает одинаково на «нет такого пользователя» и «неверный пароль» —
 * иначе форма превращается в проверку существования адресов.
 */
export function LoginForm({ googleEnabled }: { googleEnabled: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function validate(): boolean {
    const next: Errors = {};
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) next.email = 'Введите адрес вида name@example.ru';
    if (password.length < 8) next.password = 'Пароль не короче 8 символов';
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    if (!validate()) return;

    setPending(true);
    try {
      const result = await signIn('credentials', {
        email: email.trim(),
        password,
        redirect: false,
      });

      if (!result || result.error) {
        setFormError('Неверный email или пароль. Проверьте раскладку и Caps Lock.');
        return;
      }

      // Полная перезагрузка намеренно: сессия уже в cookie, а сервер отрисует
      // оболочку с ролью. `router.push` тоже сработал бы, но с миганием пустого
      // сайдбара, пока layout не перечитает сессию.
      router.replace('/dashboard');
      router.refresh();
    } catch {
      setFormError('Сервер не отвечает. Проверьте соединение и попробуйте ещё раз.');
    } finally {
      setPending(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={onSubmit} noValidate>
      <div>
        <h1 className={styles.heading}>Вход</h1>
        <p className={styles.lead}>Портфель, дивиденды и детский режим в одном месте.</p>
      </div>

      <div aria-live="polite">
        {formError ? (
          <p className={styles.alert} role="alert">
            {formError}
          </p>
        ) : null}
      </div>

      <Input
        label="Email"
        type="email"
        name="email"
        autoComplete="email"
        inputMode="email"
        placeholder="parent@example.ru"
        value={email}
        error={errors.email}
        disabled={pending}
        onChange={(event) => setEmail(event.target.value)}
      />

      <Input
        label="Пароль"
        type="password"
        name="password"
        autoComplete="current-password"
        value={password}
        error={errors.password}
        hint={errors.password ? undefined : 'Минимум 8 символов'}
        disabled={pending}
        onChange={(event) => setPassword(event.target.value)}
      />

      <div className={styles.actions}>
        <Button type="submit" variant="primary" loading={pending} loadingText="Входим…" block>
          Войти
        </Button>

        {googleEnabled ? (
          <>
            <span className={styles.divider}>или</span>
            <Button variant="secondary" block onClick={() => void signIn('google', { callbackUrl: '/dashboard' })}>
              Войти через Google
            </Button>
          </>
        ) : null}
      </div>

      <p className={styles.footnote}>
        Нет аккаунта? <Link href="/register">Зарегистрироваться</Link>
      </p>
      <p className={styles.footnote}>
        Продолжая, вы принимаете <Link href="/terms">условия</Link> и{' '}
        <Link href="/privacy">политику конфиденциальности</Link>.
      </p>
    </form>
  );
}
