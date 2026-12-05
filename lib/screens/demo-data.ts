import { BROKERS } from '@/lib/brokers/catalog';

import type { ChildScreenData } from './child';
import type { CalendarData } from './calendar';
import type { DashboardAssetRow, DashboardPayload } from './dashboard';

/**
 * Фиксированные данные для витрины экранов (`/demo`).
 *
 * Зачем: посмотреть и потрогать интерфейс без PostgreSQL, без логина и без
 * импорта отчёта. Данные специально «обычные», а не идеальные: есть актив без
 * оценки, стареющая цена, прогнозный дивиденд, частично полученный купон —
 * так видно, как интерфейс ведёт себя на реальных данных.
 *
 * Это НЕ тестовые фикстуры и не сиды: значения не пишутся в БД и ни на что не
 * влияют. Любая правка здесь видна только на /demo.
 */

export const DEMO_PORTFOLIO_NAME = 'Основной портфель';
export const DEMO_BASE_CURRENCY = 'RUB';

export const DEMO_ASSETS: DashboardAssetRow[] = [
  {
    id: 'demo-sber',
    name: 'Сбербанк',
    type: 'stock',
    subtype: 'blue_chip',
    unit: 'pcs',
    quantity: 120,
    currency: 'RUB',
    openedAt: '2025-03-14',
    status: 'active',
    currentValue: 37560,
    valueDate: '2026-12-04',
    incomeReceived: 3140,
    incomePlanned: 1860,
    totalReturnPct: 18.4,
    isPriceStale: false,
  },
  {
    id: 'demo-ofz',
    name: 'ОФЗ 26238',
    type: 'bond',
    subtype: 'ofz',
    unit: 'pcs',
    quantity: 40,
    currency: 'RUB',
    openedAt: '2024-11-02',
    status: 'active',
    currentValue: 35200,
    valueDate: '2026-12-04',
    incomeReceived: 4680,
    incomePlanned: 2340,
    totalReturnPct: 11.2,
    isPriceStale: false,
  },
  {
    id: 'demo-tmrx',
    name: 'Т-Технологии',
    type: 'stock',
    subtype: 'growth',
    unit: 'pcs',
    quantity: 15,
    currency: 'RUB',
    openedAt: '2025-09-21',
    status: 'active',
    currentValue: 44850,
    valueDate: '2026-12-01',
    incomeReceived: 0,
    incomePlanned: 0,
    totalReturnPct: 6.1,
    isPriceStale: true,
  },
  {
    id: 'demo-deposit',
    name: 'Вклад «Копилка»',
    type: 'deposit',
    subtype: 'term',
    unit: 'pcs',
    quantity: 1,
    currency: 'RUB',
    openedAt: '2026-02-01',
    status: 'active',
    currentValue: 300000,
    valueDate: '2026-12-04',
    incomeReceived: 21400,
    incomePlanned: 0,
    totalReturnPct: 7.6,
    isPriceStale: false,
  },
  {
    id: 'demo-gold',
    name: 'Золото (слитки)',
    type: 'metal',
    subtype: 'gold',
    unit: 'g',
    quantity: 25,
    currency: 'RUB',
    openedAt: '2025-06-18',
    status: 'active',
    currentValue: null,
    valueDate: null,
    incomeReceived: 0,
    incomePlanned: 0,
    totalReturnPct: null,
    isPriceStale: false,
  },
];

export const DEMO_DASHBOARD: DashboardPayload = {
  portfolioId: 'demo-portfolio',
  portfolioName: DEMO_PORTFOLIO_NAME,
  baseCurrency: DEMO_BASE_CURRENCY,
  assets: DEMO_ASSETS,
  totals: {
    currentValue: 417610,
    incomeReceived: 29220,
    incomePlanned: 4200,
    costBasis: 356000,
    unrealizedPnl: 61610,
    totalReturnPct: 17.3,
  },
  passiveIncomeNextYear: 38400,
  nextPayment: {
    id: 'demo-flow-1',
    assetId: 'demo-ofz',
    assetName: 'ОФЗ 26238',
    type: 'coupon',
    amount: 1170,
    currency: 'RUB',
    date: '2026-12-18',
  },
  currenciesMixed: false,
  computedAt: '2026-12-05T09:00:00.000Z',
};

