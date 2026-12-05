'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { signIn } from 'next-auth/react';
import { useState } from 'react';

import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

import styles from './AuthForms.module.css';

type Errors = { name?: string; email?: string; password?: string; consent?: string };

/**
 * Форма регистрации.
 *
 * Отправляет реальный POST /api/auth/register, затем сразу входит тем же
 * паролем: заставлять человека вводить его дважды на двух экранах — лишний шаг,
 * на котором теряется часть регистраций.
 *
 * Согласие на обработку ПД — обязательный чек-бокс, а не «принимая условия, вы
 * соглашаетесь»: 152-ФЗ требует конкретного и предметного согласия, а не
 * подразумеваемого. Версию документа фиксирует сервер.
 */
export function RegisterForm() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function validate(): boolean {
    const next: Errors = {};
    if (name.trim().length < 1) next.name = 'Как к вам обращаться?';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) next.email = 'Введите адрес вида name@example.ru';
    if (password.length < 8) next.password = 'Пароль не короче 8 символов';
    else if (!/[a-zA-Zа-яА-Я]/.test(password) || !/\d/.test(password)) {
      next.password = 'Нужны буквы и хотя бы одна цифра';
    }
    if (!consent) next.consent = 'Без согласия на обработку данных регистрация невозможна';
    setErrors(next);
    return Object.keys(next).length === 0;
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    if (!validate()) return;

    setPending(true);
    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), email: email.trim(), password, consent: true }),
      });
      const payload: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        const error = (payload as { error?: { message?: string } } | null)?.error;
        setFormError(error?.message ?? 'Не удалось создать аккаунт. Попробуйте ещё раз.');
        return;
      }

      const result = await signIn('credentials', { email: email.trim(), password, redirect: false });
      if (!result || result.error) {
        // Аккаунт создан, но вход не удался — отправляем на /login, чтобы не
        // потерять регистрацию и не показывать «ошибка» на успешном действии.
        router.replace('/login');
        return;
      }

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
        <h1 className={styles.heading}>Регистрация</h1>
        <p className={styles.lead}>Бесплатно: один портфель, до 20 активов, базовый календарь выплат.</p>
      </div>

      <div aria-live="polite">
        {formError ? (
          <p className={styles.alert} role="alert">
            {formError}
          </p>
        ) : null}
      </div>

      <Input
        label="Имя"
        name="name"
        autoComplete="name"
        placeholder="Как к вам обращаться"
        value={name}
        error={errors.name}
        disabled={pending}
        onChange={(event) => setName(event.target.value)}
      />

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
        autoComplete="new-password"
        value={password}
        error={errors.password}
        hint={errors.password ? undefined : '8+ символов, буквы и цифра'}
        disabled={pending}
        onChange={(event) => setPassword(event.target.value)}
      />

      <div>
        <label className={styles.checkbox}>
          <input
            type="checkbox"
            name="consent"
            checked={consent}
            disabled={pending}
            onChange={(event) => setConsent(event.target.checked)}
            aria-invalid={errors.consent ? true : undefined}
          />
          <span>
            Я даю согласие на обработку персональных данных по{' '}
            <Link href="/privacy">политике конфиденциальности</Link> и принимаю{' '}
            <Link href="/terms">пользовательское соглашение</Link>.
          </span>
        </label>
        {errors.consent ? (
          <p className={styles.alert} role="alert" style={{ marginTop: 'var(--space-2)' }}>
            {errors.consent}
          </p>
        ) : null}
      </div>

      <div className={styles.actions}>
        <Button type="submit" variant="primary" loading={pending} loadingText="Создаём аккаунт…" block>
          Создать аккаунт
        </Button>
      </div>

      <p className={styles.footnote}>
        Уже есть аккаунт? <Link href="/login">Войти</Link>
      </p>
    </form>
  );
}
