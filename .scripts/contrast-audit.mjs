/**
 * WCAG-аудит палитр из задания «фундамент дизайн-системы».
 * Считает контраст пар «фон × текст/акцент» и предлагает ближайший тон,
 * который проходит AA (4.5:1) — с сохранением оттенка и насыщенности.
 *
 *   node .scripts/contrast-audit.mjs
 */
const hexToRgb = (h) => {
  const s = h.replace('#', '');
  const n = s.length === 3 ? s.split('').map((c) => c + c).join('') : s;
  return [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16));
};
const toHex = (rgb) =>
  '#' + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase();

const lin = (c) => {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
};
const luminance = (hex) => {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
};
const contrast = (a, b) => {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
};

const rgbToHsl = (hex) => {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) / 6;
  else if (max === g) h = ((b - r) / d + 2) / 6;
  else h = ((r - g) / d + 4) / 6;
  return [h, s, l];
};

const hslToHex = ([h, s, l]) => {
  const hue2rgb = (p, q, t) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  if (s === 0) return toHex([l * 255, l * 255, l * 255]);
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  return toHex([hue2rgb(p, q, h + 1 / 3) * 255, hue2rgb(p, q, h) * 255, hue2rgb(p, q, h - 1 / 3) * 255]);
};

/** Ближайший оттенок, который проходит нужный контраст к фону. */
function fix(fg, bg, target = 4.5) {
  const hsl = rgbToHsl(fg);
  const darker = luminance(bg) > luminance(fg); // фон светлее → затемняем текст
  for (let i = 1; i <= 50; i += 1) {
    const l = hsl[2] + (darker ? -1 : 1) * i * 0.01;
    if (l <= 0 || l >= 1) break;
    const candidate = hslToHex([hsl[0], hsl[1], l]);
    if (contrast(candidate, bg) >= target) return candidate;
  }
  return null;
}

const themes = {
  dark: {
    'bg-base': '#0F1115',
    'bg-elevated': '#1A1D23',
    'bg-hover': '#232730',
    border: '#2A2F3A',
    'text-primary': '#F5F7FA',
    'text-secondary': '#9CA3AF',
    'text-muted': '#6B7280',
    accent: '#3DDC97',
    'accent-hover': '#2FC988',
    success: '#3DDC97',
    warning: '#F59E0B',
    danger: '#EF4444',
    info: '#3B82F6',
  },
  light: {
    'bg-base': '#FFFFFF',
    'bg-elevated': '#F5F7FA',
    'bg-hover': '#EDF0F4',
    border: '#E5E7EB',
    'text-primary': '#0F1115',
    'text-secondary': '#4B5563',
    'text-muted': '#9CA3AF',
    accent: '#1AAB6E',
    'accent-hover': '#159459',
    success: '#1AAB6E',
    warning: '#D97706',
    danger: '#DC2626',
    info: '#2563EB',
  },
  game: {
    'bg-base': '#FDF6F0',
    'bg-elevated': '#FFF9F5',
    'bg-hover': '#F5E6DC',
    border: '#E8D5C8',
    'text-primary': '#3D2C2C',
    'text-secondary': '#7A5C5C',
    'text-muted': '#9C8078',
    accent: '#FF6B9D',
    'accent-2': '#7B68EE',
    'accent-3': '#FFD93D',
    success: '#6BCB77',
    warning: '#FFB347',
    danger: '#FF6B6B',
    info: '#4D96FF',
  },
};

/**
 * Что проверяем. target: 4.5 — обычный текст (AA), 3 — крупный текст/иконки/границы.
 * text-muted по AA должен проходить 4.5, если им набирают текст мельче 18px.
 */
const pairs = [
  ['text-primary', 'bg-base', 4.5, 'основной текст'],
  ['text-primary', 'bg-elevated', 4.5, 'основной текст на карточке'],
  ['text-secondary', 'bg-base', 4.5, 'второстепенный текст'],
  ['text-secondary', 'bg-elevated', 4.5, 'второстепенный текст на карточке'],
  ['text-muted', 'bg-base', 4.5, 'приглушённый текст'],
  ['accent', 'bg-base', 4.5, 'акцент как текст/ссылка'],
  ['accent', 'bg-elevated', 4.5, 'акцент на карточке'],
  ['success', 'bg-base', 4.5, 'успех: текст'],
  ['warning', 'bg-base', 4.5, 'предупреждение: текст'],
  ['danger', 'bg-base', 4.5, 'ошибка: текст'],
  ['info', 'bg-base', 4.5, 'информация: текст'],
  ['bg-base', 'accent', 4.5, 'текст на кнопке-акценте'],
  ['border', 'bg-base', 1.4, 'границы (не текст)'],
];

const rows = [];
for (const [name, theme] of Object.entries(themes)) {
  for (const [fgKey, bgKey, target, label] of pairs) {
    const fg = theme[fgKey];
    const bg = theme[bgKey];
    if (!fg || !bg) continue;
    const ratio = contrast(fg, bg);
    const pass = ratio >= target;
    rows.push({
      theme: name,
      pair: `${fgKey} на ${bgKey}`,
      label,
      ratio: ratio.toFixed(2),
      target,
      pass,
      fix: pass ? '' : fix(fg, bg, target) ?? '—',
    });
  }
}

// вывод
let failing = 0;
for (const theme of Object.keys(themes)) {
  console.log(`\n── ${theme.toUpperCase()} ──`);
  for (const r of rows.filter((x) => x.theme === theme)) {
    if (!r.pass) failing += 1;
    console.log(
      `${r.pass ? 'ok  ' : 'FAIL'} ${r.ratio.padStart(5)} : ${r.pair.padEnd(28)} (нужно ${r.target}) ${r.pass ? '' : '→ ' + r.fix}`,
    );
  }
}
console.log(`\nпровалов: ${failing} из ${rows.length}`);
