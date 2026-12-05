import { describe, expect, it } from 'vitest';

import { decryptSecret, encryptSecret, maskSecret } from '@/lib/encryption';

/**
 * Шифрование брокерских токенов.
 *
 * Проверяем не «какой алгоритм выбрали», а свойства, от которых зависит
 * безопасность: два шифрования одного токена дают разные шифротексты
 * (случайный IV), подмена байта ловится GCM, формат стабилен, маска не
 * раскрывает секрет.
 */
describe('encryption: AES-256-GCM', () => {
  it('расшифровка возвращает исходное значение', () => {
    const token = 't.5f4dcc3b5aa765d61d8327deb882cf99';
    expect(decryptSecret(encryptSecret(token))).toBe(token);
  });

  it('шифротекст имеет формат v1.<iv>.<tag>.<ct>', () => {
    const parts = encryptSecret('secret').split('.');
    expect(parts).toHaveLength(4);
    expect(parts[0]).toBe('v1');
    // IV 12 байт и tag 16 байт в base64url
    expect(Buffer.from(parts[1]!, 'base64url')).toHaveLength(12);
    expect(Buffer.from(parts[2]!, 'base64url')).toHaveLength(16);
  });

  it('один и тот же секрет шифруется по-разному (случайный IV)', () => {
    const a = encryptSecret('same-token');
    const b = encryptSecret('same-token');
    expect(a).not.toBe(b);
    expect(decryptSecret(a)).toBe(decryptSecret(b));
  });

  it('подмена шифротекста приводит к ошибке, а не к «другим данным»', () => {
    const payload = encryptSecret('токен-брокера');
    const parts = payload.split('.');
    const tampered = `${parts[0]}.${parts[1]}.${parts[2]}.${parts[3]!.slice(0, -2)}AA`;

    expect(() => decryptSecret(tampered)).toThrow();
  });

  it('чужая версия формата отвергается явно', () => {
    expect(() => decryptSecret('v9.a.b.c')).toThrow(/Unsupported encrypted payload format/);
    expect(() => decryptSecret('мусор')).toThrow(/Unsupported encrypted payload format/);
  });

  it('кириллица и длинные строки переживают цикл', () => {
    const value = 'Длинный токен с кириллицей — ' + 'x'.repeat(2_000);
    expect(decryptSecret(encryptSecret(value))).toBe(value);
  });

  it('maskSecret показывает только хвост', () => {
    expect(maskSecret('t.5f4dcc3b5aa765d61d8327deb882cf99')).toBe('…cf99');
    expect(maskSecret('abcdefgh', 2)).toBe('…gh');
    expect(maskSecret('')).toBe('');
  });
});
