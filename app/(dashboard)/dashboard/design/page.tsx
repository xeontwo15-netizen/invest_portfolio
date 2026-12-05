import type { Metadata } from 'next';

import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardFooter, CardHeader } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Mascot, MASCOT_POSES } from '@/components/ui/Mascot';
import { ProgressBar } from '@/components/ui/ProgressBar';
import { Skeleton } from '@/components/ui/Skeleton';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableEmpty,
  TableFoot,
  TableFootCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  TableLoadingRows,
} from '@/components/ui/Table';
import { ThemeSwitcher } from '@/components/themes/ThemeSwitcher';
import styles from './page.module.css';

export const metadata: Metadata = { title: 'Р”РёР·Р°Р№РЅ-СЃРёСЃС‚РµРјР°' };

const ROWS = [
  { ticker: 'SBER', name: 'РЎР±РµСЂР±Р°РЅРє', type: 'stock', quantity: '120', value: '38 400,00', share: 62 },
  { ticker: 'SU26238RMFS4', name: 'РћР¤Р— 26238', type: 'bond', quantity: '50', value: '16 500,00', share: 27 },
  { ticker: 'Р”РµРїРѕР·РёС‚', name: 'Р’РєР»Р°Рґ В«РљРѕРїРёР»РєР°В»', type: 'deposit', quantity: '1', value: '6 800,00', share: 11 },
] as const;

/**
 * Р’РёС‚СЂРёРЅР° РґРёР·Р°Р№РЅ-СЃРёСЃС‚РµРјС‹: РµРґРёРЅСЃС‚РІРµРЅРЅРѕРµ РјРµСЃС‚Рѕ, РіРґРµ РІСЃРµ РєРѕРјРїРѕРЅРµРЅС‚С‹ РІРёРґРЅС‹ СЂСЏРґРѕРј
 * Рё РІРѕ РІСЃРµС… С‚СЂС‘С… С‚РµРјР°С…. Р­С‚Рѕ РЅРµ РїСЂРѕРґСѓРєС‚РѕРІС‹Р№ СЌРєСЂР°РЅ, Р° Р¶РёРІР°СЏ РґРѕРєСѓРјРµРЅС‚Р°С†РёСЏ вЂ”
 * СЃС‚СЂР°РЅРёС†Р° Р·Р°РєСЂС‹С‚Р° Р°РІС‚РѕСЂРёР·Р°С†РёРµР№ (Р¶РёРІС‘С‚ РІРѕ РІР·СЂРѕСЃР»РѕРј РєРѕРЅС‚СѓСЂРµ).
 */
