import { createAlorAdapter } from '@/lib/brokers/adapters/alor';
import { createBcsAdapter } from '@/lib/brokers/adapters/bcs';
import { createFinamAdapter } from '@/lib/brokers/adapters/finam';
import { createTinkoffAdapter } from '@/lib/brokers/adapters/tinkoff';
import { BROKERS, brokerMeta, PARSER_BROKERS, type BrokerMeta } from '@/lib/brokers/catalog';
import { BrokerError } from '@/lib/brokers/errors';
import type { AdapterOptions, BrokerAdapter, BrokerKind } from '@/lib/brokers/types';

/**
 * Справочник брокеров живёт в lib/brokers/catalog.ts (без Node-зависимостей,
 * его безопасно импортировать в клиентские компоненты). Здесь он только
 * переиспользуется, чтобы подпись брокера не разъехалась между UI и API.
 */
export { BROKERS, brokerMeta, PARSER_BROKERS };
export type { BrokerMeta };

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
