import type { BrokerKind } from '@/lib/brokers/types';

/**
 * Справочник брокеров для UI.
 *
 * Отдельный файл, потому что реестр адаптеров (lib/brokers/registry.ts)
 * тянет за собой http-клиенты, `Buffer` и WebSocket — такое нельзя отдавать
 * в клиентский бандл. Здесь только данные: подпись, вид интеграции, риск.
 * Реестр импортирует отсюда, поэтому список остаётся единственным.
 */

export type BrokerMeta = {
  kind: BrokerKind;
  /** Подпись для UI и документации. */
  label: string;
  integration: 'api' | 'parser' | 'none';
  /** Ограничения/риски, которые важно знать до подключения. */
  notes: string;
  /** Что именно просим у пользователя: токен или файл отчёта. */
  credential: 'token' | 'file' | 'none';
  /** Подсказка по формату токена (необязательно). */
  tokenHint?: string;
};

export const BROKERS: readonly BrokerMeta[] = [
  {
    kind: 'alor',
    label: 'ALOR (OpenAPI)',
    integration: 'api',
    credential: 'token',
    tokenHint: 'refresh-токен из личного кабинета ALOR',
    notes: 'REST + WebSocket, тестовый контур apidev.alor.ru. Нужен refresh-токен из ЛК ALOR.',
  },
  {
    kind: 'tinkoff',
    label: 'Т-Инвестиции (T-Invest API)',
    integration: 'api',
    credential: 'token',
    tokenHint: 'токен T-Invest API',
    notes: 'gRPC/REST, известны обрывы соединения: 3 ретрая, таймаут 10 с, фолбэк на кеш.',
  },
  {
    kind: 'finam',
    label: 'Финам (Trade API)',
    integration: 'api',
    credential: 'token',
    tokenHint: 'секрет Trade API',
    notes: 'gRPC/REST/WS, API молодой — возможны перебои и смена контракта ответов.',
  },
  {
    kind: 'bcs',
    label: 'БКС (Trade API)',
    integration: 'api',
    credential: 'token',
    tokenHint: 'client_id:client_secret или готовый токен',
    notes: 'Переходный период: BFF-сервисы, часть методов может отвечать 501. Лимиты — по WebSocket.',
  },
  {
    kind: 'sber',
    label: 'Сбер Инвестиции (отчёт)',
    integration: 'parser',
    credential: 'file',
    notes: 'Публичного веб-API нет. Парсим HTML/Excel-отчёт из ЛК с согласия клиента.',
  },
  {
    kind: 'vtb',
    label: 'ВТБ Мои Инвестиции (отчёт)',
    integration: 'parser',
    credential: 'file',
    notes: 'CSV/Excel-выгрузка из ЛК. Кодировка часто windows-1251, разделитель ";".',
  },
  {
    kind: 'alfa',
    label: 'Альфа-Инвестиции (отчёт)',
    integration: 'parser',
    credential: 'file',
    notes: 'AlfaDirect API — legacy и не для веба. Парсим Excel/HTML-отчёт из ЛК.',
  },
  {
    kind: 'other',
    label: 'Другой брокер',
    integration: 'none',
    credential: 'none',
    notes: 'Заводится вручную или через импорт файла.',
  },
];

export function brokerMeta(kind: BrokerKind): BrokerMeta {
  return BROKERS.find((broker) => broker.kind === kind) ?? BROKERS[BROKERS.length - 1]!;
}

/** Брокеры с живым API — для них UI просит токен. */
export const API_BROKERS: readonly BrokerKind[] = BROKERS.filter((b) => b.integration === 'api').map((b) => b.kind);

/** Брокеры без API — для них UI просит файл отчёта. */
export const PARSER_BROKERS: readonly BrokerKind[] = BROKERS.filter((b) => b.integration === 'parser').map((b) => b.kind);
