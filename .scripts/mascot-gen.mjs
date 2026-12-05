/**
 * Генератор маскота «Мия» — flat 2D vector, детский образовательный финтех.
 *
 * Почему код, а не картинки из редактора: пять поз должны быть ОДНИМ персонажем.
 * Когда каждая поза нарисована отдельно, лицо и одежда расходятся; здесь
 * пропорции, палитра и контур заданы константами, поза — это только руки,
 * глаза, рот и аксессуары.
 *
 * Канон (см. docs/mascot.md):
 *   viewBox 200×220, контур 3.2, палитра navy + пастель, без градиентов и 3D.
 *
 * Запуск: node .scripts/mascot-gen.mjs  → public/mascot/mia-*.svg
 * PNG 200×220 и 500×550 — см. .scripts/mascot-png.mjs
 */
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.join(process.cwd(), 'public', 'mascot');

const C = {
  ink: '#2A2440',
  skin: '#FBDCC6',
  skinShade: '#F3C6AC',
  hair: '#6B4A3A',
  hairDark: '#563A2D',
  blazer: '#2F3A5F',
  blazerDark: '#26304F',
  tee: '#FFFFFF',
  skirt: '#D9CDF4',
  leg: '#FBDCC6',
  shoe: '#2A2440',
  gold: '#F4C45B',
  goldDark: '#D9A63C',
  pink: '#FFD1E3',
  pinkInk: '#E0709B',
  mint: '#CFEFD9',
  mintInk: '#3FA36A',
  lavender: '#D9CDF4',
  beige: '#F6E3CF',
  white: '#FFFFFF',
};

const S = 3.2; // толщина контура

const wrap = (inner) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 220" width="200" height="220" fill="none" role="img">` +
  inner +
  `</svg>`;

const line = (d, stroke = C.ink, width = S) =>
  `<path d="${d}" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;

const fillLine = (d, fill, stroke = C.ink, width = S) =>
  `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round"/>`;

const circle = (x, y, r, fill, stroke = C.ink, width = S) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"${stroke ? ` stroke="${stroke}" stroke-width="${width}"` : ''}/>`;

const ellipse = (x, y, rx, ry, fill, stroke = C.ink, width = S, rotate = 0) =>
  `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}"${stroke ? ` stroke="${stroke}" stroke-width="${width}"` : ''}${rotate ? ` transform="rotate(${rotate} ${x} ${y})"` : ''}/>`;

/* ── части персонажа ─────────────────────────────────────────────────── */

/** Глаза: open — с бликом, closed — дуги радости, half — прищур. */
function eyes(kind, tilt = 0) {
  const l = 86;
  const r = 114;
  const y = 78;
  if (kind === 'closed') {
    return (
      line(`M${l - 9} ${y + 2} q9 -8 18 0`, C.ink, 3.2) +
      line(`M${r - 9} ${y + 2} q9 -8 18 0`, C.ink, 3.2)
    );
  }
  const iris = kind === 'half' ? 5.2 : 6.2;
  const eye = (cx) =>
    circle(cx, y, 9, C.white) +
    circle(cx, y + 0.5, iris, '#3B3560', null) +
    circle(cx - 2, y - 2.5, 2.1, C.white, null);

  if (tilt) {
    return `<g transform="rotate(${tilt} 100 92)">${eye(l)}${eye(r)}</g>`;
  }
  return eye(l) + eye(r);
}

/** Рот: smile — мягкая улыбка, open — открытая радость, wavy — неуверенность, small — точка. */
function mouth(kind, tilt = 0) {
  const y = 96;
  let body = '';
  if (kind === 'smile') body = line(`M93 ${y} q7 7 14 0`, C.ink, 3);
  else if (kind === 'open') body = fillLine(`M92 ${y - 1} q8 13 16 0 q-8 4 -16 0Z`, '#7A3B4A', C.ink, 2.6);
  else if (kind === 'wavy') body = line(`M94 ${y + 1} q4 -5 7 0 q3 5 6 0`, C.ink, 3);
  else body = circle(100, y + 1, 2.6, C.ink, null);

  return tilt ? `<g transform="rotate(${tilt} 100 92)">${body}</g>` : body;
}

function head({ eyeKind = 'open', mouthKind = 'smile', tilt = 0 } = {}) {
  const bun = (x) => circle(x, 52, 15, C.hair);
  return `<g${tilt ? ` transform="rotate(${tilt} 100 100)"` : ''}>
    ${bun(62)}${bun(138)}
    ${circle(100, 76, 42, C.hair)}
    ${fillLine('M58 82 q42 -34 84 0 q-6 -46 -42 -46 q-36 0 -42 46Z', C.hair, null, 0)}
    ${circle(100, 82, 35, C.skin)}
    ${fillLine('M65 64 q35 -26 70 0 q-4 -16 -35 -16 q-31 0 -35 16Z', C.hairDark, null, 0)}
    ${ellipse(72, 90, 6.5, 4.5, C.pink, null, 0, -12)}
    ${ellipse(128, 90, 6.5, 4.5, C.pink, null, 0, 12)}
    ${eyes(eyeKind, tilt)}
    ${mouth(mouthKind, tilt)}
  </g>`;
}

