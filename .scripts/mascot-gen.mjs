/**
 * Генератор маскота Мии: одна модель персонажа, пять поз.
 * Правила: flat 2D, без градиентов и теней, чистые контуры, пастель,
 * одинаковые пропорции и палитра во всех позах.
 *
 *   node .scripts/mascot-gen.mjs           → пишет public/mascot/*.svg
 */
import fs from 'node:fs';
import path from 'node:path';

const OUT = path.resolve('public/mascot');

const C = {
  ink: '#2E2A3A',
  skin: '#FBD8C4',
  skinShade: '#F3C3AC',
  hair: '#6B4A3A',
  hairDark: '#573B2E',
  blazer: '#3B4A66',
  blazerDark: '#31405A',
  shirt: '#FFFFFF',
  skirt: '#C3D4EA',
  tie: '#3DDC97',
  shoe: '#2B2B33',
  blush: '#F6A9B8',
  coin: '#FFC857',
  coinDark: '#E0A63C',
  paper: '#FFFFFF',
  paperLine: '#D3DFF0',
  chart: '#3DDC97',
  star: '#FFC857',
  talk: '#FFFFFF',
  iris: '#4A6FA5',
};

const S = 3.2; // толщина контура

/** Деталь с контуром: заливка + обводка. */
const fill = (d, color, opts = {}) =>
  `<path d="${d}" fill="${color}" stroke="${C.ink}" stroke-width="${opts.w ?? S}" stroke-linejoin="round" stroke-linecap="round"${opts.extra ?? ''}/>`;

const line = (d, w = S) =>
  `<path d="${d}" fill="none" stroke="${C.ink}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

const circle = (cx, cy, r, color, w = S) =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${color}" stroke="${C.ink}" stroke-width="${w}"/>`;

/* ── лицо ─────────────────────────────────────────────────────────────── */

function eyes(kind) {
  if (kind === 'closed') {
    // довольные дуги
    return `
      ${line('M78 80 Q86 73 94 80', 3.4)}
      ${line('M106 80 Q114 73 122 80', 3.4)}`;
  }
  if (kind === 'half') {
    // взгляд вбок, «жду»/«ошибка»
    return `
      ${circle(86, 80, 8.4, C.shirt, 2.6)}
      ${circle(114, 80, 8.4, C.shirt, 2.6)}
      <circle cx="88.5" cy="80" r="4.6" fill="${C.iris}"/>
      <circle cx="116.5" cy="80" r="4.6" fill="${C.iris}"/>
      <circle cx="90.2" cy="77.8" r="1.6" fill="#FFFFFF"/>
      <circle cx="118.2" cy="77.8" r="1.6" fill="#FFFFFF"/>`;
  }
  // большие дружелюбные глаза
  return `
    ${circle(86, 79, 9.4, C.shirt, 2.8)}
    ${circle(114, 79, 9.4, C.shirt, 2.8)}
    <circle cx="86" cy="80" r="5.4" fill="${C.iris}"/>
    <circle cx="114" cy="80" r="5.4" fill="${C.iris}"/>
    <circle cx="88" cy="77.4" r="1.9" fill="#FFFFFF"/>
    <circle cx="116" cy="77.4" r="1.9" fill="#FFFFFF"/>`;
}

function mouth(kind) {
  switch (kind) {
    case 'open':
      return fill('M93 95 Q100 104 107 95 Q100 99 93 95 Z', '#C4546A', { w: 2.4 });
    case 'grin':
      return fill('M90 93 Q100 106 110 93 Z', '#C4546A', { w: 2.6 });
    case 'wavy':
      return line('M93 97 Q97 93 100 97 Q103 101 107 97', 2.8);
    case 'small':
      return line('M95 97 Q100 100 105 97', 2.6);
    default:
      return line('M92 95 Q100 101 108 95', 2.8);
  }
}

