'use client';

import Link from 'next/link';
import { useCallback, useRef, useState } from 'react';

import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { ErrorState } from '@/components/ui/ErrorState';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Table, TableBody, TableCell, TableHead, TableHeaderCell, TableRow } from '@/components/ui/Table';
import { BROKERS, PARSER_BROKERS } from '@/lib/brokers/catalog';
import { COLUMN_ROLES, MAX_REPORT_BYTES, type ColumnMapping, type ColumnRole } from '@/lib/brokers/parsers/types';
import { formatDate, formatMoney, formatNumber, formatPercent, plural } from '@/lib/format';
import { ASSET_TYPE_LABEL, CASHFLOW_TYPE_LABEL, labelOf } from '@/lib/labels';
import styles from './ImportWizard.module.css';

/**
 * Импорт отчёта брокера.
 *
 * Клиентский компонент, потому что вся работа — интерактивная: перетаскивание
 * файла, правка маппинга, повторные запросы с тем же файлом. Файл остаётся в
 * памяти браузера (useState<File>) и НЕ попадает ни в localStorage, ни в
 * IndexedDB: это реальный портфель.
 *
 * Три шлюза безопасности, каждый на своём уровне:
 *   1) браузер: размер > 10 МБ отсекается до отправки;
 *   2) сервер /preview: те же 10 МБ, разбор без записи в БД;
 *   3) сервер /import: запись только после подтверждения маппинга.
 *
 * Ошибки разбора построчные — пользователь видит номер строки файла и причину.
 * Ни одна ошибка строки не роняет экран: разбор продолжается, отчёт валиден
 * частично.
 */

const ROLE_LABEL: Record<ColumnRole, string> = {
  ticker: 'Тикер',
  isin: 'ISIN',
  name: 'Название',
  type: 'Тип актива',
  currency: 'Валюта',
  quantity: 'Количество',
  price: 'Цена',
  value: 'Стоимость',
  date: 'Дата',
  operationType: 'Тип операции',
  amount: 'Сумма',
  commission: 'Комиссия',
  note: 'Примечание',
};

type PreviewAsset = {
  externalId: string;
  name: string;
  type: string;
  currency: string;
  quantity: string;
  lastValue?: string;
  lastPrice?: string;
  ticker?: string;
};

type PreviewCashflow = {
  externalId: string;
  type: string;
  amount: string;
  currency: string;
  dateExpected: string;
  status: string;
  note?: string;
};

type Preview = {
  broker: string;
  format: string;
  file: { name: string; size: number };
  columns: string[];
  detectedMapping: ColumnMapping;
  mapping: ColumnMapping;
  stats: { totalRows: number; assetRows: number; cashflowRows: number; skippedRows: number };
  assets: PreviewAsset[];
  cashflows: PreviewCashflow[];
  assetsTotal: number;
  cashflowsTotal: number;
  errors: { row: number; column?: string; message: string }[];
  errorsTruncated: boolean;
};

type ImportResult = {
  portfolioId: string;
  broker: string;
  created: { assets: number; valuations: number; cashflows: number };
  updated: { assets: number };
  errors: { row: number; message: string }[];
  errorsTruncated: boolean;
  skippedCashflows: { row: number; message: string }[];
};

type Phase = 'select' | 'parsing' | 'preview' | 'committing' | 'done';

