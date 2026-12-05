import { Prisma, PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

/**
 * Демо-данные для локальной разработки.
 *   npm run db:seed
 *
 * Пароли детей и родителей — только для dev, в проде учётки создаются иначе.
 */
const prisma = new PrismaClient();

const PARENT_EMAIL = process.env.SEED_PARENT_EMAIL ?? 'parent@example.com';
const CHILD_EMAIL = process.env.SEED_CHILD_EMAIL ?? 'child@example.com';
const PASSWORD = process.env.SEED_PASSWORD ?? 'Password123!';

function dec(v: string | number): Prisma.Decimal {
  return new Prisma.Decimal(v);
}

async function main() {
  const passwordHash = await bcrypt.hash(PASSWORD, 12);

  const parent = await prisma.user.upsert({
    where: { email: PARENT_EMAIL },
    update: {},
    create: {
      email: PARENT_EMAIL,
      name: 'Тестовый родитель',
      passwordHash,
      role: 'parent',
    },
  });

  await prisma.user.upsert({
    where: { email: CHILD_EMAIL },
    update: { parentId: parent.id },
    create: {
      email: CHILD_EMAIL,
      name: 'Тестовый ребёнок',
      passwordHash,
      role: 'child',
      parentId: parent.id,
    },
  });

  const portfolio = await prisma.portfolio.upsert({
    where: { userId_name: { userId: parent.id, name: 'Основной' } },
    update: {},
    create: {
      userId: parent.id,
      name: 'Основной',
      baseCurrency: 'RUB',
      isDefault: true,
    },
  });

  // --- Акции ---------------------------------------------------------------
  const stock = await prisma.asset.upsert({
    where: { id: 'seed-asset-sber' },
    update: {},
    create: {
      id: 'seed-asset-sber',
      portfolioId: portfolio.id,
      type: 'stock',
      subtype: 'blue_chip',
      name: 'Сбербанк, ао',
      ticker: 'SBER',
      currency: 'RUB',
      quantity: dec('100'),
      unit: 'pcs',
      openedAt: new Date('2024-03-12T00:00:00.000Z'),
      status: 'open',
      metadata: { isin: 'RU0009029540', costBasis: '25000.00' },
    },
  });

  await prisma.valuation.createMany({
    skipDuplicates: true,
    data: [
      { assetId: stock.id, date: new Date('2024-03-12'), price: dec('250'), value: dec('25000'), source: 'manual' },
      { assetId: stock.id, date: new Date('2025-06-30'), price: dec('318.5'), value: dec('31850'), source: 'broker' },
    ],
  });

  await prisma.cashflow.createMany({
    skipDuplicates: true,
    data: [
      {
        assetId: stock.id,
        type: 'dividend',
        amount: dec('1300.00'),
        currency: 'RUB',
        dateExpected: new Date('2025-07-15'),
        dateActual: new Date('2025-07-16'),
        status: 'received',
        recurrence: 'annual',
      },
      {
        assetId: stock.id,
        type: 'dividend',
        amount: dec('1400.00'),
        currency: 'RUB',
        dateExpected: new Date('2026-07-15'),
        status: 'planned',
        recurrence: 'annual',
      },
    ],
  });

  // --- Облигация -----------------------------------------------------------
  const bond = await prisma.asset.upsert({
    where: { id: 'seed-asset-ofz' },
    update: {},
    create: {
      id: 'seed-asset-ofz',
      portfolioId: portfolio.id,
      type: 'bond',
      subtype: 'ofz',
      name: 'ОФЗ 26238',
      ticker: 'SU26238RMFS4',
      currency: 'RUB',
      quantity: dec('50'),
      unit: 'pcs',
      openedAt: new Date('2024-09-01T00:00:00.000Z'),
      status: 'open',
      metadata: { couponRate: '7.1', nominal: '1000', maturity: '2041-05-15' },
    },
  });

  await prisma.valuation.createMany({
    skipDuplicates: true,
    data: [
      { assetId: bond.id, date: new Date('2024-09-01'), price: dec('935'), value: dec('46750'), source: 'manual' },
      { assetId: bond.id, date: new Date('2025-06-30'), price: dec('1012'), value: dec('50600'), source: 'broker' },
    ],
  });

  await prisma.cashflow.createMany({
    skipDuplicates: true,
    data: [
      {
        assetId: bond.id,
        type: 'coupon',
        amount: dec('1775.00'),
        currency: 'RUB',
        dateExpected: new Date('2025-12-10'),
        status: 'expected',
        recurrence: 'semiannual',
      },
    ],
  });

  // --- Вклад ---------------------------------------------------------------
  const deposit = await prisma.asset.upsert({
    where: { id: 'seed-asset-deposit' },
    update: {},
    create: {
      id: 'seed-asset-deposit',
      portfolioId: portfolio.id,
      type: 'deposit',
      name: 'Накопительный счёт',
      currency: 'RUB',
      quantity: dec('1'),
      unit: 'pcs',
      openedAt: new Date('2025-01-10T00:00:00.000Z'),
      status: 'open',
      metadata: { bank: 'example-bank', rate: '16.5', capitalisation: 'monthly' },
    },
  });

  await prisma.valuation.createMany({
    skipDuplicates: true,
    data: [{ assetId: deposit.id, date: new Date('2025-06-30'), price: dec('200000'), value: dec('200000'), source: 'manual' }],
  });

  console.log(`Seed готов. Вход: ${PARENT_EMAIL} / ${PASSWORD} (parent), ${CHILD_EMAIL} (child)`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
