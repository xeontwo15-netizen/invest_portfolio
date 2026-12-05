# Дизайн-система

Документ описывает визуальный слой: токены, три темы, компоненты и правила,
которым подчиняется любой новый экран. Живая витрина — страница
`/dashboard/design` (закрыта авторизацией): там все компоненты и все три темы
видны рядом, поэтому расхождение кода и документации заметно сразу.

Основа: **Snowball** (воздух, карточки, спокойные акценты) + **Apple HIG**
(типографика, ритм отступов, скругления) + **CSFOLDER** (плотность таблиц,
табличные числа). Для детского контура — отдельная тема `game`.

## 1. Токены

Единственный источник значений — `components/themes/tokens.css`. Он подключается
в `app/layout.tsx` и разбит на две части:

1. **Примитивы** на `:root` — палитра, шкалы отступов, радиусов, типографики,
   теней, z-index. Не зависят от темы.
2. **Семантика** на `[data-theme='dark'|'light'|'game']` — что означает цвет в
   конкретной теме (`--bg-surface`, `--text-muted`, `--accent`).

Правило: компонент обращается только к семантике. Если в `*.module.css`
появляется `#0F1115` или `rgba(61,220,151,…)` — это ошибка: значение
принадлежит теме, а не компоненту.

| Группа | Примеры | Шаг / смысл |
| --- | --- | --- |
| Цвет | `--accent`, `--success`, `--danger`, `--bg-surface`, `--border` | палитра green/red/amber/blue/violet/neutral |
| Отступы | `--space-1` … `--space-13` | 2 → 80 px, шаг 4 px |
| Радиусы | `--radius-xs` 4, `sm` 6, `md` 10, `lg` 14, `xl` 20, `pill` 999 | в `game` крупнее |
| Типографика | `--font-sans`, `--font-numeric`, `--fs-2xs` … `--fs-5xl`, `--lh-*`, `--fw-*`, `--tracking-*` | Inter → SF Pro → Segoe UI; game → Nunito/ui-rounded |
| Тени | `--shadow-sm/md/lg/card` | в `light` — основной способ отделить карточку, в `dark` — почти не используются |
| Движение | `--duration-fast` 120 ms, `--base` 180, `--slow` 280; `--ease-standard`, `--ease-out` | при `prefers-reduced-motion` длительности обнуляются |
| Раскладка | `--layout-max` 1200, `--layout-narrow` 760, `--header-height` 64 | контейнер страницы, колонка формы, шапка |

Шрифты подключаются системным стеком, а не через `next/font`: сборка не должна
ходить в сеть (сборка в CI/Docker без внешних доменов). Если понадобится
самохостинг Inter — добавлять файлы в `public/fonts/` и `@font-face` в токены.

## 2. Темы

| | dark (по умолчанию) | light | game |
| --- | --- | --- | --- |
| Фон | `#0F1115` + радиальный зелёный glow | `#F7F8FA` / белый | пастельный градиент |
| Акцент | `#3DDC97` | `#22A06B` (тот же зелёный, темнее для контраста) | `#3DDC97` + violet `#B39DFF` |
| Карточки | поверхность светлее фона + бордер 1 px | белая + `--shadow-card`, бордеров нет | белая, крупный радиус, «толстая» тень |
| Радиусы | 14 px | 14 px | 20–28 px |
| Для кого | взрослый контур, вечер/тёмный UI | взрослый контур, документы, печать | детский режим (`/child`) |

Переключение — `next-themes`: атрибут `data-theme` на `<html>`, без перезагрузки
и без мигания (скрипт темы выполняется до первой отрисовки). Хранится в
`localStorage` под ключом `invest-tracker-theme`. `enableSystem={false}`:
у трекера три явные темы, «системная» размывала бы выбор ребёнка и взрослого.

`dark` продублирован на `:root` — до гидратации `data-theme` ещё нет, а
семантические переменные обязаны существовать, иначе первый кадр пустой.

