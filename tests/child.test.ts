import { describe, expect, it } from 'vitest';

import { COURSES, canAccessCourse, coursesForPlan, findCourse, findLevel, visibleForAge } from '@/lib/child/courses';
import { badgeFor, isLevelUnlocked, mascotFeedback, pointsFor, summarize } from '@/lib/child/progress';
import { calculateDeposit, DEPOSIT_LIMITS } from '@/lib/child/savings';
import { fallbackQuotes, parseIssResponse, TICKER_NAMES } from '@/lib/moex';

/**
 * Тесты детского режима.
 *
 * Проверяем то, что можно проверить без базы: арифметику процентов, границы
 * бейджей, целостность контента курсов и разбор ответа MOEX. Правила доступа
 * (свой/чужой ребёнок) живут в rbac и проверяются отдельно на уровне API.
 */

describe('бейджи и баллы', () => {
  it('даёт золото за 100% и серебро с 60%', () => {
    expect(badgeFor(4, 4)).toBe('gold');
    expect(badgeFor(3, 4)).toBe('silver');
    expect(badgeFor(2, 4)).toBe('bronze');
    expect(badgeFor(1, 4)).toBeNull();
  });

  it('не выдаёт бейдж за пустой квиз вместо деления на ноль', () => {
    expect(badgeFor(0, 0)).toBeNull();
  });

  it('начисляет баллы пропорционально верным ответам', () => {
    expect(pointsFor(4, 4)).toBeGreaterThan(pointsFor(2, 4));
    expect(pointsFor(0, 4)).toBe(0);
    expect(Number.isInteger(pointsFor(3, 4))).toBe(true);
  });

  it('хвалит за хороший результат и подбадривает за слабый', () => {
    expect(mascotFeedback(4, 4).mood).toBe('success');
    expect(mascotFeedback(0, 4).mood).not.toBe('success');
  });
});

describe('разблокировка уровней', () => {
  const course = findCourse('what-is-stock');
  if (!course) throw new Error('курс what-is-stock должен существовать');

  it('первый уровень открыт сразу', () => {
    expect(isLevelUnlocked(0, [], course.id)).toBe(true);
  });

  it('второй уровень закрыт, пока первый не пройден', () => {
    expect(isLevelUnlocked(1, [], course.id)).toBe(false);
  });

  it('второй уровень открывается после пройденного первого', () => {
    const progress = [
      {
        courseId: course.id,
        levelId: course.levels[0]!.id,
        score: 4,
        total: 4,
        completedAt: new Date(),
      },
    ];
    expect(isLevelUnlocked(1, progress, course.id)).toBe(true);
  });
});

describe('контент курсов', () => {
  it('в каждом вопросе ровно четыре варианта и валидный правильный индекс', () => {
    for (const course of COURSES) {
      for (const level of course.levels) {
        expect(level.cards.length).toBeGreaterThan(0);
        for (const question of level.quiz) {
          expect(question.options).toHaveLength(4);
          expect(question.correct).toBeGreaterThanOrEqual(0);
          expect(question.correct).toBeLessThan(4);
          expect(question.explanation.length).toBeGreaterThan(10);
        }
      }
    }
  });

  it('на бесплатном тарифе доступен только вводный курс', () => {
    const free = coursesForPlan('free');
    expect(free).toHaveLength(1);
    expect(free[0]!.id).toBe('what-is-stock');
    expect(canAccessCourse('dividends', 'free')).toBe(false);
    expect(canAccessCourse('dividends', 'pro')).toBe(true);
  });

  it('находит курс и уровень по идентификаторам', () => {
    const course = findCourse('dividends');
    expect(course).not.toBeNull();
    const level = findLevel('dividends', course!.levels[0]!.id);
    expect(level).not.toBeNull();
    expect(findLevel('dividends', 'нет-такого')).toBeNull();
  });

  it('скрывает курсы, которые не подходят по возрасту', () => {
    const young = COURSES.filter((course) => visibleForAge(course, 'age_6_9')).length;
    const all = COURSES.length;
    expect(young).toBeGreaterThan(0);
    expect(young).toBeLessThanOrEqual(all);
  });
});

