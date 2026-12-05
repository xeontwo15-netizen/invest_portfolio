/**
 * Последний удачный снимок экрана — «данные на вчера».
 *
 * Зачем это вообще нужно: если БД на секунду недоступна, экран не должен
 * превращаться в пустую страницу с ошибкой. Пользователь видит то же самое
 * плюс честную метку «данные на 3 декабря, 18:40».
 *
 * Ограничение (осознанное): хранилище живёт в памяти процесса. На одной
 * VM с Docker (наш целевой хостинг) это ровно то, что нужно — снимок
 * переживает перезапуск воркера БД, но не рестарт контейнера. В
 * мультиинстансовом деплое сюда встанет Redis или BrokerSnapshot.
 */

type Entry = { data: unknown; at: Date };

const MAX_ENTRIES = 200;

const store = new Map<string, Entry>();

export function rememberSnapshot<T>(key: string, data: T, at: Date = new Date()): void {
  store.set(key, { data, at });
  // Простая защита от роста: карта маленькая, но процесс живёт долго.
  if (store.size > MAX_ENTRIES) {
    const oldest = store.keys().next().value;
    if (oldest !== undefined) store.delete(oldest);
  }
}

export function recallSnapshot<T>(key: string): { data: T; at: Date } | null {
  const entry = store.get(key);
  if (!entry) return null;
  return { data: entry.data as T, at: entry.at };
}

/** Только для тестов/дебага: забыть один ключ или всё. */
export function forgetSnapshot(key?: string): void {
  if (key) store.delete(key);
  else store.clear();
}
