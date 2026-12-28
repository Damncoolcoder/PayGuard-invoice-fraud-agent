import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Server } from 'node:http';
import { createApp } from '../index.js';
import { store } from '../storage/memoryStore.js';
import { CaseRecord } from '../types.js';

function seedCase(overrides: Partial<CaseRecord> = {}): CaseRecord {
  const record: CaseRecord = {
    id: 'case-decision-test',
    invoice: {
      type: 'invoice',
      vendorName: 'ABC Traders',
      gstin: '36ABCDE1234F1Z5',
      documentNumber: 'INV-900',
      date: '2026-12-28',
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
    flags: [
      {
        code: 'R2',
        severity: 'High',
        evidence: 'Payment details changed for ABC Traders: bank account ••••9876 differs from ••••1234.',
      },
    ],
    riskLevel: 'High',
    agentSteps: [],
    agentError: null,
    explanation: null,
    recommendedAction: null,
    emailDraft: null,
    status: 'Held',
    decisionReason: null,
    createdAt: '2026-12-28T09:00:00.000Z',
    ...overrides,
  };
  store.saveCase(record);
  return record;
}

describe('POST /api/cases/:id/decision server enforcement', () => {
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

  it('rejects approving a High-risk case when reason is missing or blank', async () => {
    const c = seedCase({ id: 'high-1', riskLevel: 'High', status: 'Held' });

    const res = await fetch(`${baseUrl}/api/cases/${c.id}/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'Approved', reason: '   ' }),
    });

    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toMatch(/typed reason/i);
    expect(store.getCaseById(c.id)?.status).toBe('Held');
  });

  it('allows approving a High-risk case when a typed reason is provided and masks bank account', async () => {
    const c = seedCase({ id: 'high-2', riskLevel: 'High', status: 'Held' });

    const res = await fetch(`${baseUrl}/api/cases/${c.id}/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        decision: 'Approved',
        reason: 'Verified via callback to phone number already on file.',
      }),
    });

    expect(res.status).toBe(200);
    const body = (await res.json()) as { case: { status: string; decisionReason: string; invoice: { bankAccount: string } } };
    expect(body.case.status).toBe('Approved');
    expect(body.case.decisionReason).toBe('Verified via callback to phone number already on file.');
    expect(body.case.invoice.bankAccount).toBe('••••9876');
  });

  it('records Held and Rejected decisions and persists them to GET /api/cases', async () => {
    const c1 = seedCase({ id: 'low-1', riskLevel: 'Low', status: 'Pending', flags: [] });
    const c2 = seedCase({ id: 'med-1', riskLevel: 'Medium', status: 'Pending' });

    const holdRes = await fetch(`${baseUrl}/api/cases/${c1.id}/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'Held', reason: 'Waiting for warehouse GRN.' }),
    });
    expect(holdRes.status).toBe(200);

    const rejectRes = await fetch(`${baseUrl}/api/cases/${c2.id}/decision`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision: 'Rejected', reason: 'Price exceeds approved PO.' }),
    });
    expect(rejectRes.status).toBe(200);

    const listRes = await fetch(`${baseUrl}/api/cases`);
    const listBody = (await listRes.json()) as { cases: Array<{ id: string; status: string }> };
    expect(listBody.cases.find((x) => x.id === 'low-1')?.status).toBe('Held');
    expect(listBody.cases.find((x) => x.id === 'med-1')?.status).toBe('Rejected');
  });
});
