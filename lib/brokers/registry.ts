import { createAlorAdapter } from '@/lib/brokers/adapters/alor';
import { createBcsAdapter } from '@/lib/brokers/adapters/bcs';
import { createFinamAdapter } from '@/lib/brokers/adapters/finam';
import { createTinkoffAdapter } from '@/lib/brokers/adapters/tinkoff';
import { BrokerError } from '@/lib/brokers/errors';
import type { AdapterOptions, BrokerAdapter, BrokerKind } from '@/lib/brokers/types';

/**
 * Реестр адаптеров: единственное место, где название брокера превращается в
 * реализацию. Роуты и UI не знают про классы — только про BrokerKind.
 *
 * Разделение на два вида интеграции зафиксировано здесь явно:
 *   - api: живой запрос (ALOR, T-Invest, Finam, BCS);
 *   - parser: у брокера нет публичного API для веба — работаем с выгрузкой
 *     из личного кабинета (Сбер, ВТБ, Альфа). Парсеры живут в
 *     lib/brokers/parsers и вызываются из /api/brokers/reports/preview.
 */

type AdapterFactory = (options: AdapterOptions) => BrokerAdapter;

const API_FACTORIES: Partial<Record<BrokerKind, AdapterFactory>> = {
  alor: createAlorAdapter,
  tinkoff: createTinkoffAdapter,
  finam: createFinamAdapter,
  bcs: createBcsAdapter,
};

/** Брокеры, для которых единственный путь — загрузка отчёта. */
export const PARSER_BROKERS: readonly BrokerKind[] = ['sber', 'vtb', 'alfa'];

export type BrokerMeta = {
  kind: BrokerKind;
  /** Подпись для UI и документации. */
  label: string;
  integration: 'api' | 'parser' | 'none';
  /** Ограничения/риски, которые важно знать до подключения. */
  notes: string;
};

export const BROKERS: readonly BrokerMeta[] = [
  {
    kind: 'alor',
    label: 'ALOR (OpenAPI)',
    integration: 'api',
    notes: 'REST + WebSocket, тестовый контур apidev.alor.ru. Нужен refresh-токен из ЛК ALOR.',
  },
  {
    kind: 'tinkoff',
    label: 'Т-Инвестиции (T-Invest API)',
    integration: 'api',
    notes: 'gRPC/REST, известны обрывы соединения: 3 ретрая, таймаут 10 с, фолбэк на кеш.',
  },
  {
    kind: 'finam',
    label: 'Финам (Trade API)',
    integration: 'api',
    notes: 'gRPC/REST/WS, API молодой — возможны перебои и смена контракта ответов.',
  },
  {
    kind: 'bcs',
    label: 'БКС (Trade API)',
    integration: 'api',
    notes: 'Переходный период: BFF-сервисы, часть методов может отвечать 501. Лимиты — по WebSocket.',
  },
  {
    kind: 'sber',
    label: 'Сбер Инвестиции (отчёт)',
    integration: 'parser',
    notes: 'Публичного веб-API нет. Парсим HTML/Excel-отчёт из ЛК с согласия клиента.',
  },
  {
    kind: 'vtb',
    label: 'ВТБ Мои Инвестиции (отчёт)',
    integration: 'parser',
    notes: 'CSV/Excel-выгрузка из ЛК. Кодировка часто windows-1251, разделитель ";".',
  },
  {
    kind: 'alfa',
    label: 'Альфа-Инвестиции (отчёт)',
    integration: 'parser',
    notes: 'AlfaDirect API — legacy и не для веба. Парсим Excel/HTML-отчёт из ЛК.',
  },
  { kind: 'other', label: 'Другой брокер', integration: 'none', notes: 'Заводится вручную или через импорт файла.' },
];

export function brokerMeta(kind: BrokerKind): BrokerMeta {
  return BROKERS.find((broker) => broker.kind === kind) ?? BROKERS[BROKERS.length - 1]!;
}

export function isApiBroker(kind: BrokerKind): boolean {
  return Boolean(API_FACTORIES[kind]);
}

export function isParserBroker(kind: BrokerKind): boolean {
  return PARSER_BROKERS.includes(kind);
}

/**
 * Фабрика адаптера. Для parser-брокеров бросает 'unsupported' — это не ошибка
 * программиста: UI просто не предлагает «синхронизировать», а предлагает
 * «загрузить отчёт».
 */
export function createAdapter(broker: BrokerKind, options: AdapterOptions): BrokerAdapter {
  const factory = API_FACTORIES[broker];
  if (!factory) {
    throw new BrokerError('unsupported', `У брокера "${brokerMeta(broker).label}" нет API: используйте импорт отчёта`, {
      retryable: false,
    });
  }
  return factory(options);
}
