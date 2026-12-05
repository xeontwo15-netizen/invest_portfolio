/**
 * Правила начисления баллов, бейджей и открытия уровней.
 *
 * Одно место, где живёт «педагогика»: если поменять порог зачёта, это
 * отразится и в API, и в интерфейсе, и в тестах — без дублирования условий.
 *
 * Почему баллы считаются на лету, а не хранятся: у ребёнка один и тот же
 * уровень можно проходить повторно, а награда не должна накапливаться
 * бесконечно. В БД лежит лучший результат (`score`/`total`/`badge`),
 * баллы — производная от него.
 */

export type Plan = 'free' | 'pro'

/** Минимальная доля верных ответов, чтобы уровень считался пройденным. */
export const PASS_RATIO = 0.5
/** С этого результата дают «серебро» и открывают следующий уровень. */
export const SILVER_RATIO = 0.6

export type ProgressLike = {
  courseId: string
  levelId: string
  score: number
  total: number
  completedAt: Date | null
}

export type Badge = 'bronze' | 'silver' | 'gold'

/**
 * Бейдж за результат. Порядок важный: сначала «золото» (без ошибок),
 * потом «серебро», потом «бронза» за сам факт прохождения.
 */
export function badgeFor(score: number, total: number): Badge | null {
  if (total <= 0 || score < 0) return null
  const ratio = score / total
  if (score === total) return 'gold'
  if (ratio >= SILVER_RATIO) return 'silver'
  if (ratio >= PASS_RATIO) return 'bronze'
  return null
}

/** Баллы за один уровень: 10 за каждый верный ответ плюс бонус за бейдж. */
export function pointsFor(score: number, total: number): number {
  if (total <= 0 || score <= 0) return 0
  const base = Math.min(score, total) * 10
  const badge = badgeFor(score, total)
  const bonus = badge === 'gold' ? 20 : badge === 'silver' ? 10 : 0
  return base + bonus
}

export function isPassed(score: number, total: number): boolean {
  return total > 0 && score / total >= PASS_RATIO
}

/**
 * Открыт ли уровень: первый — всегда, следующий — только если предыдущий
 * пройден на «серебро» и выше (иначе ребёнок листает курс, не понимая базы).
 */
export function isLevelUnlocked(
  levelIndex: number,
  progress: readonly ProgressLike[],
  courseId: string,
): boolean {
  if (levelIndex === 0) return true
  const previousId = `level-${levelIndex}`
  const previous = progress.find(
    (item) => item.courseId === courseId && item.levelId === previousId,
  )
  if (!previous) return false
  return previous.total > 0 && previous.score / previous.total >= SILVER_RATIO
}

/** Итог по всем курсам: сколько пройдено, сколько баллов, какие бейджи. */
export type LearningSummary = {
  points: number
  completedLevels: number
  passedLevels: number
  badges: { gold: number; silver: number; bronze: number }
  /** Лучший бейдж за всё время — его показывает маскот. */
  bestBadge: Badge | null
}

const BADGE_WEIGHT: Record<Badge, number> = { bronze: 1, silver: 2, gold: 3 }

export function summarize(progress: readonly ProgressLike[]): LearningSummary {
  const summary: LearningSummary = {
    points: 0,
    completedLevels: 0,
    passedLevels: 0,
    badges: { gold: 0, silver: 0, bronze: 0 },
    bestBadge: null,
  }

  for (const item of progress) {
    summary.points += pointsFor(item.score, item.total)
    if (item.completedAt) summary.completedLevels += 1
    if (!isPassed(item.score, item.total)) continue
    summary.passedLevels += 1

    const badge = badgeFor(item.score, item.total)
    if (!badge) continue
    summary.badges[badge] += 1
    if (!summary.bestBadge || BADGE_WEIGHT[badge] > BADGE_WEIGHT[summary.bestBadge]) {
      summary.bestBadge = badge
    }
  }

  return summary
}

/** Сколько уровней в курсе — нужно, чтобы показать «2 из 3». */
export function levelNumber(levelId: string): number {
  const match = /^level-(\d+)$/.exec(levelId)
  return match ? Number(match[1]) : 0
}

/**
 * Текст похвалы для маскота. Разделяем «прошёл» и «почти»: ребёнку важно
 * понимать, что произошло, а не просто видеть «0 из 4».
 */
export function mascotFeedback(score: number, total: number): { mood: 'success' | 'explain' | 'error'; text: string } {
  const badge = badgeFor(score, total)
  if (badge === 'gold') {
    return { mood: 'success', text: 'Всё верно, ни одной ошибки! Ты разобрался лучше многих взрослых.' }
  }
  if (badge === 'silver' || (total > 0 && score / total >= PASS_RATIO)) {
    return { mood: 'success', text: `Хороший результат: ${score} из ${total}. Ещё чуть-чуть — и будет без ошибок.` }
  }
  if (score > 0) {
    return { mood: 'explain', text: `Пока ${score} из ${total}. Давай перечитаем карточки и попробуем снова — с второго раза получается почти у всех.` }
  }
  return { mood: 'explain', text: 'Не страшно! Прочитай карточки ещё раз — там есть подсказки почти на каждый вопрос.' }
}
