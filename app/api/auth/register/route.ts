import bcrypt from 'bcryptjs';
import { z } from 'zod';

import { jsonError, jsonOk, route } from '@/lib/api';
import { recordConsent } from '@/lib/consents';
import { prisma } from '@/lib/prisma';
import { consumeRateLimit } from '@/lib/security/rate-limit';

/**
 * POST /api/auth/register — самостоятельная регистрация родителя.
 *
 * Решения:
 *   - роль всегда `parent` и тариф `free`: ребёнка создаёт родитель из настроек,
 *     платный тариф включает только вебхук ЮKassa. Иначе тело запроса позволяло бы
 *     выдать себе `admin` или Pro;
 *   - согласие на обработку ПД — обязательное поле: его версия и IP уходят в
 *     журнал согласий (152-ФЗ ст. 9) тем же вызовом, что и у остальных согласий;
 *   - пароль 8–72 символа с буквой и цифрой: 72 — предел bcrypt, дальше байты
 *     молча отбрасываются;
 *   - rate limit 5 попыток в час на IP, иначе перебор адресов = спам-рассылка.
 */
const registerSchema = z.object({
  name: z.string().trim().min(1, 'Укажите имя').max(60),
  email: z.string().trim().toLowerCase().email('Похоже, в адресе опечатка'),
  password: z
    .string()
    .min(8, 'Пароль короче 8 символов')
    .max(72, 'Пароль длиннее 72 символов')
    .refine((value) => /[a-zA-Zа-яА-Я]/.test(value) && /\d/.test(value), {
      message: 'Пароль должен содержать буквы и хотя бы одну цифру',
    }),
  consent: z.literal(true, {
    errorMap: () => ({ message: 'Без согласия на обработку данных регистрация невозможна' }),
  }),
});

export const dynamic = 'force-dynamic';

export const POST = route(async (request: Request) => {
  const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
  const decision = consumeRateLimit('register', ip, { limit: 5, windowMs: 60 * 60 * 1000 });
  if (!decision.allowed) {
    return jsonError(429, 'rate_limited', 'Слишком много попыток регистрации. Попробуйте через час.');
  }

  const payload = await request.json().catch(() => null);
  const parsed = registerSchema.safeParse(payload);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return jsonError(422, 'validation_error', first?.message ?? 'Проверьте поля формы', {
      fields: parsed.error.flatten().fieldErrors,
    });
  }

  const { name, email, password } = parsed.data;

  const existing = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (existing) {
    return jsonError(409, 'email_taken', 'Этот адрес уже зарегистрирован. Войдите или восстановите пароль.');
  }

  const passwordHash = await bcrypt.hash(password, 10);

  const user = await prisma.user.create({
    data: { name, email, passwordHash, role: 'parent', plan: 'free' },
    select: { id: true, email: true, name: true, role: true },
  });

  const accepted = await recordConsent('personal_data', {
    request,
    user: { id: user.id, role: 'parent' },
    metadata: { source: 'register', plan: 'free' },
  });

  return jsonOk({ user, consent: { type: accepted.consent, version: accepted.version } }, { status: 201 });
});
