# components/

Переиспользуемые компоненты. Правила:

- `components/ui/` — примитивы без знания о домене (Button, Input, Modal, Table,
  Money, DatePicker). Только Tailwind/CSS-переменные, никаких импортов `lib/*`.
- `components/themes/` — провайдеры и переключатели темы, токены дизайна
  (light/dark/child), `ThemeProvider`, `ThemeToggle`. Цвета — через CSS-переменные
  из `app/globals.css`, чтобы тема ребёнка не протекала во взрослый контур.
- Доменные компоненты (AssetCard, CashflowCalendar) — на уровень выше,
  в `components/`, не в `ui/`.

Сейчас каталоги пустые: по условию задачи UI не пишется.