export default function DesignSystemPage() {
  return (
    <div className={styles.page}>
      <header className={styles.intro}>
        <div>
          <h1 className={styles.title}>Р”РёР·Р°Р№РЅ-СЃРёСЃС‚РµРјР°</h1>
          <p className="muted">
            РўРѕРєРµРЅС‹, С‚СЂРё С‚РµРјС‹ Рё РєРѕРјРїРѕРЅРµРЅС‚С‹ РёРЅС‚РµСЂС„РµР№СЃР°. РџРµСЂРµРєР»СЋС‡РёС‚Рµ С‚РµРјСѓ вЂ” Р·РЅР°С‡РµРЅРёСЏ С‡РёС‚Р°СЋС‚СЃСЏ РёР·{' '}
            <code>CSS variables</code>, РїРµСЂРµР·Р°РіСЂСѓР·РєР° РЅРµ РЅСѓР¶РЅР°.
          </p>
        </div>
        <ThemeSwitcher />
      </header>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>РўРёРїРѕРіСЂР°С„РёРєР° Рё РґРµРЅСЊРіРё</h2>
        <Card variant="flat">
          <CardBody>
            <p className={styles.display}>Р—Р°РіРѕР»РѕРІРѕРє РґРёСЃРїР»РµР№РЅС‹Р№ В· в€’2 % С‚СЂРµРєРёРЅРіР°</p>
            <p className={styles.h2}>Р—Р°РіРѕР»РѕРІРѕРє СЂР°Р·РґРµР»Р° В· 20/26</p>
            <p>РћР±С‹С‡РЅС‹Р№ С‚РµРєСЃС‚: РґРѕС…РѕРґРЅРѕСЃС‚СЊ СЃС‡РёС‚Р°РµС‚СЃСЏ РЅР° Р»РµС‚Сѓ, С‚РµРєСѓС‰Р°СЏ С†РµРЅР° РЅРµ С…СЂР°РЅРёС‚СЃСЏ РІ Р°РєС‚РёРІРµ.</p>
            <p className="muted">Р’С‚РѕСЂРёС‡РЅС‹Р№ С‚РµРєСЃС‚: РёСЃС‚РѕС‡РЅРёРє вЂ” РїРѕСЃР»РµРґРЅСЏСЏ РѕС†РµРЅРєР° РїРѕСЂС‚С„РµР»СЏ.</p>
            <p data-numeric className={styles.money}>
              1 234 567,89 в‚Ѕ <span className={styles.delta}>+4,12 %</span>
            </p>
          </CardBody>
        </Card>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>РљРЅРѕРїРєРё Рё Р±РµР№РґР¶Рё</h2>
        <Card>
          <CardBody className={styles.row}>
            <Button>РћСЃРЅРѕРІРЅР°СЏ</Button>
            <Button variant="secondary">Р’С‚РѕСЂРёС‡РЅР°СЏ</Button>
            <Button variant="ghost">РџСЂРёР·СЂР°С‡РЅР°СЏ</Button>
            <Button variant="danger">РћРїР°СЃРЅР°СЏ</Button>
            <Button loading loadingText="РЎРѕС…СЂР°РЅСЏРµРј">
              РЎРѕС…СЂР°РЅРёС‚СЊ
            </Button>
            <Button size="sm" variant="secondary">
              РњР°Р»РµРЅСЊРєР°СЏ
            </Button>
          </CardBody>
          <CardBody className={styles.row}>
            <Badge tone="neutral">С‡РµСЂРЅРѕРІРёРє</Badge>
            <Badge tone="accent">Р°РєС‚РёРІРµРЅ</Badge>
            <Badge tone="success" dot>
              РІС‹РїР»Р°С‡РµРЅРѕ
            </Badge>
            <Badge tone="warning" dot>
              РѕР¶РёРґР°РµС‚СЃСЏ
            </Badge>
            <Badge tone="danger" dot>
              РїСЂРѕСЃСЂРѕС‡РµРЅРѕ
            </Badge>
            <Badge tone="info" variant="solid">
              РЅРѕРІР°СЏ РѕС†РµРЅРєР°
            </Badge>
          </CardBody>
        </Card>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>РџСЂРѕРіСЂРµСЃСЃ Рё СЃРєРµР»РµС‚РѕРЅС‹</h2>
        <Card>
          <CardBody className={styles.stack}>
            <ProgressBar value={62} label="РџРѕСЂС‚С„РµР»СЊ Р·Р°РїРѕР»РЅРµРЅ" valueLabel="62 %" tone="accent" />
            <ProgressBar value={2} max={5} label="РџСѓС‚СЊ РёРЅРІРµСЃС‚РѕСЂР°" valueLabel="2 РёР· 5 С€Р°РіРѕРІ" tone="success" size="lg" />
            <ProgressBar label="РЎРёРЅС…СЂРѕРЅРёР·Р°С†РёСЏ СЃ Р±СЂРѕРєРµСЂРѕРј" indeterminate tone="info" />
            <div className={styles.row}>
              <Skeleton variant="circle" width={44} height={44} />
              <div className={styles.stackTight}>
                <Skeleton variant="title" width="40%" />
                <Skeleton variant="text" lines={3} />
              </div>
            </div>
          </CardBody>
        </Card>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>РўР°Р±Р»РёС†Р°</h2>
        <Card padding="none">
          <Table density="comfortable">
            <TableCaption>РђРєС‚РёРІС‹ РїРѕСЂС‚С„РµР»СЏ В«РћСЃРЅРѕРІРЅРѕР№В», 3 Р·Р°РїРёСЃРё</TableCaption>
            <TableHead>
              <TableRow>
                <TableHeaderCell sortable sorted="asc" onSort={undefined}>
                  РђРєС‚РёРІ
                </TableHeaderCell>
                <TableHeaderCell>РўРёРї</TableHeaderCell>
                <TableHeaderCell align="right" sortable>
                  РљРѕР»РёС‡РµСЃС‚РІРѕ
                </TableHeaderCell>
                <TableHeaderCell align="right" sortable sorted="desc" onSort={undefined}>
                  РЎС‚РѕРёРјРѕСЃС‚СЊ
                </TableHeaderCell>
                <TableHeaderCell align="right">Р”РѕР»СЏ</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {ROWS.map((row) => (
                <TableRow key={row.ticker}>
                  <TableCell>
                    <span className={styles.ticker}>{row.ticker}</span>
                    <span className={styles.sub}>{row.name}</span>
                  </TableCell>
                  <TableCell muted>{row.type}</TableCell>
                  <TableCell align="right">
                    {row.quantity}
                  </TableCell>
                  <TableCell align="right">
                    {row.value} в‚Ѕ
                  </TableCell>
                  <TableCell align="right">
                    <ProgressBar value={row.share} size="sm" tone="accent" hideTrack={false} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFoot>
              <TableFootCell colSpan={3}>РС‚РѕРіРѕ</TableFootCell>
              <TableFootCell align="right">61 700,00 в‚Ѕ</TableFootCell>
              <TableFootCell align="right">100 %</TableFootCell>
            </TableFoot>
          </Table>
        </Card>

        <Card padding="none" className={styles.spaced}>
          <Table density="compact">
            <TableHead>
              <TableRow>
                <TableHeaderCell>Р—Р°РіСЂСѓР·РєР° (СЃРєРµР»РµС‚)</TableHeaderCell>
                <TableHeaderCell align="right">Р—РЅР°С‡РµРЅРёРµ</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              <TableLoadingRows rows={3} columns={2} />
            </TableBody>
          </Table>
        </Card>

        <Card padding="none" className={styles.spaced}>
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>РџСѓСЃС‚РѕРµ СЃРѕСЃС‚РѕСЏРЅРёРµ</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              <TableEmpty colSpan={1}>РџРѕРєР° РЅРµС‚ РІС‹РїР»Р°С‚ Р·Р° РІС‹Р±СЂР°РЅРЅС‹Р№ РїРµСЂРёРѕРґ</TableEmpty>
            </TableBody>
          </Table>
        </Card>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>РџСѓСЃС‚РѕС‚Р° Рё РѕС€РёР±РєР°</h2>
        <div className={styles.grid}>
          <Card padding="none">
            <EmptyState
              title="РџРѕСЂС‚С„РµР»СЊ РїРѕРєР° РїСѓСЃС‚"
              description="Р”РѕР±Р°РІСЊС‚Рµ Р°РєС†РёСЋ, РІРєР»Р°Рґ РёР»Рё РІР°Р»СЋС‚Сѓ вЂ” Рё СѓРІРёРґРёС‚Рµ, РєР°Рє СЃС‡РёС‚Р°РµС‚СЃСЏ РґРѕС…РѕРґРЅРѕСЃС‚СЊ."
              action={<Button>Р”РѕР±Р°РІРёС‚СЊ Р°РєС‚РёРІ</Button>}
              secondaryAction={
                <Button variant="ghost" size="sm">
                  Р—Р°РіСЂСѓР·РёС‚СЊ РѕС‚С‡С‘С‚ Р±СЂРѕРєРµСЂР°
                </Button>
              }
            />
          </Card>
          <Card padding="none">
            <ErrorState
              title="Р‘РёСЂР¶Р° РЅРµ РѕС‚РІРµС‚РёР»Р°"
              description="Р­С‚Рѕ РЅРµ РІР°С€Р° РѕС€РёР±РєР°: РґР°РЅРЅС‹Рµ Р·Р° 12 С„РµРІСЂР°Р»СЏ РЅРµ Р·Р°РіСЂСѓР·РёР»РёСЃСЊ."
              code="upstream 502 В· alor"
              details={'upstream: read timeout after 15000 ms\nGET https://api.alor.ru/md/v2/вЂ¦'}
              retry={<Button variant="secondary">РџРѕРІС‚РѕСЂРёС‚СЊ</Button>}
            />
          </Card>
        </div>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>РњР°СЃРєРѕС‚: {`РњРёСЏ`} Рё РїСЏС‚СЊ РїРѕР·</h2>
        <Card>
          <CardBody className={styles.mascotGrid}>
            {MASCOT_POSES.map((pose) => (
              <figure key={pose} className={styles.mascotFigure}>
                <Mascot pose={pose} size={110} />
                <figcaption className="muted">{pose}</figcaption>
              </figure>
            ))}
          </CardBody>
          <CardFooter>
            <span className="muted">
              Р¤Р°Р№Р»С‹: <code>public/mascot/mia-{'{pose}'}.svg</code> В· РѕРїРёСЃР°РЅРёРµ РІ docs/mascot.md
            </span>
          </CardFooter>
        </Card>
      </section>

      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Р”РµС‚СЃРєРёР№ СЂРµР¶РёРј (С‚РµРјР° game)</h2>
        <div data-theme="game" className={styles.gamePreview}>
          <Card>
            <CardHeader
              title="РњРѕР№ РїРѕСЂС‚С„РµР»СЊ"
              subtitle="РќРµРґРµР»СЏ 2 В· РёРіСЂСѓС€РµС‡РЅС‹Рµ РґРµРЅСЊРіРё"
              action={<Badge tone="accent">в­ђ 120 XP</Badge>}
            />
            <CardBody className={styles.stack}>
              <ProgressBar value={2} max={5} label="РџСѓС‚СЊ РёРЅРІРµСЃС‚РѕСЂР°" valueLabel="2 РёР· 5" tone="accent" size="lg" />
              <p className="muted">РњРёСЏ РїРѕРґСЃРєР°Р·С‹РІР°РµС‚ Рё С…РІР°Р»РёС‚ Р·Р° РїСЂРѕР№РґРµРЅРЅС‹Рµ РєРІРёР·С‹.</p>
            </CardBody>
            <CardFooter>
              <Button>РџСЂРѕРґРѕР»Р¶РёС‚СЊ СѓСЂРѕРє</Button>
              <Button variant="ghost">РџРѕР·Р¶Рµ</Button>
            </CardFooter>
          </Card>
        </div>
      </section>
    </div>
  );
}