Детский контур запирает тему на поддереве:

```tsx
<div data-theme="game">{/* CSS-переменные каскадом перекрывают выбор next-themes */}</div>
```

## 3. Компоненты

Все компоненты — серверные по умолчанию (без `'use client'`), стили — в
`*.module.css` рядом. Интерактив появляется только там, где он нужен
(`ThemeSwitcher`).

### Card — `components/ui/Card.tsx`

Карточка-контейнер: заголовок, тело, футер.

| Prop | Тип | По умолчанию | Смысл |
| --- | --- | --- | --- |
| `variant` | `'surface' \| 'elevated' \| 'flat'` | `surface` | elevated — тень и «приподнятость», flat — без фона |
| `padding` | `'none' \| 'sm' \| 'md' \| 'lg'` | `md` | `none` — когда внутри таблица на всю ширину |
| `interactive` | `boolean` | `false` | hover-подсветка кликабельной карточки |
| `as` | `'div' \| 'article' \| 'section' \| 'li'` | `div` | семантика |
| `className` | `string` | — | хвост для сетки |

`CardHeader`: `title`, `subtitle`, `action` (кнопка/бейдж справа), `as`
(`div|h2|h3` — заголовок документа или подпись блока). `CardBody`,
`CardFooter` — без пропсов, кроме `className`.

### Button — `components/ui/Button.tsx`

| Prop | Тип | По умолчанию |
| --- | --- | --- |
| `variant` | `'primary' \| 'secondary' \| 'ghost' \| 'danger'` | `primary` |
| `size` | `'sm' \| 'md' \| 'lg'` | `md` |
| `loading` | `boolean` | `false` |
| `loadingText` | `string` | — |
| `iconLeft` / `iconRight` | `ReactNode` (16×16) | — |
| `block` | `boolean` | `false` |

Наследует все атрибуты `<button>`, включая `type`, `disabled`, `onClick`;
`ref` пробрасывается. В `loading` кнопка блокируется и ставит `aria-busy`.
В `game` высота 48 px и «толстая» нижняя тень — нажатие физически проседает.

### Badge — `components/ui/Badge.tsx`

`tone`: `neutral | accent | success | warning | danger | info` (`neutral`),
`variant`: `soft | solid` (`soft`), `size`: `sm | md | lg` (`md`),
`dot` (точка статуса), `icon`. Используется для статусов выплат и типов активов;
текст — всегда короткий, без предложений.

### ProgressBar — `components/ui/ProgressBar.tsx`

| Prop | Тип | По умолчанию |
| --- | --- | --- |
| `value` | `number` (0…max) | обязателен, кроме `indeterminate` |
| `max` | `number` | `100` |
| `tone` | `accent \| success \| warning \| danger \| info \| violet` | `accent` |
| `size` | `sm \| md \| lg` | `md` |
| `label` / `valueLabel` | `ReactNode` | — |
| `indeterminate` | `boolean` | `false` |
| `striped` | `boolean` | `false` |
| `hideTrack` | `boolean` | `false` |

Значение ограничивается, процент округляется вниз (99.8 % не выглядит как 100 %).
`role="progressbar"` + `aria-valuenow/min/max`; при `indeterminate` значение не
выставляется вовсе.

### Table — `components/ui/Table.tsx`

Набор из нескольких компонентов, а не `<Table columns rows>`: строки в трекере
разной природы, конфигурация «колонки-массивом» быстро превращается в DSL.

`Table`: `density` (`comfortable | compact`), `className`.
`TableRow`: `selected`, `onRowClick` (фокус с клавиатуры, Enter/Space).
`TableHeaderCell`: `align`, `sortable`, `sorted` (`asc | desc | false`), `onSort`,
`width`, `colSpan` — сортировка реализуется кнопкой внутри `<th aria-sort>`.
`TableCell`: `align`, `muted`, `nowrap`, `colSpan`, `rowSpan`, `title`.
`TableFoot` / `TableFootCell` — итоги, прижаты к низу.
`TableEmpty` (`colSpan`) — сообщение внутри сетки вместо пустоты под шапкой.
`TableLoadingRows` (`rows`, `columns`) — скелет той же высоты, что данные.