export const DEMO_CHART = [
  { date: '2026-01-04', value: 31800 },
  { date: '2026-02-04', value: 33100 },
  { date: '2026-03-04', value: 32450 },
  { date: '2026-04-04', value: 34700 },
  { date: '2026-05-04', value: 33980 },
  { date: '2026-06-04', value: 35250 },
  { date: '2026-07-04', value: 34800 },
  { date: '2026-08-04', value: 36100 },
  { date: '2026-09-04', value: 35720 },
  { date: '2026-10-04', value: 36940 },
  { date: '2026-11-04', value: 37210 },
  { date: '2026-12-04', value: 37560 },
];

export const DEMO_ASSET_CASHFLOWS = [
  { id: 'cf-1', type: 'dividend', amount: 1610, date: '2026-12-01', status: 'received', note: 'Дивиденды за 2025 год' },
  { id: 'cf-2', type: 'dividend', amount: 1530, date: '2026-07-12', status: 'received', note: 'Дивиденды за 6 месяцев' },
  { id: 'cf-3', type: 'dividend', amount: 1860, date: '2027-07-10', status: 'planned', note: 'Прогноз по дивидендной политике' },
];

export const DEMO_COMMISSIONS = { broker: 214, exchange: 96, total: 310 };

export const DEMO_CALENDAR: CalendarData = {
  year: 2026,
  month: 12,
  baseCurrency: 'RUB',
  items: [
    {
      id: 'cal-1',
      assetId: 'demo-sber',
      assetName: 'Сбербанк',
      assetType: 'stock',
      type: 'dividend',
      amount: 1860,
      currency: 'RUB',
      date: '2026-12-12',
      status: 'planned',
      isReceived: false,
      isCancelled: false,
      recurrence: 'yearly',
    },
    {
      id: 'cal-2',
      assetId: 'demo-ofz',
      assetName: 'ОФЗ 26238',
      assetType: 'bond',
      type: 'coupon',
      amount: 1170,
      currency: 'RUB',
      date: '2026-12-18',
      status: 'planned',
      isReceived: false,
      isCancelled: false,
      recurrence: 'quarterly',
    },
    {
      id: 'cal-3',
      assetId: 'demo-deposit',
      assetName: 'Вклад «Копилка»',
      assetType: 'deposit',
      type: 'interest',
      amount: 21400,
      currency: 'RUB',
      date: '2026-12-01',
      status: 'received',
      isReceived: true,
      isCancelled: false,
      recurrence: 'none',
    },
    {
      id: 'cal-4',
      assetId: 'demo-ofz',
      assetName: 'ОФЗ 26238',
      assetType: 'bond',
      type: 'coupon',
      amount: 1170,
      currency: 'RUB',
      date: '2026-12-28',
      status: 'expected',
      isReceived: false,
      isCancelled: false,
      recurrence: 'quarterly',
    },
    {
      id: 'cal-5',
      assetId: 'demo-sber',
      assetName: 'Сбербанк',
      assetType: 'stock',
      type: 'dividend',
      amount: 900,
      currency: 'RUB',
      date: '2026-12-22',
      status: 'cancelled',
      isReceived: false,
      isCancelled: true,
      recurrence: 'none',
    },
  ],
  totals: { planned: 4200, received: 21400 },
  yearMonths: [
    { month: 1, planned: 0, received: 0 },
    { month: 2, planned: 0, received: 0 },
    { month: 3, planned: 1530, received: 1530 },
    { month: 4, planned: 0, received: 0 },
    { month: 5, planned: 0, received: 0 },
    { month: 6, planned: 1170, received: 1170 },
    { month: 7, planned: 1530, received: 1530 },
    { month: 8, planned: 0, received: 0 },
    { month: 9, planned: 1170, received: 1170 },
    { month: 10, planned: 0, received: 0 },
    { month: 11, planned: 0, received: 0 },
    { month: 12, planned: 4200, received: 21400 },
  ],
  upcoming: [
    {
      id: 'cal-1',
      assetId: 'demo-sber',
      assetName: 'Сбербанк',
      assetType: 'stock',
      type: 'dividend',
      amount: 1860,
      currency: 'RUB',
      date: '2026-12-12',
      status: 'planned',
      isReceived: false,
      isCancelled: false,
      recurrence: 'yearly',
    },
    {
      id: 'cal-2',
      assetId: 'demo-ofz',
      assetName: 'ОФЗ 26238',
      assetType: 'bond',
      type: 'coupon',
      amount: 1170,
      currency: 'RUB',
      date: '2026-12-18',
      status: 'planned',
      isReceived: false,
      isCancelled: false,
      recurrence: 'quarterly',
    },
  ],
};

