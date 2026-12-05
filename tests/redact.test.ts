import { describe, expect, it } from 'vitest';

import { REDACTED, maskAccountNumber, maskEmail, redactText, redactValue, safeError } from '@/lib/security/redact';

/**
 * Редакция логов — последняя линия обороны перед тем, как строка уйдёт в
 * stdout и в системы сбора логов. Тесты проверяют именно «утечки»: токены в
 * ключах, номера счетов, Authorization-заголовки, текст исключения Prisma.
 */
describe('redact: секреты не попадают в лог', () => {
  it('маскирует значения по «секретным» именам ключей', () => {
    const input = {
      token: 't.5f4dcc3b5aa765d61d8327deb882cf99',
      refreshToken: 'r.abcdef',
      password: 'hunter2',
      apiKey: 'key-123',
      private_key: 'pem',
      authorization: 'Bearer abc.def',
      cookie: 'next-auth.session-token=…',
      safe: 'видно',
    };

    const result = redactValue(input) as Record<string, unknown>;

    expect(result.token).toBe(REDACTED);
    expect(result.refreshToken).toBe(REDACTED);
    expect(result.password).toBe(REDACTED);
    expect(result.apiKey).toBe(REDACTED);
    expect(result.private_key).toBe(REDACTED);
    expect(result.authorization).toBe(REDACTED);
    expect(result.cookie).toBe(REDACTED);
    expect(result.safe).toBe('видно');
  });

  it('маскирует номер счёта и e-mail, а не прячет их целиком', () => {
    const result = redactValue({
      account: '2000123456',
      iban: '40817810099910004312',
      email: 'ivan.petrov@example.com',
    }) as Record<string, unknown>;

    expect(result.account).toBe('•••• 3456');
    expect(result.iban).toBe('•••• 4312');
    expect(result.email).toBe('i••@example.com');
  });

  it('maskAccountNumber и maskEmail работают на пустых значениях', () => {
    expect(maskAccountNumber(null)).toBeNull();
    expect(maskAccountNumber('')).toBeNull();
    expect(maskAccountNumber('1234')).toBe('••••');
    expect(maskEmail(undefined)).toBeNull();
    expect(maskEmail('broken')).toBe('••••');
  });

  it('обрезает слишком длинные строки', () => {
    const long = 'x'.repeat(1_000);
    const result = redactValue({ note: long }) as Record<string, string>;
    const note = result.note ?? '';
    expect(note.length).toBeLessThanOrEqual(301);
    expect(note.endsWith('…')).toBe(true);
  });

  it('ограничивает глубину обхода', () => {
    const deep = { a: { b: { c: { d: { e: { f: { g: { h: 1 } } } } } } } };
    expect(() => JSON.stringify(redactValue(deep))).not.toThrow();
  });

  it('не разворачивает объект ошибки целиком', () => {
    const error = Object.assign(new Error('connect failed'), {
      meta: { target: ['token'] },
      stack: 'at secret.js:1',
    });

    const result = redactValue({ error }) as { error: Record<string, unknown> };
    expect(result.error.name).toBe('Error');
    expect(result.error.message).toBe('connect failed');
    expect(result.error.stack).toBeUndefined();
    expect(result.error.meta).toBeUndefined();
  });

  it('safeError отдаёт только имя, сообщение и код', () => {
    const prismaLike = Object.assign(new Error('Unique constraint failed'), {
      code: 'P2002',
      meta: { target: ['email'], secret: 'x' },
    });

    const safe = safeError(prismaLike);
    expect(safe).toEqual({ name: 'Error', message: 'Unique constraint failed', code: 'P2002' });
    expect(JSON.stringify(safe)).not.toContain('secret');
  });

  it('safeError на не-исключении не падает', () => {
    expect(safeError('просто строка').message).toBe('просто строка');
    expect(safeError(undefined).name).toBe('UnknownError');
  });

  it('redactText вычищает токены из строки лога', () => {
    const text = 'GET https://api.alor.ru/x?token=abc123&a=1 failed; header Bearer eyJhbGciOi';

    const redacted = redactText(text);
    expect(redacted).not.toContain('abc123');
    expect(redacted).not.toContain('eyJhbGciOi');
    expect(redacted).toContain('token=');
  });
});
