import { describe, expect, it } from 'vitest';

import {
  consentDocumentVersion,
  CONSENT_DOCUMENTS,
  documentVersion,
  getLegalDocument,
  LEGAL_DOCUMENTS,
  LEGAL_SLUGS,
  type ConsentKey,
} from '@/lib/legal/documents';

/**
 * Тесты юридического слоя.
 *
 * Проверяем не «красоту текста», а то, что ломается незаметно и дорого стоит:
 * уникальность адресов документов, наличие версии (иначе журнал согласий
 * бесполезен), связность «тип согласия → документ» и стабильный формат версии.
 */

const VERSION_PATTERN = /^\d+\.\d+$/;

describe('юридические документы', () => {
  it('у каждого документа уникальный slug', () => {
    expect(new Set(LEGAL_SLUGS).size).toBe(LEGAL_SLUGS.length);
  });

  it('все документы имеют версию, дату и содержание', () => {
    for (const document of LEGAL_DOCUMENTS) {
      expect(document.version, document.slug).toMatch(VERSION_PATTERN);
      expect(document.effectiveDate, document.slug).toMatch(/^\d{2}\.\d{2}\.\d{4}$/);
      expect(document.blocks.length, document.slug).toBeGreaterThan(3);
      expect(document.summary.length, document.slug).toBeGreaterThan(20);
      // Хотя бы один заголовок: документ без структуры читать невозможно.
      expect(
        document.blocks.some((block) => block.kind === 'h'),
        document.slug,
      ).toBe(true);
    }
  });

  it('getLegalDocument находит документ и возвращает null на неизвестном', () => {
    expect(getLegalDocument('privacy')?.slug).toBe('privacy');
    expect(getLegalDocument('no-such-doc')).toBeNull();
  });

  it('documentVersion бросает на неизвестном документе, а не возвращает undefined', () => {
    expect(() => documentVersion('no-such-doc')).toThrowError(/Неизвестный юридический документ/);
    expect(documentVersion('offer')).toBe(getLegalDocument('offer')?.version);
  });
});

describe('связка согласий', () => {
  it('каждый тип согласия указывает на существующий документ', () => {
    for (const [consent, slug] of Object.entries(CONSENT_DOCUMENTS)) {
      expect(getLegalDocument(slug), consent).not.toBeNull();
    }
  });

  it('consentDocumentVersion отдаёт версию именно того документа', () => {
    expect(consentDocumentVersion('parental_child')).toBe(documentVersion('parental-consent'));
    expect(consentDocumentVersion('payment_terms')).toBe(documentVersion('offer'));
    expect(consentDocumentVersion('broker_connection')).toBe(documentVersion('broker-consent'));
  });

  it('все ключи согласий — валидные значения enum ConsentType', () => {
    const expected: ConsentKey[] = [
      'personal_data',
      'broker_connection',
      'broker_report',
      'parental_child',
      'payment_terms',
      'cookie',
    ];
    expect(Object.keys(CONSENT_DOCUMENTS).sort()).toEqual([...expected].sort());
  });

  it('редакция документов не пустая строка — версия попадёт в журнал', () => {
    for (const consent of Object.keys(CONSENT_DOCUMENTS) as ConsentKey[]) {
      const version = consentDocumentVersion(consent);
      expect(version.length).toBeGreaterThan(0);
      expect(version).toMatch(VERSION_PATTERN);
    }
  });
});