Числовые колонки: `align="right"` + `data-numeric` (tabular-nums). Шапка липкая,
при `compact` строка 34 px, в `game` — 48 px.

### Skeleton — `components/ui/Skeleton.tsx`

`variant` (`rect | text | title | circle`), `width`, `height`, `radius`,
`lines` (для `text`, последняя строка 60 %). Shimmer отключается при
`prefers-reduced-motion`. Скелетон повторяет геометрию реального блока — иначе
загрузка «дёргает» макет.

### EmptyState — `components/ui/EmptyState.tsx`

| Prop | Тип | По умолчанию |
| --- | --- | --- |
| `title` | `ReactNode` | — |
| `description` | `ReactNode` | — |
| `mascot` | `MascotPose \| 'none'` | `hello` |
| `action` / `secondaryAction` | `ReactNode` | — |
| `compact` | `boolean` | `false` |

### ErrorState — `components/ui/ErrorState.tsx`

`title` (по умолчанию «Что-то пошло не так»), `description`, `code`
(машинный код — `upstream 502 · alor`), `details` (технический текст в
`<details>`), `retry` (кнопка повтора), `compact`. `role="alert"`, поза
маскота `error`. Правило: описание говорит, что делать человеку, `details` —
что случилось технически.

### ThemeSwitcher — `components/themes/ThemeSwitcher.tsx`

`className`, `showLabels`, `size` (`sm | md`). Сегментированный радиогрупп
(`role="radiogroup"`, стрелки ←/→), рендерит выбор только после монтирования —
до гидратации тема неизвестна, и любая подсветка была бы ложной.

## 4. Токены движения и доступность

- Фокус: `:focus-visible` → `--focus-ring`, отступ 2 px. Мышиный клик фокус не
  рисует, клавиатурный — всегда.
- Контраст: текст на поверхности ≥ 4.5:1, крупный (≥ 20 px/600) ≥ 3:1.
  `light` использует `#22A06B` вместо `#3DDC97`: на белом мягкий зелёный даёт
  ~1.9:1 и не проходит по контрасту для текста/иконок.
- Статус никогда не передаётся только цветом: `Badge` с `dot` + текст, у
  `ProgressBar` есть `label`.
- `prefers-reduced-motion` обнуляет анимации (shimmer, spinners остаются, но
  без движения).
- Минимальная площадь нажатия — 40×40 px (в `game` — 48×48): детские пальцы.

## 5. Что где лежит

```
components/themes/tokens.css        токены и три темы
components/themes/ThemeProvider.tsx next-themes: data-theme, без мигания
components/themes/ThemeSwitcher.tsx переключатель (взрослый контур)
components/ui/*.tsx                 Card, Button, Badge, ProgressBar, Table,
                                    Skeleton, EmptyState, ErrorState, Mascot
app/(dashboard)/dashboard/design/   живая витрина (/dashboard/design)
public/mascot/                      5 поз Мии (docs/mascot.md)
```

## 6. Чеклист нового экрана

1. Максимальная ширина и вертикальный ритм — из `main`/`--layout-max`, не свои.
2. Сетка: `display: grid; gap: var(--space-*)`, без «магических» пикселей.
3. Числа — `--font-numeric` + `tabular-nums`, валюта — через общий форматтер.
4. Состояния: загрузка (`Skeleton`/`TableLoadingRows`), пусто (`EmptyState`),
   ошибка (`ErrorState` с `retry`), частичный кеш — бейдж «данные на вчера».
5. Проверка в трёх темах: `/dashboard/design` и ручное переключение.
6. Клавиатура: Tab по всем действиям, видимый фокус, `Esc` закрывает модалки.

## 7. Компоненты уровня приложения (второй этап)

