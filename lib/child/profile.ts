/**
 * Профиль ребёнка и тариф семьи.
 *
 * `ChildProfile` — игровой профиль (имя, возрастная группа, аватар, согласие
 * родителя). Он создаётся лениво: аккаунты детей существовали раньше, чем
 * появился детский контур, и не должны остаться без профиля.
 *
 * Тариф берём у родителя, а не у ребёнка: покупает подписку семья, ребёнок
 * не может «проапгрейдить» себя сам.
 */

import { prisma } from '@/lib/prisma'
import { planForChild as planForChildAccount } from '@/lib/subscriptions'

import type { Plan } from './progress'

export type AgeGroup = 'age_6_9' | 'age_10_13' | 'age_14_17'

export type ChildProfileView = {
  id: string
  childId: string
  displayName: string
  ageGroup: AgeGroup
  avatarId: string
  consentGivenByParent: boolean
  consentAt: string | null
}

export const AGE_GROUP_LABELS: Record<AgeGroup, string> = {
  age_6_9: '6–9 лет',
  age_10_13: '10–13 лет',
  age_14_17: '14–17 лет',
}

export const AVATARS = ['mia', 'robot', 'fox', 'star'] as const
export type AvatarId = (typeof AVATARS)[number]

function toView(profile: {
  id: string
  childId: string
  displayName: string
  ageGroup: string
  avatarId: string
  consentGivenByParent: boolean
  consentAt: Date | null
}): ChildProfileView {
  return {
    id: profile.id,
    childId: profile.childId,
    displayName: profile.displayName,
    ageGroup: profile.ageGroup as AgeGroup,
    avatarId: profile.avatarId,
    consentGivenByParent: profile.consentGivenByParent,
    consentAt: profile.consentAt ? profile.consentAt.toISOString() : null,
  }
}

/**
 * Возвращает профиль, создавая его при первом входе ребёнка.
 * Согласие по умолчанию `false`: пока родитель не подтвердил, детский
 * контур работает в ограниченном режиме (только чтение курсов).
 */
export async function ensureChildProfile(params: {
  childId: string
  parentId: string | null
  displayName: string
}): Promise<ChildProfileView> {
  const existing = await prisma.childProfile.findUnique({ where: { childId: params.childId } })
  if (existing) return toView(existing)

  if (!params.parentId) {
    throw new Error('Профиль ребёнка нельзя создать без родителя')
  }

  const created = await prisma.childProfile.create({
    data: {
      childId: params.childId,
      parentId: params.parentId,
      displayName: params.displayName,
      ageGroup: 'age_10_13',
      avatarId: 'mia',
      consentGivenByParent: false,
    },
  })
  return toView(created)
}

export async function getChildProfile(childId: string): Promise<ChildProfileView | null> {
  const profile = await prisma.childProfile.findUnique({ where: { childId } })
  return profile ? toView(profile) : null
}

export type ChildProfileInput = {
  displayName?: string
  ageGroup?: AgeGroup
  avatarId?: string
  /** Передан `true` — родитель подтверждает согласие на обработку данных ребёнка. */
  consent?: boolean
}

/**
 * Изменение профиля. Согласие можно только поставить: отзыв оформляется
 * отвязкой ребёнка в настройках, чтобы не осталось «полуживого» профиля.
 */
export async function updateChildProfile(
  childId: string,
  parentId: string,
  input: ChildProfileInput,
): Promise<ChildProfileView> {
  const profile = await prisma.childProfile.findUnique({ where: { childId } })
  if (!profile) throw new Error('Профиль ребёнка не найден')
  if (profile.parentId !== parentId) throw new Error('Профиль принадлежит другому родителю')

  const consentNow = input.consent === true && !profile.consentGivenByParent
  const updated = await prisma.childProfile.update({
    where: { childId },
    data: {
      displayName: input.displayName ?? profile.displayName,
      ageGroup: input.ageGroup ?? profile.ageGroup,
      avatarId: input.avatarId ?? profile.avatarId,
      ...(consentNow ? { consentGivenByParent: true, consentAt: new Date() } : {}),
    },
  })
  return toView(updated)
}

/** Тариф семьи: смотрим на родителя ребёнка. */
/**
 * Тариф ребёнка — это тариф родителя (см. lib/subscriptions.ts). Здесь только
 * приведение к типу Plan: считать состояние подписки должен один модуль,
 * иначе grace period в детском режиме и в лимитах начнёт расходиться.
 */
export async function planForChild(childId: string): Promise<Plan> {
  return planForChildAccount(childId)
}

/** Параметр `plan` из URL/тела запроса — только для тестов и админских превью. */
export function normalizePlan(value: unknown): Plan {
  return value === 'pro' ? 'pro' : 'free'
}
