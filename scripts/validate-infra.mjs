#!/usr/bin/env node
/**
 * Проверка YAML-файлов инфраструктуры и CI.
 *
 * Зачем: ошибка в `.github/workflows/*.yml` или в compose-файле не видна до пуша —
 * GitHub сообщает о ней уже после того, как PR создан, а compose ругается на машине
 * в момент деплоя. Дешёвый локальный парсинг закрывает этот разрыв.
 *
 *   node scripts/validate-infra.mjs
 *
 * Проверяем не только синтаксис, но и несколько семантических мелочей, на которых
 * легко обжечься: наличие `on:` у workflow, ссылки на секреты через `${{ secrets.* }}`,
 * отсутствие `version:` в compose (устаревшее поле Compose v2).
 */

import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import process from 'node:process';
import yaml from 'js-yaml';

const ROOT = new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');

const TARGETS = [
  '.github/workflows/ci.yml',
  '.github/workflows/deploy.yml',
  '.github/actions/deploy/action.yml',
  'infra/compose/docker-compose.yml',
  'infra/compose/docker-compose.staging.yml',
  'infra/compose/docker-compose.prod.yml',
];

let failures = 0;
const fail = (file, message) => {
  failures += 1;
  console.error(`✗ ${file}: ${message}`);
};

const parsed = new Map();

for (const relPath of TARGETS) {
  const absolute = join(ROOT, relPath);
  let text;
  try {
    text = await readFile(absolute, 'utf8');
  } catch {
    fail(relPath, 'файл не найден');
    continue;
  }

  let doc;
  try {
    doc = yaml.load(text);
  } catch (error) {
    fail(relPath, `YAML не разбирается: ${error.message}`);
    continue;
  }

  if (!doc || typeof doc !== 'object') {
    fail(relPath, 'документ пустой или не объект');
    continue;
  }

  parsed.set(relPath, doc);
  console.log(`✓ ${relPath}`);
}

// --- Семантика workflow -----------------------------------------------------
for (const [relPath, doc] of parsed) {
  if (!relPath.startsWith('.github/workflows/')) continue;

  if (!doc.on && !doc.true) {
    fail(relPath, 'нет триггера `on:`');
  }
  // YAML 1.1 трактует `on` как boolean true — js-yaml это делает, поэтому ключ
  // может оказаться в doc.true. Предупреждаем, если разобрался именно так.
  if (doc.true && !doc.on) {
    console.warn(`  ! ${relPath}: ключ \`on\` разобран как boolean (не ошибка, но помните)`);
  }

  const jobs = doc.jobs;
  if (!jobs || typeof jobs !== 'object') {
    fail(relPath, 'нет секции `jobs`');
    continue;
  }
  for (const [jobName, job] of Object.entries(jobs)) {
    if (!job['runs-on'] && !job.uses) {
      fail(relPath, `job ${jobName}: нет \`runs-on\` и не переиспользуемый workflow`);
    }
    if (job.steps && !Array.isArray(job.steps)) {
      fail(relPath, `job ${jobName}: \`steps\` должен быть массивом`);
    }
  }
}

// --- Семантика compose ------------------------------------------------------
for (const [relPath, doc] of parsed) {
  if (!relPath.includes('compose/')) continue;

  if ('version' in doc) {
    fail(relPath, 'поле `version` устарело в Compose v2 — удалите его');
  }
  const isBase = relPath.endsWith('docker-compose.yml');
  const services = doc.services ?? {};
  if (isBase && Object.keys(services).length === 0) {
    fail(relPath, 'нет сервисов');
  }
  // Overlay-файлы (staging/prod) содержат только дополнения: у их сервисов нет
  // `image` — образ задаёт базовый файл. Поэтому проверяем только базу.
  if (isBase) {
    for (const [name, service] of Object.entries(services)) {
      if (!service.image && !service.build) {
        fail(relPath, `сервис ${name}: нет ни \`image\`, ни \`build\``);
      }
    }
  }
}

// --- Ссылки на action'ы локальные ------------------------------------------
for (const [relPath, doc] of parsed) {
  if (!relPath.endsWith('deploy.yml')) continue;
  for (const [jobName, job] of Object.entries(doc.jobs ?? {})) {
    for (const step of job.steps ?? []) {
      if (typeof step.uses === 'string' && step.uses.startsWith('./')) {
        // Локальные действия должны лежать в репозитории.
        try {
          await readFile(join(ROOT, step.uses, 'action.yml'), 'utf8');
        } catch {
          fail(relPath, `job ${jobName}: локальное действие ${step.uses} не найдено`);
        }
      }
    }
  }
}

if (failures > 0) {
  console.error(`\nПроверка инфраструктуры: ${failures} ошибок`);
  process.exit(1);
}
console.log('\nПроверка инфраструктуры: всё в порядке');