function head(kind = 'open', mouthKind = 'smile') {
  return `
  <!-- волосы: сзади -->
  <path d="M54 82 Q50 34 100 30 Q150 34 146 82 Q146 106 132 112 L68 112 Q54 106 54 82 Z"
        fill="${C.hair}" stroke="${C.ink}" stroke-width="${S}" stroke-linejoin="round"/>
  <!-- шея -->
  <rect x="92" y="108" width="16" height="14" rx="6" fill="${C.skinShade}" stroke="${C.ink}" stroke-width="${S}"/>
  <!-- лицо -->
  <path d="M64 74 Q64 44 100 44 Q136 44 136 74 Q136 104 100 110 Q64 104 64 74 Z"
        fill="${C.skin}" stroke="${C.ink}" stroke-width="${S}" stroke-linejoin="round"/>
  <!-- чёлка -->
  <path d="M64 72 Q66 42 100 42 Q134 42 136 72 Q125 55 100 55 Q75 55 64 72 Z"
        fill="${C.hair}" stroke="${C.ink}" stroke-width="${S}" stroke-linejoin="round"/>
  <!-- два пучка -->
  ${circle(58, 52, 11, C.hair, S)}
  ${circle(142, 52, 11, C.hair, S)}
  <!-- румянец -->
  <ellipse cx="72" cy="92" rx="8" ry="5" fill="${C.blush}" opacity="0.55"/>
  <ellipse cx="128" cy="92" rx="8" ry="5" fill="${C.blush}" opacity="0.55"/>
  <!-- брови -->
  ${line('M77 68 Q84 64 91 68', 2.6)}
  ${line('M109 68 Q116 64 123 68', 2.6)}
  ${eyes(kind)}
  ${mouth(mouthKind)}`;
}

/* ── тело ─────────────────────────────────────────────────────────────── */

const torso = () => `
  <!-- юбка -->
  ${fill('M74 148 L126 148 L134 176 L66 176 Z', C.skirt)}
  <!-- блейзер -->
  ${fill('M70 118 Q100 108 130 118 L136 152 Q100 160 64 152 Z', C.blazer)}
  <!-- рубашка -->
  ${fill('M92 114 L100 128 L108 114 L110 152 L90 152 Z', C.shirt, { w: 2.6 })}
  <!-- галстук -->
  ${fill('M97 120 L103 120 L105 132 L100 138 L95 132 Z', C.tie, { w: 2.4 })}
  <!-- лацканы -->
  ${fill('M92 114 L100 130 L88 146 Z', C.blazerDark, { w: 2.4 })}
  ${fill('M108 114 L100 130 L112 146 Z', C.blazerDark, { w: 2.4 })}
  <!-- ноги и туфли -->
  <rect x="87" y="172" width="10" height="22" rx="5" fill="${C.skin}" stroke="${C.ink}" stroke-width="${S}"/>
  <rect x="103" y="172" width="10" height="22" rx="5" fill="${C.skin}" stroke="${C.ink}" stroke-width="${S}"/>
  <ellipse cx="91" cy="196" rx="11" ry="6" fill="${C.shoe}" stroke="${C.ink}" stroke-width="${S}"/>
  <ellipse cx="109" cy="196" rx="11" ry="6" fill="${C.shoe}" stroke="${C.ink}" stroke-width="${S}"/>`;

/** Рука: плечо (x,y) → локоть → кисть. */
function arm(d, hand = { x: 0, y: 0 }) {
  return `
  <path d="${d}" fill="none" stroke="${C.ink}" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="${d}" fill="none" stroke="${C.blazer}" stroke-width="11.6" stroke-linecap="round" stroke-linejoin="round"/>
  ${circle(hand.x, hand.y, 8.2, C.skin, S)}`;
}

const coin = (x, y, r = 13) => `
  ${circle(x, y, r, C.coin)}
  <circle cx="${x}" cy="${y}" r="${r - 4}" fill="none" stroke="${C.coinDark}" stroke-width="2.4"/>
  <text x="${x}" y="${y + 4.6}" font-family="Inter, Arial, sans-serif" font-size="12.5" font-weight="700" text-anchor="middle" fill="#8A5A12">₽</text>`;

const chartCard = (x, y, w = 54, h = 40, rot = 0) => `
  <g transform="translate(${x} ${y}) rotate(${rot})">
    <rect x="0" y="0" width="${w}" height="${h}" rx="7" fill="${C.paper}" stroke="${C.ink}" stroke-width="${S}"/>
    <path d="M8 30 L18 22 L26 26 L36 14 L46 ${w - 8 > 46 ? 18 : 20}" fill="none" stroke="${C.chart}" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="8" y="${h - 12}" width="10" height="6" rx="2" fill="${C.paperLine}"/>
    <rect x="22" y="${h - 14}" width="8" height="8" rx="2" fill="${C.paperLine}"/>
  </g>`;

