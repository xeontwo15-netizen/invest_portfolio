/**
 * Проверка ответов квиза и запись прогресса.
 *
 * Правильные ответы никогда не покидают сервер до проверки: клиент присылает
 * `{ questionId, optionIndex }`, сервер возвращает результат и объяснения.
 * Прогресс хранит лучший результат (по числу верных), чтобы повторное
 * прохождение могло улучшить бейдж, но не могло его ухудшить.
 */

import { prisma } from '@/lib/prisma'

import { canAccessCourse, findCourse, findLevel } from './courses'
import { badgeFor, mascotFeedback, pointsFor, type Badge } from './progress'
import { planForChild } from './profile'

export type AnswerInput = { questionId: string; optionIndex: number }

export type AnswerResult = {
  questionId: string
  correct: boolean
  correctIndex: number
  explanation: string
}

export type SubmitResult = {
  score: number
  total: number
  badge: Badge | null
  points: number
  bestScore: number
  passed: boolean
  feedback: { mood: 'success' | 'explain' | 'error'; text: string }
  results: AnswerResult[]
}

export class CourseError extends Error {
  constructor(
    readonly code: 'not_found' | 'locked' | 'invalid_answers',
    message: string,
  ) {
    super(message)
    this.name = 'CourseError'
  }
}

export async function submitLevel(
  childId: string,
  input: { courseId: string; levelId: string; answers: AnswerInput[] },
): Promise<SubmitResult> {
  const course = findCourse(input.courseId)
  if (!course) throw new CourseError('not_found', 'Курс не найден')

  const plan = await planForChild(childId)
  if (!canAccessCourse(course.id, plan)) {
    throw new CourseError('locked', 'Курс доступен на тарифе Pro')
  }

  const level = findLevel(course.id, input.levelId)
  if (!level) throw new CourseError('not_found', 'Уровень не найден')
  if (input.answers.length === 0) {
    throw new CourseError('invalid_answers', 'Нужно ответить хотя бы на один вопрос')
  }

  const answerById = new Map(input.answers.map((answer) => [answer.questionId, answer.optionIndex]))
  const results: AnswerResult[] = level.quiz.map((question) => {
    const chosen = answerById.get(question.id)
    return {
      questionId: question.id,
      correct: chosen === question.correct,
      correctIndex: question.correct,
      explanation: question.explanation,
    }
  })

  const total = level.quiz.length
  const score = results.filter((result) => result.correct).length
  const badge = badgeFor(score, total)
  const passed = score / total >= 0.5

  const previous = await prisma.courseProgress.findUnique({
    where: {
      childId_courseId_levelId: { childId, courseId: course.id, levelId: level.id },
    },
  })

  const bestScore = Math.max(previous?.score ?? 0, score)
  const bestTotal = previous && (previous.score ?? 0) > score ? previous.total : total
  const bestBadge = badgeFor(bestScore, bestTotal)

  await prisma.courseProgress.upsert({
    where: {
      childId_courseId_levelId: { childId, courseId: course.id, levelId: level.id },
    },
    create: {
      childId,
      courseId: course.id,
      levelId: level.id,
      score,
      total,
      badge: badge ?? undefined,
      completedAt: passed ? new Date() : null,
    },
    update: {
      score: bestScore,
      total: bestTotal,
      badge: bestBadge ?? previous?.badge ?? null,
      completedAt: passed ? (previous?.completedAt ?? new Date()) : previous?.completedAt ?? null,
    },
  })

  return {
    score,
    total,
    badge,
    points: pointsFor(score, total),
    bestScore,
    passed,
    feedback: mascotFeedback(score, total),
    results,
  }
}
