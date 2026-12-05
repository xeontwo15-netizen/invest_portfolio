/**
 * Скриншоты приложения для витрины GitHub Pages.
 *
 * Зачем: живой Next.js с PostgreSQL на Pages не запустить, но показать, что
 * происходит в приложении, нужно по ссылке. Скрипт проходит реальные экраны
 * (вход, обзор, карточка актива, календарь, брокеры, настройки, детский режим,
 * квиз, документы), снимает их и собирает статическую галерею.
 *
 * Принципы:
 *   - падение одного экрана не срывает остальные: ошибка попадает в подпись
 *     плитки, а не в стектрейс. Прогон считается провальным только если не
 *     получилось ни одного снимка;
 *   - ждём `networkidle` с таймаутом: в CI сервер поднимается дольше, чем локально;
 *   - логинимся через форму, а не подкладываем cookie: тогда скриншот доказывает,
 *     что вход действительно работает.
 *
 * Запуск: npm run preview:shots (нужен сервер на 3000 и база с seed).
 */
import { chromium } from 'playwright';
import { mkdir, writeFile, copyFile } from 'node:fs/promises';
import path from 'node:path';

const BASE = process.env.PREVIEW_BASE_URL ?? 'http://127.0.0.1:3000';
const OUT = path.resolve(process.env.PREVIEW_OUT_DIR ?? 'preview-site');
const SHOTS = path.join(OUT, 'shots');
const PARENT = { email: process.env.PREVIEW_PARENT_EMAIL ?? 'parent@example.com', password: process.env.PREVIEW_PARENT_PASSWORD ?? 'Password123!' };
const CHILD = { email: process.env.PREVIEW_CHILD_EMAIL ?? 'child@example.com', password: process.env.PREVIEW_CHILD_PASSWORD ?? 'Password123!' };

await mkdir(SHOTS, { recursive: true });

/** @type {{file: string, title: string, note: string, error?: string}[]} */
const results = [];
const browser = await chromium.launch();
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  deviceScaleFactor: 1,
  locale: 'ru-RU',
  timezoneId: 'Europe/Moscow',
  reducedMotion: 'reduce',
});
const page = await context.newPage();
page.setDefaultTimeout(20_000);

async function shot(file, title, url, note) {
  const entry = { file, title, note };
  try {
    const response = await page.goto(`${BASE}${url}`, { waitUntil: 'networkidle', timeout: 30_000 });
    entry.status = response?.status() ?? 0;
    // cookie-баннер закрывает нижнюю часть кадра — принимаем его один раз, чтобы
    // все снимки были сопоставимы.
    const accept = page.getByRole('button', { name: /принять аналитику/i });
    if (await accept.count()) {
      await accept.first().click().catch(() => {});
      await page.waitForTimeout(200);
    }
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(SHOTS, file), fullPage: false });
  } catch (error) {
    entry.error = error instanceof Error ? error.message.split('\n')[0] : String(error);
    try {
      await page.screenshot({ path: path.join(SHOTS, file), fullPage: false });
    } catch {
      /* кадр не получился — плитка останется без картинки */
    }
  }
  results.push(entry);
  console.log(`${entry.error ? '✗' : '✓'} ${title} (${url})${entry.error ? `: ${entry.error}` : ''}`);
}

async function login(form) {
  await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
  await page.getByLabel('Email').fill(form.email);
  await page.getByLabel('Пароль').fill(form.password);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await page.waitForURL(/\/(dashboard|child)/, { timeout: 30_000 }).catch(() => {});
  await page.waitForLoadState('networkidle').catch(() => {});
}

// Публичные экраны — до входа.
await shot('login.png', 'Вход', '/login', 'Форма входа: валидация, ошибки и состояния подставляются на месте.');
await shot('register.png', 'Регистрация', '/register', 'Согласие на обработку ПД — обязательный чек-бокс (152-ФЗ).');
await shot('demo.png', 'Обзор экранов (витрина)', '/demo', 'Все семь экранов с реальными состояниями на одной странице, без базы.');
await shot('ui-kit.png', 'UI-кит', '/ui-kit', 'Примитивы на токенах: три темы переключаются без перезагрузки.');
await shot('privacy.png', 'Политика конфиденциальности', '/privacy', 'Короткий адрес; полный текст — /legal/privacy с версией и датой.');
await shot('offer.png', 'Оферта подписки', '/offer', 'ЮKassa, автопродление, grace period 3 дня, возврат 14 дней.');

// Взрослый контур — после входа.
await login(PARENT);
await shot('dashboard.png', 'Обзор портфеля', '/dashboard', 'Стоимость, доход за год вперёд, ближайшая выплата, таблица активов.');
await shot('empty-state.png', 'Пустой портфель (состояние)', '/demo#portfolio', 'Тот же EmptyState, что увидит новый пользователь.');
await shot('calendar.png', 'Календарь дивидендов', '/dashboard/calendar', 'Месяц и список, полученные против прогнозных.');
await shot('brokers.png', 'Подключение брокеров', '/dashboard/brokers', 'Семь брокеров: токен для API, dropzone для парсеров.');
await shot('import.png', 'Импорт отчёта', '/dashboard/import', 'Drag-and-drop, маппинг колонок и построчные ошибки разбора.');
await shot('settings.png', 'Настройки', '/dashboard/settings', 'Темы, тариф, детский аккаунт, документы и согласия.');