/** Торс в блейзере поверх белой футболки; плечи на y=118. */
function torso({ tie = false, skirt = true } = {}) {
  return `
    ${fillLine('M78 112 q22 -8 44 0 l6 34 q-28 8 -56 0Z', C.tee)}
    ${fillLine('M76 112 q-16 4 -20 20 l-4 26 q6 10 20 8 l6 -30Z', C.blazer)}
    ${fillLine('M124 112 q16 4 20 20 l4 26 q-6 10 -20 8 l-6 -30Z', C.blazer)}
    ${line('M84 112 l16 20 l16 -20', C.blazerDark, 2.6)}
    ${tie ? fillLine('M94 132 l6 6 l6 -6 l-6 -14Z', C.mint, C.mintInk, 2) : ''}
    ${skirt ? fillLine('M66 168 h68 q4 8 -2 12 h-64 q-6 -4 -2 -12Z', C.skirt) : ''}
  `;
}

function legs(kind = 'standing') {
  if (kind === 'seated') {
    return `
      ${ellipse(100, 182, 46, 17, C.leg)}
      ${ellipse(58, 194, 12, 8, C.shoe)}
      ${ellipse(142, 194, 12, 8, C.shoe)}
    `;
  }
  return `
    ${fillLine('M86 180 v14 q0 6 6 6 h6 q6 0 6 -6 v-14Z', C.leg)}
    ${fillLine('M102 180 v14 q0 6 6 6 h6 q6 0 6 -6 v-14Z', C.leg)}
    ${ellipse(92, 202, 11, 6, C.shoe)}
    ${ellipse(114, 202, 11, 6, C.shoe)}
  `;
}

/**
 * Рука: два штриха — тёмный контур и кожа поверх. Одним штрихом кожа
 * сливается с белой футболкой и рука «исчезает».
 */
const arm = (d, hand) =>
  line(d, C.ink, 13) + line(d, C.skin, 8.5) + circle(hand[0], hand[1], 6.6, C.skin);

function coin(x, y, r = 11) {
  return circle(x, y, r, C.gold, C.ink, 2.6) +
    `<text x="${x}" y="${y + 4}" text-anchor="middle" font-family="Segoe UI, sans-serif" font-size="12" font-weight="700" fill="${C.goldDark}" stroke="none">₽</text>`;
}

/** Мини-график: карточка с линией и столбиками. */
function chartCard(x, y, w, h, rotate = 0) {
  const pts = [
    [x + 10, y + h - 12],
    [x + 20, y + h - 20],
    [x + 30, y + h - 16],
    [x + 40, y + h - 26],
    [x + 50, y + h - 18],
    [x + 58, y + h - 28],
  ];
  return `<g transform="rotate(${rotate} ${x + w / 2} ${y + h / 2})">
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="7" fill="${C.white}" stroke="${C.ink}" stroke-width="2.6"/>
    <path d="M${pts.map((p) => p.join(' ')).join(' L')}" stroke="${C.mintInk}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="${x + 10}" y="${y + 10}" width="7" height="9" rx="2" fill="${C.lavender}"/>
    <rect x="${x + 21}" y="${y + 8}" width="7" height="11" rx="2" fill="${C.pink}"/>
    <rect x="${x + 32}" y="${y + 11}" width="7" height="8" rx="2" fill="${C.beige}"/>
  </g>`;
}

function sparkle(x, y, size, color) {
  return `<path d="M${x} ${y - size} L${x + size * 0.32} ${y - size * 0.32} L${x + size} ${y} L${x + size * 0.32} ${y + size * 0.32} L${x} ${y + size} L${x - size * 0.32} ${y + size * 0.32} L${x - size} ${y} L${x - size * 0.32} ${y - size * 0.32}Z" fill="${color}" stroke="${C.ink}" stroke-width="2" stroke-linejoin="round"/>`;
}

/** Облачко с вопросительным знаком — для позы «запуталась». */
function questionBubble(x, y, text) {
  return `<g>
    <rect x="${x}" y="${y}" width="34" height="26" rx="9" fill="${C.white}" stroke="${C.ink}" stroke-width="2.6"/>
    <path d="M${x + 10} ${y + 26} l6 9 l4 -9Z" fill="${C.white}" stroke="${C.ink}" stroke-width="2.6" stroke-linejoin="round"/>
    <text x="${x + 17}" y="${y + 19}" text-anchor="middle" font-family="Segoe UI, sans-serif" font-size="17" font-weight="700" fill="${C.pinkInk}" stroke="none">${text}</text>
  </g>`;
}