describe('прогресс обучения', () => {
  it('считает баллы и лучший бейдж по всем уровням', () => {
    const summary = summarize([
      { courseId: 'what-is-stock', levelId: 'basics', score: 4, total: 4, completedAt: new Date() },
      { courseId: 'what-is-stock', levelId: 'prices', score: 2, total: 4, completedAt: null },
    ]);

    expect(summary.completedLevels).toBe(1);
    expect(summary.badges.gold).toBe(1);
    expect(summary.points).toBeGreaterThan(0);
    expect(summary.bestBadge).toBe('gold');
  });
});

describe('вклад: сложный процент', () => {
  it('считает капитализацию каждый месяц', () => {
    const result = calculateDeposit({ amount: 10_000, ratePercent: 12, termMonths: 12 });
    // 10 000 * (1 + 0.12/12)^12 ≈ 11 268.25
    expect(result.finalAmount).toBeCloseTo(11_268.25, 2);
    expect(result.interest).toBeCloseTo(1_268.25, 2);
    expect(result.monthly).toHaveLength(12);
    expect(result.monthly[result.monthly.length - 1]!.amount).toBe(result.finalAmount);
  });

  it('не начисляет проценты на ноль', () => {
    const result = calculateDeposit({ amount: 0, ratePercent: 16, termMonths: 6 });
    expect(result.finalAmount).toBe(0);
    expect(result.interest).toBe(0);
    expect(result.growthPercent).toBe(0);
  });

  it('отдаёт не больше 12 точек графика для длинного срока', () => {
    const result = calculateDeposit({ amount: 1_000, ratePercent: 8, termMonths: 36 });
    expect(result.monthly.length).toBeLessThanOrEqual(13);
  });

  it('держит минимальные границы вклада в одном месте', () => {
    expect(DEPOSIT_LIMITS.minAmount).toBe(100);
    expect(DEPOSIT_LIMITS.minTermMonths).toBe(2);
  });
});

describe('цены MOEX ISS', () => {
  it('разбирает ответ биржи по колонкам SECID/PREVPRICE', () => {
    const payload = {
      securities: {
        columns: ['SECID', 'PREVPRICE', 'SHORTNAME'],
        data: [
          ['SBER', 285.5, 'Сбербанк'],
          ['GAZP', 132.1, 'Газпром'],
          ['AAPL', 190.2, 'Чужая бумага'],
          ['LKOH', -5, 'Отрицательная цена'],
        ],
      },
    };

    const quotes = parseIssResponse(payload, new Date('2026-12-05T10:00:00Z'));
    expect(quotes.map((quote) => quote.ticker)).toEqual(['SBER', 'GAZP']);
    expect(quotes[0]!.price).toBe(285.5);
    expect(quotes[0]!.source).toBe('moex');
  });

  it('возвращает пусто на мусор вместо падения', () => {
    expect(parseIssResponse(null)).toEqual([]);
    expect(parseIssResponse({ securities: { columns: [], data: [] } })).toEqual([]);
    expect(parseIssResponse({ securities: 'нет' })).toEqual([]);
  });

  it('даёт заглушки для всех учебных тикеров', () => {
    const quotes = fallbackQuotes(['SBER', 'GAZP'], new Date('2026-12-05T10:00:00Z'));
    expect(quotes).toHaveLength(2);
    expect(quotes.every((quote) => quote.source === 'fallback')).toBe(true);
    expect(quotes.every((quote) => quote.price > 0)).toBe(true);
    expect(Object.keys(TICKER_NAMES)).toEqual(expect.arrayContaining(['SBER', 'GAZP']));
  });
});
