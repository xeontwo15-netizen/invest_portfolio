'use client';

import { useState } from 'react';

import { AssetChart } from '@/components/dashboard/AssetChart';
import { AssetRow, AssetRowHeader } from '@/components/dashboard/AssetRow';
import { CashflowList } from '@/components/dashboard/CashflowList';
import { PortfolioSummary } from '@/components/dashboard/PortfolioSummary';
import { BrokerCard } from '@/components/brokers/BrokerCard';
import { MascotGuide } from '@/components/child/MascotGuide';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Input } from '@/components/ui/Input';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Select, SelectList } from '@/components/ui/Select';
import { Sheet } from '@/components/ui/Sheet';
import { Skeleton } from '@/components/ui/Skeleton';
import { TabPanel, Tabs } from '@/components/ui/Tabs';
import { useToast } from '@/components/ui/Toast';
import { Tooltip } from '@/components/ui/Tooltip';

import styles from './gallery.module.css';

const POINTS = [
  { date: '04.01', value: 31800 },
  { date: '04.02', value: 33400 },
  { date: '04.03', value: 30200 },
  { date: '04.04', value: 32800 },
  { date: '04.05', value: 31500 },
  { date: '04.06', value: 34600 },
  { date: '04.07', value: 35200 },
  { date: '04.08', value: 34100 },
  { date: '04.09', value: 36400 },
  { date: '04.10', value: 37200 },
  { date: '04.11', value: 36800 },
  { date: '04.12', value: 37560 },
];

const FLOWS = [
  { id: '1', date: '01.12.2026', title: 'Сбербанк', type: 'dividend', amount: 3140, currency: '₽', status: 'received' as const },
  { id: '2', date: '12.07.2026', title: 'ОФЗ 26238', type: 'coupon', amount: 2340, currency: '₽', status: 'received' as const },
  { id: '3', date: '18.12.2026', title: 'ОФЗ 26238', type: 'coupon', amount: 1170, currency: '₽', status: 'planned' as const },
  { id: '4', date: '10.02.2027', title: 'Сбербанк', type: 'dividend', amount: 1860, currency: '₽', status: 'canceled' as const },
];

const BROKERS = [
  { broker: 'alor', label: 'ALOR (OpenAPI)', method: 'api' as const, status: 'connected' as const, connectedAt: '14.03.2026' },
  { broker: 'tinkoff', label: 'Т-Инвестиции', method: 'api' as const, status: 'token_expired' as const, note: 'Токен действует 3 месяца — обновите его в личном кабинете.' },
  { broker: 'sber', label: 'Сбербанк', method: 'parser' as const, status: 'not_connected' as const },
];

/** Одна композиция компонентов — используется в трёх тематических панелях. */
function ThemeSample() {
  return (
    <div className={styles.sample}>
      <PortfolioSummary
        total={417610}
        currency="₽"
        changeAbs={1260}
        changePct={0.3}
        incomeYear={38400}
        nextPayment={{ amount: 1170, title: 'ОФЗ 26238', date: '18.12.2026' }}
      />

      <div className={styles.row}>
        <Button variant="primary" size="sm">
          Добавить актив
        </Button>
        <Button variant="secondary" size="sm">
          Импортировать
        </Button>
        <Button variant="ghost" size="sm">
          Отмена
        </Button>
        <Button variant="danger" size="sm">
          Удалить
        </Button>
      </div>

      <div className={styles.row}>
        <Badge tone="success" dot>
          Получено
        </Badge>
        <Badge tone="warning" dot>
          План
        </Badge>
        <Badge tone="danger">Ошибка</Badge>
        <Badge tone="info">Инфо</Badge>
        <Badge tone="neutral">Нейтрально</Badge>
      </div>

      <AssetRowHeader />
      <AssetRow
        type="stock"
        name="Сбербанк"
        subtitle="оценка 04.12.2026"
        quantity={120}
        unit="шт."
        value={37560}
        currency="₽"
        yieldPct={18.4}
        changePct={0.8}
      />
      <AssetRow
        type="bond"
        name="ОФЗ 26238"
        subtitle="оценка 04.12.2026"
        quantity={40}
        unit="шт."
        value={35200}
        currency="₽"
        yieldPct={11.2}
        changePct={-0.4}
      />

      <ProgressBar value={48} label="Копилка" valueLabel="48 % от цели" tone="accent" />

      <div className={styles.inputs}>
        <Input label="Тикер" placeholder="SBER" hint="ISIN или тикер MOEX" iconLeft={<span aria-hidden>⌕</span>} />
        <Input label="Количество" placeholder="0" suffix="шт." error="Укажите количество больше нуля" defaultValue="-1" />
      </div>
    </div>
  );
}

