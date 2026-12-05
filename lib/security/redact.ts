/**
 * Редакция секретов.
 *
 * Задача: что бы ни случилось, в stdout (а значит в Cloud Logging и в чужие
 * глаза) не должны попасть токен брокера, пароль, cookie или номер счёта
 * целиком. Функции здесь вызываются на границах логирования — там, где мы
 * печатаем ошибку или метаданные в журнал.
 *
 * Правило «не логируем то, что не нужно» важнее: redact — это последняя линия,
 * а не повод печатать тело ответа брокера «на всякий случай».
 */

/** Ключи, значение которых печатать нельзя никогда. */
const SECRET_KEY_PATTERN =
  /(token|secret|password|passwd|pwd|authorization|auth|cookie|session|api[-_]?key|private[-_]?key|refresh)/i;

/** Имена полей, которые можно печатать, но не целиком (номер счёта, e-mail). */
const PARTIAL_KEY_PATTERN = /(account|iban|email|phone|login)/i;

const MAX_STRING = 300;
const MAX_DEPTH = 6;
const MAX_ENTRIES = 40;

/** Маска для «показать, что значение есть, но не показать значение». */
export const REDACTED = '[redacted]';

/**
 * Короткая маска номера счёта: оставляем последние 4 цифры.
 * `20001234567890` -> `•••• 7890`. Полный номер не возвращается никогда.
 */
export function maskAccountNumber(account: string | null | undefined): string | null {
  if (!account) return null;
  const digits = account.replace(/\s+/g, '');
  if (digits.length <= 4) return '••••';
  return `•••• ${digits.slice(-4)}`;
}

/** Маска e-mail: `ivan@example.com` -> `i••@example.com`. */
export function maskEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  const at = email.indexOf('@');
  if (at <= 0) return '••••';
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  return `${local.slice(0, 1)}••@${domain}`;
}

/**
 * Глубокая редакция произвольного значения.
 *
 * - объекты и массивы обходятся с ограничением глубины и числа полей (чтобы
 *   случайный `req` или `PrismaClientKnownRequestError` не развернул мегабайты);
 * - у секретных ключей значение заменяется на `[redacted]`;
 * - у номеров счетов/e-mail — на маску;
 * - строки обрезаются до 300 символов.
 */
export function redactValue(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value;

  if (typeof value === 'string') {
    return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value;
  }
  if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
    return value;
  }
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Error) {
    return { name: value.name, message: redactValue(value.message, depth + 1) };
  }

  if (depth >= MAX_DEPTH) return '[…]';

  if (Array.isArray(value)) {
    return value.slice(0, MAX_ENTRIES).map((item) => redactValue(item, depth + 1));
  }

  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    const entries = Object.entries(value as Record<string, unknown>).slice(0, MAX_ENTRIES);
    for (const [key, item] of entries) {
      if (SECRET_KEY_PATTERN.test(key)) {
        out[key] = REDACTED;
        continue;
      }
      if (PARTIAL_KEY_PATTERN.test(key) && typeof item === 'string') {
        out[key] = key.toLowerCase().includes('email') ? maskEmail(item) : maskAccountNumber(item);
        continue;
      }
      out[key] = redactValue(item, depth + 1);
    }
    return out;
  }

  return '[unknown]';
}

/**
 * Редакция свободного текста: например `?apikey=...` в URL попадает в лог
 * сообщения об ошибке fetch. Заменяем значения в query-строках и после `=`/`:`.
 */
export function redactText(text: string): string {
  return text
    .replace(/([?&](?:token|secret|key|apikey|access_token|refresh_token)=)[^&\s"']+/gi, `$1${REDACTED}`)
    .replace(/(\b(?:Authorization|Bearer)\s*:?\s*)([A-Za-z0-9._-]{8,})/gi, `$1${REDACTED}`)
    .replace(/((?:token|secret|password|apikey|api_key)\s*[=:]\s*)["']?[^\s,;"'}]{4,}/gi, `$1${REDACTED}`);
}

/**
 * Безопасное описание ошибки для лога: тип + сообщение без стека,
 * без `meta` и без параметров запроса (Prisma складывает туда значения полей,
 * а у нас это могут быть зашифрованные токены и суммы).
 */
export function safeError(error: unknown): {
  name: string;
  message: string;
  code?: string;
} {
  if (error instanceof Error) {
    const anyError = error as Error & { code?: unknown };
    const code = typeof anyError.code === 'string' ? anyError.code : undefined;
    return {
      name: error.name,
      message: redactText(error.message).slice(0, MAX_STRING),
      ...(code ? { code } : {}),
    };
  }
  if (typeof error === 'string') {
    return { name: 'Error', message: redactText(error).slice(0, MAX_STRING) };
  }
  return { name: 'UnknownError', message: '[object]' };
}