const stars = (list) =>
  list
    .map(
      ([x, y, s]) =>
        `<path d="M${x} ${y - s} L${x + s * 0.31} ${y - s * 0.31} L${x + s} ${y} L${x + s * 0.31} ${y + s * 0.31} L${x} ${y + s} L${x - s * 0.31} ${y + s * 0.31} L${x - s} ${y} L${x - s * 0.31} ${y - s * 0.31} Z"
              fill="${C.star}" stroke="${C.ink}" stroke-width="2" stroke-linejoin="round"/>`,
    )
    .join('\n  ');

const bubble = (x, y, text, w = 34, h = 30) => `
  <g>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="11" fill="${C.talk}" stroke="${C.ink}" stroke-width="${S}"/>
    <path d="M${x + 10} ${y + h} L${x + 6} ${y + h + 9} L${x + 20} ${y + h}" fill="${C.talk}" stroke="${C.ink}" stroke-width="${S}" stroke-linejoin="round"/>
    <text x="${x + w / 2}" y="${y + h / 2 + 6}" font-family="Inter, Arial, sans-serif" font-size="16" font-weight="700" text-anchor="middle" fill="${C.ink}">${text}</text>
  </g>`;

const dots = (x, y) => `
  <g>
    ${circle(x, y, 4, C.blazerDark, 2.4)}
    ${circle(x + 14, y, 4, C.blazerDark, 2.4)}
    ${circle(x + 28, y, 4, C.blazerDark, 2.4)}
  </g>`;

/* ── позы ─────────────────────────────────────────────────────────────── */

const poses = {
  hello: {
    title: 'Мия — приветствие',
    alt: 'Мия машет рукой и держит монетку',
    body: `
  ${torso()}
  ${arm('M132 126 Q150 132 156 150', { x: 158, y: 156 })}
  ${arm('M68 126 Q52 112 46 88', { x: 44, y: 80 })}
  ${head('open', 'smile')}
  ${coin(158, 162, 12)}
  ${stars([[34, 60, 8], [168, 96, 6]])}`,
  },
  explain: {
    title: 'Мия — объясняет',
    alt: 'Мия показывает график и объясняет',
    body: `
  ${torso()}
  ${arm('M68 126 Q52 138 44 152', { x: 42, y: 158 })}
  ${arm('M132 126 Q148 132 152 146', { x: 154, y: 152 })}
  ${head('open', 'open')}
  ${chartCard(112, 132, 58, 42, -6)}
  ${bubble(146, 16, '!', 30, 28)}`,
  },
  success: {
    title: 'Мия — успех',
    alt: 'Мия радуется успеху с поднятыми руками',
    body: `
  ${torso()}
  ${arm('M68 126 Q46 118 40 96', { x: 38, y: 88 })}
  ${arm('M132 126 Q154 118 160 96', { x: 162, y: 88 })}
  ${head('closed', 'grin')}
  ${stars([[26, 74, 10], [174, 78, 9], [56, 40, 7], [146, 38, 6]])}`,
  },
  error: {
    title: 'Мия — ошибка',
    alt: 'Мия растерялась и спрашивает, что пошло не так',
    body: `
  ${torso()}
  ${arm('M68 126 Q54 140 52 156', { x: 50, y: 162 })}
  ${arm('M132 126 Q146 140 148 156', { x: 150, y: 162 })}
  ${head('half', 'wavy')}
  ${bubble(148, 12, '?', 32, 30)}`,
  },
  waiting: {
    title: 'Мия — ожидание',
    alt: 'Мия ждёт, пока загрузятся данные',
    body: `
  ${torso()}
  ${arm('M68 126 Q56 144 66 162', { x: 74, y: 164 })}
  ${arm('M132 126 Q146 146 140 166', { x: 142, y: 168 })}
  ${head('half', 'small')}
  ${coin(142, 174, 13)}
  ${dots(74, 18)}`,
  },
};

/* ── вывод ────────────────────────────────────────────────────────────── */

const wrap = (pose) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 220" role="img" aria-label="${pose.alt}">
  <title>${pose.title}</title>
  <g stroke-linejoin="round">
    ${pose.body.trim()}
  </g>
</svg>
`;

fs.mkdirSync(OUT, { recursive: true });
for (const [name, pose] of Object.entries(poses)) {
  const file = path.join(OUT, `mia-${name}.svg`);
  fs.writeFileSync(file, wrap(pose), 'utf8');
  console.log(`mia-${name}.svg → ${fs.statSync(file).size} B`);
}
