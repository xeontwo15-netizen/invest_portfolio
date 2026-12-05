import fs from 'node:fs';
const file = 'docs/code-map.md';
const lines = fs.readFileSync(file, 'utf8').split('\n');
const out = [];
for (const line of lines) {
  out.push(line);
  if (line.includes('app/api/payments/recurring/route.ts')) {
    out.push('| `app/api/consents/route.ts` | `GET` журнал согласий пользователя + версии документов, `POST` фиксация согласия (`consent_recorded`) |');
  }
  if (line.includes('lib/plans.ts')) {
    out.push('| `lib/legal/documents.ts` | тексты и версии документов `/legal/*`; `CONSENT_DOCUMENTS` связывает тип согласия с редакцией |');
    out.push('| `lib/consents.ts` | `recordConsent` / `recordConsentWithdrawal`: журнал согласий (тип, версия, subject, IP) |');
  }
}
fs.writeFileSync(file, out.join('\n'), 'utf8');
console.log('rows inserted');
