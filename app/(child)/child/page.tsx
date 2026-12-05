import { redirect } from 'next/navigation';

import { ChildPlayground } from '@/components/screens/ChildPlayground';
import { CoursesGrid } from '@/components/screens/CoursesGrid';
import { Badge } from '@/components/ui/Badge';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Mascot } from '@/components/ui/Mascot';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { loadLearningView } from '@/lib/child/learning';
import { ensureChildProfile, getChildProfile } from '@/lib/child/profile';
import { getDemoPortfolio } from '@/lib/child/portfolio';
import { getPiggyBank, listDeposits } from '@/lib/child/savings';
import { assertChildAccess, getSessionUser } from '@/lib/rbac';
import styles from './page.module.css';

/**
 * Детский режим: учебный портфель, копилка, вклад и курсы.
 *
 * Всё на виртуальных деньгах. Реальные суммы родителя сюда не попадают
 * физически: страница читает только таблицы child_* (профиль, демо-портфель,
 * копилка, вклады, прогресс курсов) и ни одного запроса к Portfolio/Asset.
 *
 * Привязка проверяется в layout и повторно здесь — страницу можно запросить
 * напрямую по адресу.
 */

export const dynamic = 'force-dynamic';

export default async function ChildPage() {
  const user = await getSessionUser();
  if (!user) redirect('/login');

  let childId: string;
  try {
    childId = await assertChildAccess(user, null);
  } catch {
    redirect('/dashboard?error=no_child_linked');
  }

  // Профиль создаётся лениво: ребёнок мог появиться до включения детского
  // режима. Согласие родителя при этом уже записано в audit_log (см. API).
  const existingProfile = await getChildProfile(childId);
  const profile =
    existingProfile ??
    (await ensureChildProfile({
      childId,
      parentId: user.role === 'child' ? user.parentId : user.id,
      displayName: user.name ?? 'Друг',
    }));

  const learning = await loadLearningView(childId, profile.ageGroup);
  const [portfolio, piggyBank, deposits] = await Promise.all([
    getDemoPortfolio(childId, learning.plan),
    getPiggyBank(childId),
    listDeposits(childId),
  ]);

  const { summary } = learning;
  const totalLevels = learning.courses.reduce((sum, course) => sum + course.levels.length, 0);
  const badgeCount = summary.badges.gold + summary.badges.silver + summary.badges.bronze;

  return (
    <div className={styles.page}>
      <section className={styles.hero}>
        <Mascot pose="hello" size={112} />
        <div className={styles.heroText}>
          <h1 className={styles.heroTitle}>Привет, {profile.displayName}! Я Мия</h1>
          <p className={styles.heroLead}>
            Здесь всё понарошку, как в игре: акции, копилка и вклад на виртуальные деньги. Ошибки ничего не стоят —
            зато видно, как растут и падают цены.
          </p>

          <div className={styles.stars} aria-label={`Баллов: ${summary.points}, бейджей: ${badgeCount}`}>
            {Array.from({ length: totalLevels }).map((_, index) => (
              <span
                key={index}
                className={index < summary.completedLevels ? styles.starOn : styles.starOff}
                aria-hidden
              >
                ★
              </span>
            ))}
            <span className={styles.starsText}>
              {summary.completedLevels} из {totalLevels} уровней · {summary.points} баллов
            </span>
          </div>
        </div>
      </section>

      <ChildPlayground portfolio={portfolio} piggyBank={piggyBank} deposits={deposits} />

      <section className={styles.coursesSection} id="courses">
        <div className={styles.sectionHead}>
          <h2 className={styles.sectionTitle}>Курсы</h2>
          <Badge tone={learning.plan === 'pro' ? 'accent' : 'neutral'} variant="soft" size="sm">
            {learning.plan === 'pro' ? 'Тариф «Семейный»: все курсы' : 'Бесплатный тариф: вводный курс'}
          </Badge>
        </div>
        <p className={styles.sectionHint}>
          Короткие карточки, потом четыре варианта ответа — и Мия объясняет, почему так. Для {learning.ageGroupLabel}.
        </p>

        <CoursesGrid courses={learning.courses} />
      </section>

      <Card variant="elevated">
        <CardHeader title="Путь инвестора" subtitle="Чем больше уровней пройдено, тем выше бейдж" />
        <CardBody>
          <ProgressBar
            value={summary.completedLevels}
            max={Math.max(1, totalLevels)}
            tone="accent"
            size="lg"
            label="Пройдено уровней"
            valueLabel={`${summary.completedLevels} из ${totalLevels}`}
          />
          <p className={styles.disclaimer}>
            Детский режим — тренажёр. Настоящие деньги, брокерские счета и вклады доступны только в аккаунте
            взрослого.
          </p>
        </CardBody>
      </Card>
    </div>
  );
}
