/**
 * Сборка учебного экрана: курсы + прогресс + доступ по тарифу.
 *
 * Это «серверная» часть детского режима: страница получает уже готовые данные,
 * клиентские компоненты занимаются только интерактивом (квиз, копилка, сделки).
 */

import { prisma } from '@/lib/prisma'

import { COURSES, coursesForPlan, visibleForAge, type Course } from './courses'
import { badgeFor, isLevelUnlocked, summarize, type LearningSummary, type ProgressLike } from './progress'
import { AGE_GROUP_LABELS, planForChild, type AgeGroup } from './profile'

export type CourseLevelView = {
  id: string
  title: string
  number: number
  totalQuestions: number
  locked: boolean
  score: number | null
  total: number | null
  badge: 'bronze' | 'silver' | 'gold' | null
  completedAt: string | null
}

export type CourseView = {
  id: string
  title: string
  emoji: string
  summary: string
  accessible: boolean
  /** Причина, по которой курс недоступен: тариф или возраст. */
  lockedReason: 'plan' | 'age' | null
  levels: CourseLevelView[]
}

export type LearningView = {
  childId: string
  plan: 'free' | 'pro'
  ageGroup: AgeGroup
  ageGroupLabel: string
  courses: CourseView[]
  summary: LearningSummary
}

function progressKey(courseId: string, levelId: string): string {
  return `${courseId}::${levelId}`
}

export async function loadLearningView(
  childId: string,
  ageGroup: AgeGroup,
): Promise<LearningView> {
  const plan = await planForChild(childId)
  const rows = await prisma.courseProgress.findMany({
    where: { childId },
    orderBy: { updatedAt: 'desc' },
  })

  const progress: ProgressLike[] = rows.map((row) => ({
    courseId: row.courseId,
    levelId: row.levelId,
    score: row.score,
    total: row.total,
    completedAt: row.completedAt,
  }))
  const byKey = new Map(progress.map((item) => [progressKey(item.courseId, item.levelId), item]))
  const available = new Set(coursesForPlan(plan).map((course) => course.id))

  const courses: CourseView[] = COURSES.map((course) => {
    const accessible = available.has(course.id)
    const fitsAge = visibleForAge(course, ageGroup)
    const lockedReason: CourseView['lockedReason'] = !accessible ? 'plan' : !fitsAge ? 'age' : null

    const levels: CourseLevelView[] = course.levels.map((level, index) => {
      const item = byKey.get(progressKey(course.id, level.id))
      return {
        id: level.id,
        title: level.title,
        number: index + 1,
        totalQuestions: level.quiz.length,
        locked: lockedReason !== null || !isLevelUnlocked(index, progress, course.id),
        score: item?.score ?? null,
        total: item?.total ?? null,
        badge: item ? badgeFor(item.score, item.total) : null,
        completedAt: item?.completedAt ? item.completedAt.toISOString() : null,
      }
    })

    return {
      id: course.id,
      title: course.title,
      emoji: course.emoji,
      summary: course.summary,
      accessible: lockedReason === null,
      lockedReason,
      levels,
    }
  })

  return {
    childId,
    plan,
    ageGroup,
    ageGroupLabel: AGE_GROUP_LABELS[ageGroup],
    courses,
    summary: summarize(progress),
  }
}

/** Полный контент одного уровня — для страницы курса и для отправки ответов. */
export type LevelContent = {
  course: { id: string; title: string; emoji: string }
  level: { id: string; title: string; number: number }
  cards: Array<{ title: string; text: string }>
  quiz: Array<{
    id: string
    question: string
    options: [string, string, string, string]
  }>
}

export function levelContent(course: Course, levelId: string): LevelContent | null {
  const index = course.levels.findIndex((level) => level.id === levelId)
  if (index === -1) return null
  const level = course.levels[index]!

  return {
    course: { id: course.id, title: course.title, emoji: course.emoji },
    level: { id: level.id, title: level.title, number: index + 1 },
    cards: level.cards,
    // Ни правильный ответ, ни объяснение не уходят в браузер до проверки:
    // иначе квиз можно «пройти», просто заглянув в ответ API.
    quiz: level.quiz.map((question) => ({
      id: question.id,
      question: question.question,
      options: question.options,
    })),
  }
}