/** Конфетти: прямоугольники и треугольники в пастели, с контуром. */
function confetti(pieces) {
  return pieces
    .map(([x, y, w, h, color, rot]) =>
      `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="1.6" fill="${color}" stroke="${C.ink}" stroke-width="1.8" transform="rotate(${rot} ${x} ${y})"/>`,
    )
    .join('');
}

/** Песочные часы для позы «ждём». */
function hourglass(x, y) {
  return `<g>
    ${fillLine(`M${x} ${y} h26 l-4 6 h-18Z`, C.beige, C.ink, 2.4)}
    ${fillLine(`M${x} ${y + 32} h26 l-4 -6 h-18Z`, C.beige, C.ink, 2.4)}
    ${fillLine(`M${x + 3} ${y + 6} h20 l-10 11Z`, C.pink, null, 0)}
    ${fillLine(`M${x + 3} ${y + 26} h20 l-10 -11Z`, C.gold, null, 0)}
    ${circle(x + 13, y + 28, 3, C.goldDark, null)}
  </g>`;
}

/* ── позы ────────────────────────────────────────────────────────────── */

const poses = {
  // 1. Приветствие: поднятая рука, тёплая улыбка, пастельные искры.
  hello: wrap(`
    ${legs('standing')}
    ${torso({ tie: true })}
    ${head({ eyeKind: 'open', mouthKind: 'smile' })}
    ${arm('M122 126 q26 -22 30 -54', [152, 70])}
    ${arm('M78 124 q-10 16 -16 30', [61, 156])}
    ${sparkle(30, 62, 9, C.gold)}
    ${sparkle(168, 96, 6, C.lavender)}
  `),

  // 2. Объяснение: показывает на парящий график.
  explain: wrap(`
    ${legs('standing')}
    ${torso()}
    ${head({ eyeKind: 'open', mouthKind: 'open' })}
    ${arm('M78 124 q-12 16 -16 28', [61, 154])}
    ${arm('M122 124 q16 -8 26 -18', [150, 106])}
    ${chartCard(112, 128, 62, 44, -5)}
    ${sparkle(160, 60, 7, C.mint)}
  `),

  // 3. Радость: руки вверх, глаза закрыты, конфетти.
  success: wrap(`
    ${legs('standing')}
    ${torso({ tie: true })}
    ${head({ eyeKind: 'closed', mouthKind: 'open' })}
    ${arm('M78 124 q-24 -20 -36 -62', [42, 60])}
    ${arm('M122 124 q24 -20 36 -62', [158, 60])}
    ${confetti([
      [26, 40, 7, 11, C.pink, -18],
      [44, 24, 6, 10, C.lavender, 14],
      [150, 26, 6, 10, C.mint, -12],
      [166, 48, 7, 11, C.beige, 22],
      [34, 96, 6, 9, C.mint, 30],
      [158, 104, 6, 9, C.pink, -24],
    ])}
    ${sparkle(30, 132, 8, C.gold)}
    ${sparkle(170, 138, 7, C.gold)}
  `),

  // 4. Запуталась: наклон головы, знак вопроса над головой.
  error: wrap(`
    ${legs('standing')}
    ${torso()}
    ${head({ eyeKind: 'half', mouthKind: 'wavy', tilt: -9 })}
    ${arm('M78 124 q-10 16 -16 28', [61, 154])}
    ${arm('M122 126 q14 12 18 24', [141, 152])}
    ${questionBubble(140, 14, '?')}
  `),

  // 5. Ждём: сидит по-турецки, рядом песочные часы.
  waiting: wrap(`
    ${legs('seated')}
    ${torso({ skirt: false })}
    ${head({ eyeKind: 'open', mouthKind: 'small' })}
    ${arm('M78 126 q-12 14 -16 24', [62, 152])}
    ${arm('M122 128 q12 10 14 18', [137, 148])}
    ${hourglass(144, 142)}
    ${circle(60, 34, 3.4, C.lavender, null)}
    ${circle(76, 26, 2.6, C.pink, null)}
  `),
};

fs.mkdirSync(OUT, { recursive: true });
for (const [name, svg] of Object.entries(poses)) {
  const file = path.join(OUT, `mia-${name}.svg`);
  fs.writeFileSync(file, svg + '\n', 'utf8');
  console.log(`mia-${name}.svg → ${Buffer.byteLength(svg)} B`);
}