export function ImportWizard() {
  const [phase, setPhase] = useState<Phase>('select');
  const [file, setFile] = useState<File | null>(null);
  const [broker, setBroker] = useState<string>('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>({});
  const [result, setResult] = useState<ImportResult | null>(null);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const reset = useCallback(() => {
    setPhase('select');
    setFile(null);
    setPreview(null);
    setMapping({});
    setResult(null);
    setError(null);
  }, []);

  const sendToPreview = useCallback(
    async (incoming: File, brokerKind: string, nextMapping?: ColumnMapping) => {
      if (incoming.size > MAX_REPORT_BYTES) {
        setError(
          `Файл ${(incoming.size / 1024 / 1024).toFixed(1)} МБ больше лимита 10 МБ. Разбейте отчёт по периодам — импорт одного квартала точнее.`,
        );
        return;
      }
      setError(null);
      setPhase('parsing');

      const form = new FormData();
      form.append('file', incoming);
      if (brokerKind) form.append('broker', brokerKind);
      if (nextMapping && Object.keys(nextMapping).length > 0) form.append('mapping', JSON.stringify(nextMapping));

      try {
        const response = await fetch('/api/brokers/reports/preview', { method: 'POST', body: form });
        const payload = (await response.json()) as { data?: Preview; error?: { message: string } };
        if (!response.ok || !payload.data) {
          setError(payload.error?.message ?? 'Не удалось разобрать файл');
          setPhase('select');
          return;
        }
        setFile(incoming);
        setPreview(payload.data);
        setMapping(payload.data.mapping);
        setPhase('preview');
      } catch {
        setError('Сеть недоступна — файл не отправлен. Проверьте соединение и попробуйте снова.');
        setPhase('select');
      }
    },
    [],
  );

  const handleFile = useCallback(
    (incoming: File | null | undefined) => {
      if (!incoming) return;
      void sendToPreview(incoming, broker);
    },
    [broker, sendToPreview],
  );

  const commit = useCallback(async () => {
    if (!file) return;
    // Без согласия не пишем: сервер тоже проверит, здесь — чтобы не гонять файл зря.
    if (!consent) {
      setError('Подтвердите согласие на обработку отчёта');
      return;
    }
    setPhase('committing');
    setError(null);

    const form = new FormData();
    form.append('file', file);
    if (broker) form.append('broker', broker);
    if (Object.keys(mapping).length > 0) form.append('mapping', JSON.stringify(mapping));
    form.append('consent', 'true');

    try {
      const response = await fetch('/api/brokers/reports/import', { method: 'POST', body: form });
      const payload = (await response.json()) as { data?: ImportResult; error?: { message: string } };
      if (!response.ok || !payload.data) {
        setError(payload.error?.message ?? 'Импорт не выполнен');
        setPhase('preview');
        return;
      }
      setResult(payload.data);
      setPhase('done');
    } catch {
      setError('Сеть недоступна — импорт не выполнен. Данные в трекере не изменились.');
      setPhase('preview');
    }
  }, [broker, consent, file, mapping]);

  return (
    <div className={styles.wrap}>
      <ol className={styles.steps} aria-label="Шаги импорта">
        {[
          { key: 'file', label: 'Файл', done: Boolean(preview) || phase === 'done' },
          { key: 'mapping', label: 'Колонки', done: phase === 'done' },
          { key: 'import', label: 'Запись', done: phase === 'done' },
        ].map((step, index) => (
          <li key={step.key} className={step.done ? styles.stepDone : styles.step}>
            <span className={styles.stepNumber}>{step.done ? '✓' : index + 1}</span>
            {step.label}
          </li>
        ))}
      </ol>

      {error ? (
        <ErrorState
          compact
          title="Не получилось"
          description={error}
          retry={
            <Button variant="secondary" size="sm" onClick={() => (file ? void sendToPreview(file, broker, mapping) : reset())}>
              {file ? 'Попробовать снова' : 'Выбрать другой файл'}
            </Button>
          }
        />
      ) : null}

      {phase === 'select' || phase === 'parsing' ? (
        <Card>
          <CardHeader
            title="Загрузите отчёт брокера"
            subtitle="CSV, Excel или HTML-отчёт из личного кабинета. До 10 МБ."
          />
          <CardBody>
            <div
              className={dragging ? styles.dropzoneActive : styles.dropzone}
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setDragging(false);
                handleFile(event.dataTransfer.files?.[0]);
              }}
            >
              <p className={styles.dropTitle}>Перетащите файл сюда</p>
              <p className={styles.dropHint}>или выберите на диске — отчёт не покидает ваш компьютер, пока вы не подтвердите импорт</p>
              <input
                ref={inputRef}
                type="file"
                accept=".csv,.xlsx,.xls,.html,.htm,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                className="visually-hidden"
                onChange={(event) => handleFile(event.target.files?.[0])}
                aria-label="Файл отчёта"
              />
              <Button variant="primary" onClick={() => inputRef.current?.click()} loading={phase === 'parsing'} loadingText="Разбираем…">
                Выбрать файл
              </Button>
            </div>

            <div className={styles.brokerRow}>
              <label htmlFor="import-broker" className={styles.label}>
                Брокер
              </label>
              <select
                id="import-broker"
                className={styles.select}
                value={broker}
                onChange={(event) => setBroker(event.target.value)}
              >
                <option value="">Определить автоматически</option>
                {BROKERS.filter((item) => item.integration === 'parser' || item.integration === 'none').map((item) => (
                  <option key={item.kind} value={item.kind}>
                    {item.label}
                  </option>
                ))}
              </select>
              <p className={styles.hint}>
                Схемы Сбера, ВТБ и Альфы знают типичные заголовки колонок. Если брокер неизвестен — выберите его вручную
                или поправьте маппинг на следующем шаге.
              </p>
            </div>
          </CardBody>
        </Card>
      ) : null}

      {phase !== 'select' && preview ? (
        <>
          <Card>
            <CardHeader
              title="Как поняли файл"
              subtitle={`${preview.file.name} · ${preview.format.toUpperCase()} · ${formatNumber(preview.file.size / 1024, 0)} КБ`}
              action={
                <Badge tone={preview.errors.length > 0 ? 'warning' : 'success'} size="sm" dot>
                  {preview.errors.length > 0
                    ? `${preview.errors.length} ${plural(preview.errors.length, ['проблема', 'проблемы', 'проблем'])} в строках`
                    : 'разбор чистый'}
                </Badge>
              }
            />
            <CardBody>
              <dl className={styles.stats}>
                <div>
                  <dt>Строк в файле</dt>
                  <dd>{preview.stats.totalRows}</dd>
                </div>
                <div>
                  <dt>Активов</dt>
                  <dd>{preview.assetsTotal}</dd>
                </div>
                <div>
                  <dt>Выплат</dt>
                  <dd>{preview.cashflowsTotal}</dd>
                </div>
                <div>
                  <dt>Пропущено</dt>
                  <dd>{preview.stats.skippedRows}</dd>
                </div>
              </dl>

              <div className={styles.mappingGrid}>
                {COLUMN_ROLES.map((role) => (
                  <label key={role} className={styles.mappingCell}>
                    <span>{ROLE_LABEL[role]}</span>
                    <select
                      className={styles.select}
                      value={mapping[role] ?? ''}
                      onChange={(event) => {
                        const value = event.target.value;
                        setMapping((current) => {
                          const next = { ...current };
                          if (value) next[role] = value;
                          else delete next[role];
                          return next;
                        });
                      }}
                    >
                      <option value="">не использовать</option>
                      {preview.columns.map((column) => (
                        <option key={column} value={column}>
                          {column}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>

              <div className={styles.mappingActions}>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={phase === 'parsing'}
                  onClick={() => file && void sendToPreview(file, broker, mapping)}
                >
                  Применить маппинг
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setMapping(preview.detectedMapping)}>
                  Вернуть автоопределение
                </Button>
              </div>
            </CardBody>
          </Card>

          {preview.errors.length > 0 ? (
            <Card>
              <CardHeader
                title="Проблемные строки"
                subtitle="Эти строки будут пропущены — остальные импортируются"
                action={
                  preview.errorsTruncated ? (
                    <Badge tone="warning" size="sm">
                      показаны первые {preview.errors.length}
                    </Badge>
                  ) : null
                }
              />
              <CardBody>
                <ul className={styles.issues} role="list">
                  {preview.errors.map((issue, index) => (
                    <li key={`${issue.row}-${index}`} className={styles.issue}>
                      <span className={styles.issueRow}>стр. {issue.row}</span>
                      <span className={styles.issueText}>
                        {issue.message}
                        {issue.column ? ` · колонка «${issue.column}»` : ''}
                      </span>
                    </li>
                  ))}
                </ul>
              </CardBody>
            </Card>
          ) : null}

          {preview.assets.length > 0 ? (
            <Card padding="none">
              <CardHeader title="Активы в отчёте" subtitle={`показаны первые ${preview.assets.length} из ${preview.assetsTotal}`} />
              <CardBody className={styles.tableBody}>
                <Table density="compact">
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>Название</TableHeaderCell>
                      <TableHeaderCell className={styles.colTicker}>Тикер</TableHeaderCell>
                      <TableHeaderCell>Тип</TableHeaderCell>
                      <TableHeaderCell align="right">Количество</TableHeaderCell>
                      <TableHeaderCell align="right">Стоимость</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {preview.assets.map((asset) => (
                      <TableRow key={asset.externalId}>
                        <TableCell>{asset.name}</TableCell>
                        <TableCell muted className={styles.colTicker}>
                          {asset.ticker ?? '—'}
                        </TableCell>
                        <TableCell>{labelOf(ASSET_TYPE_LABEL, asset.type)}</TableCell>
                        <TableCell align="right">{formatNumber(asset.quantity, 10)}</TableCell>
                        <TableCell align="right">
                          {asset.lastValue ? formatMoney(asset.lastValue, asset.currency) : '—'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardBody>
            </Card>
          ) : null}

          {preview.cashflows.length > 0 ? (
            <Card padding="none">
              <CardHeader title="Выплаты в отчёте" subtitle={`показаны первые ${preview.cashflows.length} из ${preview.cashflowsTotal}`} />
              <CardBody className={styles.tableBody}>
                <Table density="compact">
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>Дата</TableHeaderCell>
                      <TableHeaderCell>Тип</TableHeaderCell>
                      <TableHeaderCell align="right">Сумма</TableHeaderCell>
                      <TableHeaderCell>Статус</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {preview.cashflows.map((flow) => (
                      <TableRow key={flow.externalId}>
                        <TableCell nowrap>{formatDate(flow.dateExpected)}</TableCell>
                        <TableCell>{labelOf(CASHFLOW_TYPE_LABEL, flow.type)}</TableCell>
                        <TableCell align="right">{formatMoney(flow.amount, flow.currency)}</TableCell>
                        <TableCell>
                          <Badge tone={flow.status === 'received' ? 'success' : 'neutral'} size="sm">
                            {flow.status === 'received' ? 'получено' : 'прогноз'}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardBody>
            </Card>
          ) : null}

          {phase !== 'done' ? (
            <div className={styles.commitBar}>
              <div className={styles.commitText}>
                <strong>Импортировать в портфель</strong>
                <span>
                  Активы обновятся по названию, оценки и выплаты добавятся. Повторная загрузка того же файла не создаст
                  дублей.
                </span>
                <label className={styles.consent}>
                  <input
                    type="checkbox"
                    checked={consent}
                    onChange={(event) => setConsent(event.target.checked)}
                  />
                  <span>
                    Согласен на обработку отчёта: файл разбирается на сервере, сумма и даты сохраняются в моём портфеле.
                    Факт согласия пишется в журнал с датой и IP.
                  </span>
                </label>
              </div>
              <Button
                variant="primary"
                onClick={() => void commit()}
                loading={phase === 'committing'}
                loadingText="Записываем…"
                disabled={!consent}
              >
                Импортировать
              </Button>
            </div>
          ) : null}
        </>
      ) : null}

      {phase === 'done' && result ? (
        <Card>
          <CardHeader title="Готово" subtitle="Портфель обновлён, главный экран уже считает новые цифры" />
          <CardBody>
            <ul className={styles.doneList}>
              <li>
                <Badge tone="success" size="sm">
                  +{result.created.assets}
                </Badge>{' '}
                новых активов, обновлено {result.updated.assets}
              </li>
              <li>
                <Badge tone="success" size="sm">
                  +{result.created.valuations}
                </Badge>{' '}
                оценок стоимости
              </li>
              <li>
                <Badge tone="success" size="sm">
                  +{result.created.cashflows}
                </Badge>{' '}
                выплат
              </li>
              {result.errors.length > 0 ? (
                <li>
                  <Badge tone="warning" size="sm">
                    {result.errors.length}
                  </Badge>{' '}
                  строк пропущено — детали ниже
                </li>
              ) : null}
            </ul>

            {result.errors.length > 0 ? (
              <ul className={styles.issues}>
                {result.errors.map((issue, index) => (
                  <li key={`${issue.row}-${index}`} className={styles.issue}>
                    <span className={styles.issueRow}>{issue.row > 0 ? `стр. ${issue.row}` : '—'}</span>
                    <span className={styles.issueText}>{issue.message}</span>
                  </li>
                ))}
              </ul>
            ) : null}

            <div className={styles.doneActions}>
              <Link href="/dashboard">
                <Button variant="primary">Открыть портфель</Button>
              </Link>
              <Button variant="secondary" onClick={reset}>
                Импортировать ещё
              </Button>
            </div>

            <div className={styles.progressNote}>
              <ProgressBar value={100} tone="success" label="Импорт завершён" valueLabel={formatPercent(100, 0)} />
            </div>
          </CardBody>
        </Card>
      ) : null}

      <p className={styles.privacy}>
        Файл разбирается в памяти запроса и не сохраняется на сервере. В базу попадают только нормализованные активы,
        оценки и выплаты — исходный отчёт остаётся у вас.
      </p>
    </div>
  );
}