export const DEMO_CONNECTIONS = [
  {
    id: 'demo-conn-1',
    broker: 'tinkoff',
    externalAccountId: '2000123456',
    status: 'active',
    connectedAt: '2026-11-02T10:12:00.000Z',
    lastSyncedAt: '2026-12-05T06:00:00.000Z',
  },
  {
    id: 'demo-conn-2',
    broker: 'alor',
    externalAccountId: 'ALOR-7541',
    status: 'expired',
    connectedAt: '2026-09-14T08:30:00.000Z',
    lastSyncedAt: '2026-11-28T07:40:00.000Z',
  },
];

export const DEMO_BROKERS = BROKERS;

export const DEMO_CHILDREN = [
  { id: 'demo-child-1', name: 'Аня', email: 'anya@example.com', createdAt: '2026-09-01T12:00:00.000Z' },
];

export const DEMO_TARIFFS = [
  {
    name: 'Бесплатный',
    price: '0 ₽',
    features: ['1 портфель', 'до 10 активов', 'календарь выплат', 'импорт отчётов'],
    current: true,
    available: true,
  },
  {
    name: 'Семейный',
    price: '299 ₽ / мес',
    features: ['детский режим', 'несколько портфелей', 'API-брокеры', 'экспорт данных'],
    current: false,
    available: false,
  },
  {
    name: 'Про',
    price: '790 ₽ / мес',
    features: ['без лимита активов', 'мультивалютность', 'планировщик синхронизации'],
    current: false,
    available: false,
  },
];

export const DEMO_CHILD_SCREEN: ChildScreenData = {
  childName: 'Аня',
  progress: { step: 2, total: 5, label: 'Разбираемся с дивидендами', percent: 40, stars: 2 },
  piggyBank: { amount: 1450, goalTitle: 'Наушники', goalTarget: 3000, currency: 'RUB' },
  deposit: { amount: 5000, ratePct: 16, monthsLeft: 6, currency: 'RUB' },
  demoPortfolio: {
    name: 'Учебный портфель',
    totalValue: 10000,
    currency: 'RUB',
    items: [
      { id: 'demo-item-1', name: 'Акции кондитерской', amount: 4000, kind: 'stock', emoji: '🍫' },
      { id: 'demo-item-2', name: 'Вклад в банке', amount: 5000, kind: 'deposit', emoji: '🏦' },
      { id: 'demo-item-3', name: 'Серебряная монета', amount: 1000, kind: 'metal', emoji: '🪙' },
    ],
  },
  quiz: [
    {
      id: 'q1',
      question: 'Что такое дивиденды?',
      options: ['Часть прибыли компании, которой она делится с акционерами', 'Плата за хранение акций', 'Штраф за продажу акций'],
      correctIndex: 0,
      explanation: 'Дивиденды — это часть прибыли, которую компания платит владельцам акций. Размер зависит от решения совета директоров.',
    },
    {
      id: 'q2',
      question: 'Зачем нужен резервный фонд?',
      options: ['Чтобы деньги не тратились на мелочи', 'Чтобы покрыть неожиданные расходы без долгов', 'Чтобы получать больше дивидендов'],
      correctIndex: 1,
      explanation: 'Резерв на 3–6 месяцев расходов позволяет не брать кредит, если сломался телефон или потерялась работа.',
    },
    {
      id: 'q3',
      question: 'Цена акции упала на 20 %. Что произошло с количеством твоих акций?',
      options: ['Уменьшилось на 20 %', 'Осталось прежним', 'Выросло на 20 %'],
      correctIndex: 1,
      explanation: 'Количество акций не меняется от цены — меняется только их стоимость. Акции дешевеют и дорожают, а штуки остаются те же.',
    },
  ],
};