// Карточка актива: id берём из API, чтобы не угадывать.
let assetId = null;
try {
  const response = await page.request.get(`${BASE}/api/assets?limit=1`);
  const payload = await response.json();
  assetId = payload?.data?.items?.[0]?.id ?? null;
} catch {
  /* ниже используем запасной вариант — список активов */
}
if (assetId) {
  await shot('asset.png', 'Карточка актива', `/asset/${assetId}`, 'График оценок SVG, история выплат, доходность и комиссии.');
} else {
  await shot('assets-list.png', 'Список активов', '/dashboard/assets', 'id актива не получен — показываем список.');
}

// Детский режим: отдельный аккаунт со своим тарифом.
await context.clearCookies();
await login(CHILD);
await shot('child.png', 'Детский режим', '/child', 'Game-тема, копилка, вклад, демо-портфель и курсы; реальных сумм нет.');
await shot('child-course.png', 'Курс и квиз', '/child/course/what-is-stock/level-1', 'Карточки уровня; ответы проверяет сервер, объяснение после каждого.');
await shot('child-goals.png', 'Копилка и вклады', '/child/goals', 'Цель с прогресс-баром и учебный вклад со сложным процентом.');

await browser.close();

const ok = results.filter((item) => !item.error).length;
const gallery = `<!doctype html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Invest Tracker — что происходит в приложении</title>
<style>
  :root { color-scheme: dark; --bg:#0f1115; --surface:#151920; --border:#242a34; --text:#e9edf2; --muted:#98a2b3; --accent:#3ddc97; }
  * { box-sizing: border-box; }
  body { margin:0; background:var(--bg); color:var(--text); font:16px/1.55 -apple-system, 'Segoe UI', Roboto, sans-serif; }
  header { padding:48px 24px 24px; max-width:1180px; margin:0 auto; }
  h1 { margin:0 0 8px; font-size:34px; letter-spacing:-.02em; }
  p.lead { margin:0; color:var(--muted); max-width:70ch; }
  .badge { display:inline-block; margin-bottom:16px; padding:4px 10px; border-radius:999px; background:rgba(61,220,151,.12); color:var(--accent); font-size:13px; font-weight:600; }
  main { max-width:1180px; margin:0 auto; padding:16px 24px 64px; display:grid; gap:32px; grid-template-columns:repeat(auto-fit, minmax(min(100%, 520px), 1fr)); }
  figure { margin:0; background:var(--surface); border:1px solid var(--border); border-radius:16px; overflow:hidden; }
  figure img { display:block; width:100%; height:auto; border-bottom:1px solid var(--border); }
  figcaption { padding:16px 18px 18px; }
  figcaption b { display:block; font-size:17px; margin-bottom:4px; }
  figcaption span { color:var(--muted); font-size:14px; }
  .err { color:#ff8f8f; font-size:13px; margin-top:6px; }
  footer { max-width:1180px; margin:0 auto; padding:0 24px 64px; color:var(--muted); font-size:14px; }
  code { background:var(--surface); border:1px solid var(--border); border-radius:6px; padding:1px 6px; }
  a { color:var(--accent); }
</style>
</head>
<body>
<header>
  <span class="badge">Скриншоты собраны автоматически в GitHub Actions</span>
  <h1>Invest Tracker — что происходит в приложении</h1>
  <p class="lead">Ниже — настоящие экраны из последней сборки: Next.js поднят в CI, PostgreSQL заполнен seed-данными, браузер прошёл по маршрутам и снял кадры. Это не макеты: то, что на картинках, отрисовал тот же код, что лежит в репозитории.</p>
</header>
<main>
${results
  .map(
    (item) => `  <figure>
    <img src="shots/${item.file}" alt="${item.title}" loading="lazy">
    <figcaption><b>${item.title}</b><span>${item.note}</span>${item.error ? `<div class="err">снимок не удался: ${item.error}</div>` : ''}</figcaption>
  </figure>`,
  )
  .join('\n')}
</main>
<footer>
  <p>Собрано ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC · снимков: ${ok} из ${results.length}.</p>
  <p>Живой запуск с базой: <code>npm run dev</code> после <code>docker compose up -d db</code>. Детский режим — <code>child@example.com</code>, остальное — <code>parent@example.com</code> (пароль из сида).</p>
</footer>
</body>
</html>`;

await writeFile(path.join(OUT, 'index.html'), gallery, 'utf8');
// .nojekyll — чтобы Pages не выкидывал файлы, начинающиеся с подчёркивания.
await writeFile(path.join(OUT, '.nojekyll'), '', 'utf8');

console.log(`\nГалерея: ${path.join(OUT, 'index.html')} (${ok}/${results.length} снимков)`);
if (ok === 0) process.exitCode = 1;
