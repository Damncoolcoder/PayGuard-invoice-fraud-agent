import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import { createApp } from '../index.js';
import { store } from '../storage/memoryStore.js';
import { CaseRecord } from '../types.js';

function seedTranslatedCase(): CaseRecord {
  const record: CaseRecord = {
    id: 'case-translate-1',
    invoice: {
      type: 'invoice',
      vendorName: 'ABC Traders',
      gstin: '36ABCDE1234F1Z5',
      documentNumber: 'INV-102',
      date: '2026-12-27',
      lineItems: [{ description: 'Office Chairs', quantity: 10, unitPrice: 2500, amount: 25000 }],
      subtotal: 25000,
      tax: 4500,
      total: 29500,
      bankAccount: '000022229876',
      ifsc: 'DEMO0001234',
    },
    purchaseOrder: {
      type: 'purchase_order',
      vendorName: 'ABC Traders',
      gstin: '36ABCDE1234F1Z5',
      documentNumber: 'PO-101',
      date: '2026-12-20',
      lineItems: [{ description: 'Office Chairs', quantity: 10, unitPrice: 2500, amount: 25000 }],
      subtotal: 25000,
      tax: 4500,
      total: 29500,
      bankAccount: '000011111234',
      ifsc: 'DEMO0001234',
    },
    rulesEvaluated: true,
    flags: [{ code: 'R2', severity: 'High', evidence: 'Bank account ••••9876 differs from ••••1234.' }],
    riskLevel: 'High',
    agentSteps: [],
    agentError: null,
    explanation: 'Bank account changed.',
    recommendedAction: 'Hold and call phone on file.',
    emailDraft: 'Subject: Verify INV-102',
    translations: {
      te: {
        explanation: 'బ్యాంక్ ఖాతా మారింది (••••9876 vs ••••1234).',
        recommendedAction: 'చెల్లింపును నిలిపివేయండి.',
        emailDraft: 'Subject: INV-102 ధృవీకరణ',
      },
    },
    status: 'Held',
    decisionReason: null,
    createdAt: '2026-12-29T17:00:00.000Z',
  };
  store.saveCase(record);
  return record;
}

describe('POST /api/cases/:id/translate', () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const app = createApp();
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  beforeEach(() => {
    store.resetCases();
  });

  it('rejects unsupported language codes with 400 and unknown cases with 404', async () => {
    const c = seedTranslatedCase();

    const badLang = await fetch(`${baseUrl}/api/cases/${c.id}/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'fr' }),
    });
    expect(badLang.status).toBe(400);

    const missingCase = await fetch(`${baseUrl}/api/cases/non-existent/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'hi' }),
    });
    expect(missingCase.status).toBe(404);
  });

  it('returns cached Telugu translation without modifying flags, riskLevel, or status', async () => {
    const c = seedTranslatedCase();
    const res = await fetch(`${baseUrl}/api/cases/${c.id}/translate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'te' }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      language: string;
      cached: boolean;
      translation: { explanation: string };
    };
    expect(body.language).toBe('te');
    expect(body.cached).toBe(true);
    expect(body.translation.explanation).toContain('••••9876');
    expect(store.getCaseById(c.id)?.riskLevel).toBe('High');
    expect(store.getCaseById(c.id)?.status).toBe('Held');
  });
});
