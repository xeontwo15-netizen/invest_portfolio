import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { env } from '@/lib/env';

/**
 * Шифрование брокерских токенов (BrokerConnection.encryptedToken / ...RefreshToken).
 * AES-256-GCM, ключ — BROKER_ENCRYPTION_KEY (32 байта, base64 или hex).
 *
 * Формат строки: v1.<iv base64url>.<tag base64url>.<ciphertext base64url>
 * Ключ ротации: префикс версии позволяет держать несколько ключей в будущем.
 */
const VERSION = 'v1';
const IV_BYTES = 12; // GCM standard

function decodeKey(raw: string): Buffer {
  const isHex = /^[0-9a-f]{64}$/i.test(raw);
  const key = isHex ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64');
  if (key.length !== 32) {
    throw new Error('BROKER_ENCRYPTION_KEY must be 32 bytes (base64 or 64 hex chars)');
  }
  return key;
}

let cachedKeys: { current: Buffer; previous: Buffer | null } | null = null;

/**
 * Ключи для расшифровки.
 *
 * `BROKER_ENCRYPTION_KEY` — текущий ключ шифрования. `BROKER_ENCRYPTION_KEY_PREVIOUS`
 * — необязательный предыдущий: нужен на время ротации, чтобы старые записи
 * читались, пока все подключения не будут пере-зашифрованы. Порядок важен:
 * сначала пробуем текущий, потом предыдущий. Обе переменные приходят из
 * окружения (в проде — секреты Yandex Cloud Lockbox, подставленные в env VM).
 */
function keys(): { current: Buffer; previous: Buffer | null } {
  if (!cachedKeys) {
    const previousRaw = process.env.BROKER_ENCRYPTION_KEY_PREVIOUS;
    cachedKeys = {
      current: decodeKey(env.BROKER_ENCRYPTION_KEY),
      previous: previousRaw ? decodeKey(previousRaw) : null,
    };
  }
  return cachedKeys;
}

export function encryptSecret(plaintext: string): string {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', keys().current, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, iv.toString('base64url'), tag.toString('base64url'), ciphertext.toString('base64url')].join('.');
}

function decipherWith(payload: string, keyBytes: Buffer): string {
  const [version, ivB64, tagB64, dataB64] = payload.split('.');
  if (version !== VERSION || !ivB64 || !tagB64 || !dataB64) {
    throw new Error('Unsupported encrypted payload format');
  }
  const decipher = createDecipheriv('aes-256-gcm', keyBytes, Buffer.from(ivB64, 'base64url'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
  return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64url')), decipher.final()]).toString('utf8');
}

/**
 * Расшифровать. Вызывается ТОЛЬКО на сервере и только в момент запроса к
 * брокеру (lib/brokers/connections.ts): наружу открытый токен не уходит.
 */
export function decryptSecret(payload: string): string {
  const { current, previous } = keys();
  try {
    return decipherWith(payload, current);
  } catch (error) {
    // Ошибка GCM чаще всего означает «ключ сменили» или «данные подменили».
    // Пробуем предыдущий ключ (ротация), иначе пробрасываем как есть.
    if (!previous) throw error;
    return decipherWith(payload, previous);
  }
}

/** Для логов и UI: …a1b2 — без раскрытия секрета. Пустая строка остаётся пустой. */
export function maskSecret(secret: string, visible = 4): string {
  if (!secret) return '';
  if (secret.length <= visible) return '…';
  return `…${secret.slice(-visible)}`;
}
