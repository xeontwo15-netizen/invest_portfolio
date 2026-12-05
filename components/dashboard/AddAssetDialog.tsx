'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { ASSET_TYPE_LABEL } from '@/lib/labels';

import styles from './AddAssetDialog.module.css';

const TYPE_OPTIONS = Object.entries(ASSET_TYPE_LABEL).map(([value, label]) => ({ value, label }));

const CURRENCY_OPTIONS = [
  { value: 'RUB', label: '₽ Рубль' },
  { value: 'USD', label: '$ Доллар' },
  { value: 'EUR', label: '€ Евро' },
  { value: 'CNY', label: '¥ Юань' },
];

const UNIT_OPTIONS = [
  { value: 'pcs', label: 'Штуки' },
  { value: 'g', label: 'Граммы' },
  { value: 'sqm', label: 'м²' },
  { value: 'contract', label: 'Договоры' },
];

type FieldErrors = Record<string, string[] | undefined>;

const today = () => new Date().toISOString().slice(0, 10);

/**
 * «Добавить актив» — единственный путь ручного ввода.
 *
 * Решения, которые важны для данных:
 *   - цена необязательна, но если указана — сразу пишется первой Valuation
 *     (`source: 'manual'`): без неё актив попадёт в портфель с пустой стоимостью,
 *     и человек решит, что трекер «не считает»;
 *   - `openedAt` по умолчанию сегодня: дата покупки обычно свежая, а пустое поле
 *     в БД сломало бы расчёт срока владения;
 *   - валюта и единица — списками, а не текстом: опечатка «руб» вместо «RUB»
 *     ломала бы конвертацию во всех отчётах;
 *   - после успеха `router.refresh()` — серверный компонент перезапросит
 *     агрегаты, клиентские данные не дублируем.
 */
export function AddAssetDialog({ portfolioId, label = 'Добавить актив' }: { portfolioId: string; label?: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const [name, setName] = useState('');
  const [type, setType] = useState('stock');
  const [currency, setCurrency] = useState('RUB');
  const [quantity, setQuantity] = useState('1');
  const [unit, setUnit] = useState('pcs');
  const [openedAt, setOpenedAt] = useState(today);
  const [price, setPrice] = useState('');

  function reset() {
    setName('');
    setType('stock');
    setCurrency('RUB');
    setQuantity('1');
    setUnit('pcs');
    setOpenedAt(today());
    setPrice('');
    setFormError(null);
    setFieldErrors({});
  }

  function close() {
    if (pending) return;
    setOpen(false);
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});
    setPending(true);

    try {
      const created = await fetch('/api/assets', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          portfolioId,
          type,
          name: name.trim(),
          currency,
          quantity,
          unit,
          openedAt,
        }),
      });

      const createdPayload: unknown = await created.json().catch(() => null);

      if (!created.ok) {
        const error = (createdPayload as { error?: { message?: string; details?: { fields?: FieldErrors } } } | null)
          ?.error;
        setFieldErrors(error?.details?.fields ?? {});
        setFormError(error?.message ?? 'Не удалось добавить актив.');
        return;
      }

      const assetId = (createdPayload as { data?: { id?: string } } | null)?.data?.id;

      // Оценка — отдельным запросом: цена могла быть не указана.
      if (assetId && price.trim() !== '' && Number(price) > 0) {
        await fetch(`/api/assets/${assetId}/valuations`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ date: openedAt, price, value: String(Number(price) * Number(quantity)) }),
        });
      }

      reset();
      setOpen(false);
      router.refresh();
    } catch {
      setFormError('Сервер не отвечает. Проверьте соединение.');
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button variant="primary" size="sm" onClick={() => setOpen(true)}>
        {label}
      </Button>

      <Dialog
        open={open}
        onClose={close}
        title="Новый актив"
        description="Тип и валюту можно изменить позже. Цена — по желанию: без неё актив будет виден, но не попадёт в стоимость портфеля."
        footer={
          <>
            <Button variant="ghost" onClick={close} disabled={pending}>
              Отмена
            </Button>
            <Button type="submit" form="add-asset-form" variant="primary" loading={pending} loadingText="Добавляем…">
              Добавить
            </Button>
          </>
        }
      >
        <form id="add-asset-form" className={styles.form} onSubmit={onSubmit} noValidate>
          {formError ? (
            <p className={styles.alert} role="alert">
              {formError}
            </p>
          ) : null}

          <Input
            label="Название"
            name="name"
            placeholder="Сбербанк, ОФЗ 26238, вклад «Копилка»"
            value={name}
            error={fieldErrors.name?.[0]}
            disabled={pending}
            onChange={(event) => setName(event.target.value)}
          />

          <div className={styles.row}>
            <Select
              label="Тип"
              name="type"
              options={TYPE_OPTIONS}
              value={type}
              disabled={pending}
              onChange={(event) => setType(event.target.value)}
            />
            <Select
              label="Валюта"
              name="currency"
              options={CURRENCY_OPTIONS}
              value={currency}
              disabled={pending}
              onChange={(event) => setCurrency(event.target.value)}
            />
          </div>

          <div className={styles.row}>
            <Input
              label="Количество"
              name="quantity"
              inputMode="decimal"
              value={quantity}
              error={fieldErrors.quantity?.[0]}
              disabled={pending}
              onChange={(event) => setQuantity(event.target.value)}
            />
            <Select
              label="Единица"
              name="unit"
              options={UNIT_OPTIONS}
              value={unit}
              disabled={pending}
              onChange={(event) => setUnit(event.target.value)}
            />
          </div>

          <div className={styles.row}>
            <Input
              label="Дата открытия"
              name="openedAt"
              type="date"
              value={openedAt}
              error={fieldErrors.openedAt?.[0]}
              disabled={pending}
              onChange={(event) => setOpenedAt(event.target.value)}
            />
            <Input
              label="Цена за единицу"
              name="price"
              inputMode="decimal"
              placeholder="необязательно"
              suffix={currency === 'RUB' ? '₽' : currency}
              value={price}
              disabled={pending}
              onChange={(event) => setPrice(event.target.value)}
            />
          </div>
        </form>
      </Dialog>
    </>
  );
}
