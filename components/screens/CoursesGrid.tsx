'use client';

/**
 * Сетка курсов детского режима.
 *
 * Карточка курса — это «обложка»: название, эмодзи, короткое описание и
 * уровни. Клиентский компонент, потому что ребёнок выбирает уровень и ждёт
 * мгновенной подсветки, а не полной перезагрузки страницы; сами данные
 * приходят с сервера готовыми (см. lib/child/learning.ts).
 *
 * Закрытые уровни не прячем: видимая цель («прошёл 1 из 3 — откроется
 * следующий») мотивирует сильнее, чем пустой экран.
 */

import Link from 'next/link';

import { Badge } from '@/components/ui/Badge';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { ProgressBar } from '@/components/ui/ProgressBar';
import type { CourseView } from '@/lib/child/learning';
import styles from './CoursesGrid.module.css';

const BADGE_LABEL: Record<'bronze' | 'silver' | 'gold', string> = {
  bronze: 'Бронза',
  silver: 'Серебро',
  gold: 'Золото',
};

const LOCK_REASON: Record<'plan' | 'age', string> = {
  plan: 'Открывается на тарифе «Семейный»',
  age: 'Этот курс чуть позже — подрастёшь и откроется',
};

export function CoursesGrid({ courses }: { courses: CourseView[] }) {
  return (
    <div className={styles.grid}>
      {courses.map((course) => {
        const done = course.levels.filter((level) => level.completedAt !== null).length;
        const percent = course.levels.length === 0 ? 0 : Math.round((done / course.levels.length) * 100);

        return (
          <Card key={course.id} variant="elevated" className={styles.card}>
            <CardHeader
              title={`${course.emoji} ${course.title}`}
              subtitle={course.summary}
              action={
                course.lockedReason ? (
                  <Badge tone="neutral" variant="soft" size="sm">
                    {course.lockedReason === 'plan' ? 'Pro' : 'Позже'}
                  </Badge>
                ) : (
                  <Badge tone={done === course.levels.length ? 'success' : 'accent'} variant="soft" size="sm">
                    {done} из {course.levels.length}
                  </Badge>
                )
              }
            />
            <CardBody>
              <ProgressBar
                value={percent}
                max={100}
                tone={done === course.levels.length ? 'success' : 'accent'}
                label="Пройдено"
                valueLabel={`${percent}%`}
              />

              {course.lockedReason ? (
                <p className={styles.lockedHint}>{LOCK_REASON[course.lockedReason]}</p>
              ) : null}

              <ul className={styles.levels}>
                {course.levels.map((level) => (
                  <li key={level.id} className={styles.level}>
                    {level.locked ? (
                      <span className={styles.levelLocked}>
                        <span className={styles.levelNumber}>{level.number}</span>
                        <span className={styles.levelTitle}>{level.title}</span>
                        <span className={styles.levelNote}>закрыт</span>
                      </span>
                    ) : (
                      <Link href={`/child/course/${course.id}/${level.id}`} className={styles.levelLink}>
                        <span className={styles.levelNumber}>{level.number}</span>
                        <span className={styles.levelTitle}>{level.title}</span>
                        {level.badge ? (
                          <Badge tone={level.badge === 'gold' ? 'warning' : 'neutral'} variant="soft" size="sm">
                            {BADGE_LABEL[level.badge]}
                          </Badge>
                        ) : (
                          <span className={styles.levelNote}>
                            {level.score !== null ? `${level.score}/${level.total}` : `${level.totalQuestions} вопросов`}
                          </span>
                        )}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </CardBody>
          </Card>
        );
      })}
    </div>
  );
}