export function UiKitGallery() {
  const { toast } = useToast();
  const [tab, setTab] = useState('main');
  const [dialogOpen, setDialogOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [portfolio, setPortfolio] = useState('main');
  const [loading, setLoading] = useState(false);

  return (
    <div className={styles.page}>
      <header className={styles.intro}>
        <p className={styles.eyebrow}>UI-кит</p>
        <h1 className={styles.h1}>Компоненты на токенах</h1>
        <p className={styles.lead}>
          Всё ниже работает в трёх темах. Переключатель тем — в шапке страницы; блок «Три темы рядом» показывает одну и ту же
          композицию одновременно.
        </p>
      </header>

      {/* ── кнопки ─────────────────────────────────────────────── */}
      <Section title="Button" note="primary / secondary / ghost / danger, три размера, loading и disabled">
        <div className={styles.row}>
          <Button variant="primary">Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger">Danger</Button>
          <Button variant="primary" loading>
            Сохраняем
          </Button>
          <Button variant="secondary" disabled>
            Disabled
          </Button>
        </div>
        <div className={styles.row}>
          <Button size="sm" variant="primary">
            sm
          </Button>
          <Button size="md" variant="primary">
            md
          </Button>
          <Button size="lg" variant="primary">
            lg
          </Button>
          <Button
            variant="primary"
            loading={loading}
            onClick={() => {
              setLoading(true);
              window.setTimeout(() => setLoading(false), 1600);
            }}
          >
            Проверить загрузку
          </Button>
        </div>
      </Section>

      {/* ── поля ───────────────────────────────────────────────── */}
      <Section title="Input и Select" note="лейбл, подсказка, ошибка, иконка, suffix; нативный select и кастомный список">
        <div className={styles.grid2}>
          <Input label="Тикер" placeholder="SBER" hint="Тикер или ISIN" iconLeft={<span aria-hidden>⌕</span>} />
          <Input label="Количество" placeholder="0" suffix="шт." defaultValue="120" />
          <Input label="Цена" placeholder="0" suffix="₽" error="Цена должна быть больше нуля" defaultValue="0" />
          <Input label="Комментарий" placeholder="Необязательно" disabled hint="Поле недоступно в тарифе Free" />
          <Select
            label="Тип актива"
            options={[
              { value: 'stock', label: 'Акция' },
              { value: 'bond', label: 'Облигация' },
              { value: 'deposit', label: 'Вклад' },
              { value: 'crypto', label: 'Криптовалюта', disabled: true },
            ]}
            defaultValue="stock"
            hint="Нативный список: на телефоне открывается системный пикер"
          />
          <div className={styles.inline}>
            <span className={styles.inlineLabel}>Портфель</span>
            <SelectList
              label="Портфель"
              value={portfolio}
              onChange={setPortfolio}
              options={[
                { value: 'main', label: 'Основной' },
                { value: 'child', label: 'Детский (демо)' },
                { value: 'pension', label: 'Пенсионный' },
              ]}
            />
          </div>
        </div>
      </Section>

      {/* ── табы ───────────────────────────────────────────────── */}
      <Section title="Tabs" note="roving tabindex, стрелки, Home/End; варианты underline и pills">
        <Tabs
          label="Портфели"
          value={tab}
          onChange={setTab}
          items={[
            { id: 'main', label: 'Основной', badge: 5 },
            { id: 'child', label: 'Детский', badge: 3 },
            { id: 'pension', label: 'Пенсионный', disabled: true },
          ]}
        />
        <TabPanel id={tab}>
          {tab === 'main' ? '5 активов · 417 610 ₽' : '3 демо-актива · 10 000 ₽'}
        </TabPanel>

        <div className={styles.spacer} />
        <Tabs
          label="Портфели (pills)"
          variant="pills"
          defaultValue="main"
          items={[
            { id: 'main', label: 'Основной' },
            { id: 'child', label: 'Детский' },
            { id: 'pension', label: 'Пенсионный' },
          ]}
        />
      </Section>

      {/* ── оверлеи ───────────────────────────────────────────── */}
      <Section title="Dialog, Sheet, Toast, Tooltip" note="нативный <dialog>: Esc и фокус-ловушка бесплатно; тосты с паузой на hover">
        <div className={styles.row}>
          <Button variant="primary" onClick={() => setDialogOpen(true)}>
            Открыть Dialog
          </Button>
          <Button variant="secondary" onClick={() => setSheetOpen(true)}>
            Открыть Sheet
          </Button>
          <Button
            variant="secondary"
            onClick={() => toast({ tone: 'success', title: 'Портфель сохранён', description: '5 активов, оценка от 04.12.2026' })}
          >
            Toast: success
          </Button>
          <Button variant="secondary" onClick={() => toast({ tone: 'error', title: 'Не удалось подключить брокера', description: 'Токен истёк — обновите его в личном кабинете.' })}>
            Toast: error
          </Button>
          <Button variant="ghost" onClick={() => toast({ tone: 'info', title: 'Данные на вчера', description: 'Брокер недоступен, показываем последнюю загрузку.' })}>
            Toast: info
          </Button>
          <Tooltip content="Стоимость считается по последней оценке, а не по цене покупки">
            <Button variant="ghost">Что это? ⓘ</Button>
          </Tooltip>
        </div>
      </Section>

      {/* ── состояния ─────────────────────────────────────────── */}
      <Section title="Skeleton, EmptyState, ErrorState, ProgressBar" note="четыре состояния одного экрана: загрузка, пусто, ошибка, прогресс">
        <div className={styles.grid2}>
          <Card padding="md">
            <Skeleton variant="title" />
            <div className={styles.spacer} />
            <Skeleton variant="rect" height={64} />
            <div className={styles.spacer} />
            <Skeleton variant="text" lines={3} />
          </Card>
          <EmptyState
            title="Пока нет активов"
            description="Добавьте первый актив или импортируйте отчёт брокера — данные появятся здесь."
            mascot="hello"
            action={<Button variant="primary">Добавить актив</Button>}
            secondaryAction={<Button variant="ghost">Импортировать отчёт</Button>}
          />
          <ErrorState
            title="Не удалось загрузить портфель"
            description="Брокер не ответил за 10 секунд. Показаны данные на вчера."
            code="broker_timeout"
            retry={
              <Button
                variant="primary"
                onClick={() => {
                  toast({ tone: 'info', title: 'Повторная загрузка', description: 'Запрос отправлен' });
                }}
              >
                Повторить
              </Button>
            }
          />
          <Card padding="md">
            <ProgressBar value={72} label="Цель: велосипед" valueLabel="10 800 / 15 000 ₽" />
            <div className={styles.spacer} />
            <ProgressBar value={100} label="Курс «Дивиденды»" valueLabel="Пройден" tone="success" />
            <div className={styles.spacer} />
            <ProgressBar indeterminate label="Синхронизация" />
          </Card>
        </div>
      </Section>

      {/* ── доменные ──────────────────────────────────────────── */}
      <Section title="AssetChart и CashflowList" note="график на SVG с токенными цветами; история выплат со статусами">
        <Card padding="md">
          <AssetChart points={POINTS} currency="₽" />
        </Card>
        <div className={styles.spacer} />
        <Card padding="md">
          <CashflowList items={FLOWS} />
        </Card>
      </Section>

      <Section title="BrokerCard" note="API-брокер с токеном и парсер отчёта — один компонент, разные действия">
        <div className={styles.grid3}>
          {BROKERS.map((broker) => (
            <BrokerCard
              key={broker.broker}
              broker={broker.broker}
              label={broker.label}
              method={broker.method}
              status={broker.status}
              note={'note' in broker ? broker.note : undefined}
              connectedAt={'connectedAt' in broker ? broker.connectedAt : undefined}
              onConnect={() => toast({ tone: 'info', title: 'Диалог подключения', description: broker.label })}
              onSync={() => toast({ tone: 'success', title: 'Синхронизация запущена', description: broker.label })}
            />
          ))}
        </div>
      </Section>

      <Section title="MascotGuide" note="реплика — текст интерфейса, картинка декоративна; три размера">
        <div className={styles.stack}>
          <MascotGuide message="Привет! Я Мия. Покажу, как растут акции — без реальных денег." pose="hello" size="md" />
          <MascotGuide
            message="Дивиденды — это часть прибыли, которой компания делится с акционерами."
            pose="explain"
            size="sm"
            layout="stacked"
          />
        </div>
      </Section>

      {/* ── три темы рядом ────────────────────────────────────── */}
      <Section title="Три темы рядом" note="одна и та же композиция в data-theme=dark / light / game">
        <div className={styles.themes}>
          {(['dark', 'light', 'game'] as const).map((theme) => (
            <div key={theme} className={styles.themePanel} data-theme={theme}>
              <p className={styles.themeLabel}>{theme}</p>
              <ThemeSample />
            </div>
          ))}
        </div>
      </Section>

      <Dialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        title="Добавить актив"
        description="Тип актива, тикер и количество. Оценка добавится после сохранения."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialogOpen(false)}>
              Отмена
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setDialogOpen(false);
                toast({ tone: 'success', title: 'Актив добавлен', description: 'SBER · 120 шт.' });
              }}
            >
              Сохранить
            </Button>
          </>
        }
      >
        <Input label="Тикер" placeholder="SBER" hint="Esc закрывает окно, фокус вернётся на кнопку" />
      </Dialog>

      <Sheet open={sheetOpen} onClose={() => setSheetOpen(false)} title="Меню" footer={<Button block onClick={() => setSheetOpen(false)}>Закрыть</Button>}>
        <ul className={styles.sheetList}>
          <li>Портфель</li>
          <li>Активы</li>
          <li>Календарь</li>
          <li>Импорт</li>
          <li>Брокеры</li>
          <li>Настройки</li>
        </ul>
      </Sheet>
    </div>
  );
}

function Section({ title, note, children }: { title: string; note: string; children: React.ReactNode }) {
  return (
    <section className={styles.section}>
      <div className={styles.sectionHead}>
        <h2 className={styles.h2}>{title}</h2>
        <p className={styles.note}>{note}</p>
      </div>
      {children}
    </section>
  );
}
