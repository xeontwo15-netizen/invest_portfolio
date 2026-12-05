import { prisma } from '@/lib/prisma';

/**
 * Детский режим.
 *
 * Здесь намеренно НЕТ реальных денег и брокерских подключений — ни одного
 * запроса к BrokerConnection. Всё, что видит ребёнок, помечено как демо:
 * это правило из ТЗ («child — без доступа к реальным деньгам»), и оно должно
 * быть видно в интерфейсе, а не только в коде.
 *
 * Прогресс ребёнка (шаги, звёзды) пока живёт в памяти рендера: для MVP это
 * демо-сценарий. Когда появится Goal/Quiz-модель, сюда придут реальные данные,
 * интерфейс экрана не изменится.
 */

export type QuizQuestion = {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
};

export type ChildScreenData = {
  childName: string;
  progress: {
    step: number;
    total: number;
    label: string;
    percent: number;
    stars: number;
  };
  /** «Копилка» — отложено ребёнком. */
  piggyBank: { amount: number; goalTitle: string; goalTarget: number; currency: string };
  /** «Вклад» — учебный пример, не реальный банковский продукт. */
  deposit: { amount: number; ratePct: number; monthsLeft: number; currency: string };
  /** Демо-портфель: три понятных примера, без тикеров-загадок. */
  demoPortfolio: {
    name: string;
    totalValue: number;
    currency: string;
    items: { id: string; name: string; amount: number; kind: string; emoji: string }[];
  };
  quiz: QuizQuestion[];
};

const DEMO_QUIZ: QuizQuestion[] = [
  {
    id: 'q1',
    question: 'Что такое дивиденды?',
    options: [
      'Часть прибыли компании, которой она делится с акционерами',
      'Штраф за раннюю продажу акций',
      'Плата за хранение акций в банке',
    ],
    correctIndex: 0,
    explanation: 'Дивиденды — это часть прибыли, которую компания выплачивает владельцам акций.',
  },
  {
    id: 'q2',
    question: 'Зачем нужен запасной «резервный фонд»?',
    options: [
      'Чтобы покупать больше акций каждый месяц',
      'Чтобы было на что жить, если доход временно пропал',
      'Чтобы платить налоги',
    ],
    correctIndex: 1,
    explanation: 'Резерв покрывает несколько месяцев обычных расходов — тогда не придётся продавать активы в неудачный момент.',
  },
  {
    id: 'q3',
    question: 'Если цена акции упала, что происходит с количеством акций у тебя?',
    options: ['Их становится меньше', 'Количество не меняется, меняется цена', 'Они исчезают'],
    correctIndex: 1,
    explanation: 'Количество акций остаётся тем же. Меняется только их оценка — поэтому падение на бумаге ещё не потеря.',
  },
];

const DEMO_PORTFOLIO = [
  { id: 'd1', name: 'Акции «Ромашка»', amount: 6_000, kind: 'Акции', emoji: '🌼' },
  { id: 'd2', name: 'Облигация «Солнышко»', amount: 4_000, kind: 'Облигации', emoji: '☀️' },
  { id: 'd3', name: 'Копилка на велосипед', amount: 2_400, kind: 'Копилка', emoji: '🚲' },
];

export async function loadChildScreen(childId: string): Promise<ChildScreenData | null> {
  const child = await prisma.user.findUnique({
    where: { id: childId },
    select: { id: true, name: true, email: true },
  });
  if (!child) return null;

  const total = 5;
  const step = 2;
  const items = DEMO_PORTFOLIO;
  const totalValue = items.reduce((sum, item) => sum + item.amount, 0);

  return {
    childName: child.name ?? child.email.split('@')[0] ?? 'Друг',
    progress: {
      step,
      total,
      label: 'Путь инвестора: первые шаги',
      percent: Math.round((step / total) * 100),
      stars: 3,
    },
    piggyBank: {
      amount: 2_400,
      goalTitle: 'Велосипед',
      goalTarget: 25_000,
      currency: 'RUB',
    },
    deposit: { amount: 5_000, ratePct: 8, monthsLeft: 6, currency: 'RUB' },
    demoPortfolio: { name: 'Мой демо-портфель', totalValue, currency: 'RUB', items },
    quiz: DEMO_QUIZ,
  };
}