Фундамент (`components/ui/`) и доменный слой (`components/dashboard|brokers|child/`).
Все — на токенах, без хардкода цветов; формы — `forwardRef`; оверлеи — нативный
`<dialog>`, поэтому фокус-ловушка, `Esc` и возврат фокуса работают без библиотек.

| Компонент | Ключевые пропсы | A11y / поведение |
|---|---|---|
| `Input` | `label`, `error`, `hint`, `iconLeft`, `suffix`, `inputSize`, `hideLabel` | `aria-invalid`, `aria-describedby` на ошибку и подсказку, ошибка с `role="alert"` |
| `Select` | `label`, `options`, `error`, `hint`, `selectSize` | нативный `<select>` + `forwardRef`: на мобильном системный пикер |
| `SelectList` | `value`, `onChange`, `options`, `label` | `role="listbox"/"option"`, `aria-activedescendant`, ↑↓ Home End Enter Esc |
| `Tabs` / `TabPanel` | `items`, `value`/`defaultValue`, `onChange`, `variant` | roving tabindex, ←→ Home End, `aria-selected`, `aria-controls` |
| `Dialog` | `open`, `onClose`, `title`, `description`, `footer`, `size` | `showModal()`, `onCancel` на Esc, клик по фону, возврат фокуса |
| `Sheet` | `open`, `onClose`, `title`, `side`, `size`, `footer` | тот же нативный `<dialog>`; закрытая панель скрыта через `[open]` |
| `Toast` / `useToast` | `toast({tone,title,description,duration})`, `dismiss` | `aria-live="polite"`, ошибки `role="alert"`, пауза на hover/focus, максимум 4 |
| `Tooltip` | `content`, `side`, `disabled` | показ на hover и focus, `aria-describedby`, `role="tooltip"`, Esc |
| `PortfolioSummary` | `total`, `changeAbs/Pct`, `incomeYear`, `nextPayment` | числа `tabular-nums`, знак — часть значения, «за день» для скринридера |
| `AssetRow` / `AssetRowHeader` | `type`, `name`, `quantity`, `value`, `yieldPct`, `changePct`, `stale` | кликабельная строка — `<button>`; колонки скрываются по **контейнеру** |
| `AssetChart` | `points`, `currency`, `height`, `interactive` | SVG без библиотек, `role="img"`, точки фокусируемы с `aria-label` |
| `CashflowList` | `items[{date,title,type,amount,status}]`, `emptyText` | статус — текстом и бейджем, не только цветом |
| `BrokerCard` | `broker`, `label`, `method`, `status`, `connectedAt`, `onConnect`, `onSync` | статус дублируется подписью; парсер ведёт на импорт |
| `MascotGuide` | `message`, `pose`, `src`, `size`, `layout`, `action` | реплика — текст интерфейса, картинка декоративна |

### Про адаптивность доменных компонентов

`AssetRow`, `AssetRowHeader` и `PortfolioSummary` объявляют себя контейнерами
(`container: name / inline-size`) и реагируют на **свою** ширину, а не на ширину
окна: иначе в узкой карточке (витрина, сайдбар, панель темы) шестиколоночная
таблица наезжает сама на себя. Заголовок и строка используют одни и те же классы
ячеек, поэтому колонки скрываются синхронно.

### Чего нет и почему

- **framer-motion** не установлен: анимации оверлеев и тостов сделаны на CSS
  (`@keyframes`, `prefers-reduced-motion`). Библиотека стоит ~40 КБ на клиенте
  ради двух переходов.
- **recharts** не установлен: график — свой SVG на 120 строк, цвета из токенов,
  без ResizeObserver и без гидрации.
- **lucide-react** не установлен: иконки в проекте — эмодзи и текстовые глифы;
  если понадобится настоящий набор, это отдельное решение (вес и стилистика).

Если решим добавить эти пакеты — сначала A/B/C по Tailwind из аудита,
иначе получим три системы стилей одновременно.