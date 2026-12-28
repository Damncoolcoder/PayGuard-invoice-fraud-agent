import { describe, expect, it } from 'vitest';
import { MemoryStore } from '../storage/memoryStore.js';
import { CaseRecord, ExtractedDocument } from '../types.js';
import { evaluateRules } from '../services/rules.js';

function makePo(overrides: Partial<ExtractedDocument> = {}): ExtractedDocument {
  return {
    type: 'purchase_order',
    vendorName: 'ABC Traders',
    gstin: '36ABCDE1234F1Z5',
    documentNumber: 'PO-101',
    date: '2026-12-20',
    lineItems: [
      {
        description: 'Ergonomic Office Chairs',
        quantity: 10,
        unitPrice: 2500,
        amount: 25000,
      },
    ],
    subtotal: 25000,
    tax: 4500,
    total: 29500,
    bankAccount: '000011111234',
    ifsc: 'DEMO0001234',
    ...overrides,
  };
}

function makeInvoice(overrides: Partial<ExtractedDocument> = {}): ExtractedDocument {
  return {
    type: 'invoice',
    vendorName: 'ABC Traders',
    gstin: '36ABCDE1234F1Z5',
    documentNumber: 'INV-101',
    date: '2026-12-26',
    lineItems: [
      {
        description: 'Ergonomic Office Chairs',
        quantity: 10,
        unitPrice: 2500,
        amount: 25000,
      },
    ],
    subtotal: 25000,
    tax: 4500,
    total: 29500,
    bankAccount: '000011111234',
    ifsc: 'DEMO0001234',
    ...overrides,
  };
}

function makeExistingCase(invoice: ExtractedDocument, id = 'case-prev-1'): CaseRecord {
  return {
    id,
    invoice,
    purchaseOrder: makePo(),
    rulesEvaluated: true,
    flags: [],
    riskLevel: 'Low',
    agentSteps: [],
    agentError: null,
    explanation: null,
    recommendedAction: null,
    emailDraft: null,
    status: 'Pending',
    decisionReason: null,
    createdAt: '2026-12-28T00:00:00.000Z',
  };
}

describe('PayGuard Fraud & Error Rules (R1–R8)', () => {
  it('passes cleanly with Low risk and Pending status when invoice matches PO and vendor record', () => {
    const store = new MemoryStore();
    const result = evaluateRules({
      invoice: makeInvoice(),
      purchaseOrder: makePo(),
      existingCases: [],
      findVendorByGstin: (g) => store.getVendorByGstin(g),
    });

    expect(result.flags).toHaveLength(0);
    expect(result.riskLevel).toBe('Low');
    expect(result.status).toBe('Pending');
  });

  it('R1 (High): flags duplicate invoice ignoring case, spaces, hyphens, and slashes, and sets Held', () => {
    const store = new MemoryStore();
    const prior = makeExistingCase(makeInvoice({ documentNumber: 'INV-101' }));

    for (const variant of ['INV-101', 'inv-101', 'inv 101', 'INV/101', ' inv / 101 ']) {
      const result = evaluateRules({
        invoice: makeInvoice({ documentNumber: variant }),
        purchaseOrder: makePo(),
        existingCases: [prior],
        findVendorByGstin: (g) => store.getVendorByGstin(g),
      });

      expect(result.flags.map((f) => f.code)).toContain('R1');
      expect(result.flags.find((f) => f.code === 'R1')?.severity).toBe('High');
      expect(result.riskLevel).toBe('High');
      expect(result.status).toBe('Held');
    }
  });

  it('R2 (High): flags changed bank account (000022229876 vs saved 000011111234) and masks digits in evidence', () => {
    const store = new MemoryStore();
    const result = evaluateRules({
      invoice: makeInvoice({ documentNumber: 'INV-102', bankAccount: '000022229876' }),
      purchaseOrder: makePo(),
      existingCases: [],
      findVendorByGstin: (g) => store.getVendorByGstin(g),
    });

    expect(result.flags.map((f) => f.code)).toEqual(['R2']);
    expect(result.riskLevel).toBe('High');
    expect(result.status).toBe('Held');
    expect(result.flags[0].evidence).toContain('••••9876');
    expect(result.flags[0].evidence).toContain('••••1234');
    expect(result.flags[0].evidence).not.toContain('000022229876');
    expect(result.flags[0].evidence).not.toContain('000011111234');
  });

  it('R2 (High): catches two DIFFERENT full bank accounts that share the SAME last 4 digits', () => {
    const store = new MemoryStore();
    // Saved vendor account is 000011111234; attacker uses 999988881234 (same last 4 digits: 1234!)
    const result = evaluateRules({
      invoice: makeInvoice({ documentNumber: 'INV-SAME-LAST4', bankAccount: '999988881234' }),
      purchaseOrder: makePo(),
      existingCases: [],
      findVendorByGstin: (g) => store.getVendorByGstin(g),
    });

    expect(result.flags.map((f) => f.code)).toEqual(['R2']);
    expect(result.riskLevel).toBe('High');
    expect(result.status).toBe('Held');
    expect(result.flags[0].evidence).toContain('••••1234');
    expect(result.flags[0].evidence).not.toContain('999988881234');
    expect(result.flags[0].evidence).not.toContain('000011111234');
  });

  it('R2 (High): flags changed IFSC code against saved vendor record', () => {
    const store = new MemoryStore();
    const result = evaluateRules({
      invoice: makeInvoice({ documentNumber: 'INV-IFSC', ifsc: 'FAKE0009999' }),
      purchaseOrder: makePo(),
      existingCases: [],
      findVendorByGstin: (g) => store.getVendorByGstin(g),
    });

    expect(result.flags.map((f) => f.code)).toEqual(['R2']);
    expect(result.riskLevel).toBe('High');
    expect(result.status).toBe('Held');
  });

  it('R3 (Medium): flags unit price above PO (Rs 2,800 vs Rs 2,500) and quantity above PO', () => {
    const store = new MemoryStore();

    const higherPrice = evaluateRules({
      invoice: makeInvoice({
        documentNumber: 'INV-103',
        lineItems: [
          {
            description: 'Ergonomic Office Chairs',
            quantity: 10,
            unitPrice: 2800,
            amount: 28000,
          },
        ],
        subtotal: 28000,
        tax: 5040,
        total: 33040,
      }),
      purchaseOrder: makePo(),
      existingCases: [],
      findVendorByGstin: (g) => store.getVendorByGstin(g),
    });

    expect(higherPrice.flags.map((f) => f.code)).toEqual(['R3']);
    expect(higherPrice.riskLevel).toBe('Medium');
    expect(higherPrice.status).toBe('Pending');

    const higherQty = evaluateRules({
      invoice: makeInvoice({
        documentNumber: 'INV-QTY',
        lineItems: [
          {
            description: 'Ergonomic Office Chairs',
            quantity: 12,
            unitPrice: 2500,
            amount: 30000,
          },
        ],
        subtotal: 30000,
        tax: 5400,
        total: 35400,
      }),
      purchaseOrder: makePo(),
      existingCases: [],
      findVendorByGstin: (g) => store.getVendorByGstin(g),
    });

    expect(higherQty.flags.map((f) => f.code)).toEqual(['R3']);
    expect(higherQty.riskLevel).toBe('Medium');
  });

  it('R4 (Medium): flags total mismatch beyond Rs 1, and allows rounding within Rs 1', () => {
    const store = new MemoryStore();

    const withinTolerance = evaluateRules({
      invoice: makeInvoice({ documentNumber: 'INV-ROUND', total: 29500.75 }),
      purchaseOrder: makePo(),
      existingCases: [],
      findVendorByGstin: (g) => store.getVendorByGstin(g),
    });
    expect(withinTolerance.flags).toHaveLength(0);
    expect(withinTolerance.riskLevel).toBe('Low');

    const mismatch = evaluateRules({
      invoice: makeInvoice({ documentNumber: 'INV-MATH', total: 29505 }),
      purchaseOrder: makePo(),
      existingCases: [],
      findVendorByGstin: (g) => store.getVendorByGstin(g),
    });
    expect(mismatch.flags.map((f) => f.code)).toEqual(['R4']);
    expect(mismatch.riskLevel).toBe('Medium');
  });

  it('R5 (Medium): flags invalid GSTIN format', () => {
    const store = new MemoryStore();
    const result = evaluateRules({
      invoice: makeInvoice({ documentNumber: 'INV-GST', gstin: 'INVALID-GSTIN' }),
      purchaseOrder: makePo(),
      existingCases: [],
      findVendorByGstin: (g) => store.getVendorByGstin(g),
    });

    // Invalid GSTIN also is not in saved vendor records -> R5 + R6 (2 Medium -> Medium)
    expect(result.flags.map((f) => f.code)).toContain('R5');
    expect(result.flags.map((f) => f.code)).toContain('R6');
    expect(result.riskLevel).toBe('Medium');
  });

  it('R6 (Medium): flags unknown vendor with valid GSTIN format', () => {
    const store = new MemoryStore();
    const result = evaluateRules({
      invoice: makeInvoice({ documentNumber: 'INV-NEW', gstin: '27ZZZZZ9999K1Z8' }),
      purchaseOrder: makePo(),
      existingCases: [],
      findVendorByGstin: (g) => store.getVendorByGstin(g),
    });

    expect(result.flags.map((f) => f.code)).toEqual(['R6']);
    expect(result.riskLevel).toBe('Medium');
  });

  it('R7 (Medium): flags invoice line item not present on the PO', () => {
    const store = new MemoryStore();
    const result = evaluateRules({
      invoice: makeInvoice({
        documentNumber: 'INV-EXTRA',
        lineItems: [
          {
            description: 'Ergonomic Office Chairs',
            quantity: 10,
            unitPrice: 2500,
            amount: 25000,
          },
          {
            description: 'Executive Conference Table',
            quantity: 1,
            unitPrice: 10000,
            amount: 10000,
          },
        ],
        subtotal: 35000,
        tax: 6300,
        total: 41300,
      }),
      purchaseOrder: makePo(),
      existingCases: [],
      findVendorByGstin: (g) => store.getVendorByGstin(g),
    });

    expect(result.flags.map((f) => f.code)).toEqual(['R7']);
    expect(result.riskLevel).toBe('Medium');
  });

  it('R8 (Needs review): flags missing required fields and never treats null as a pass', () => {
    const store = new MemoryStore();
    const result = evaluateRules({
      invoice: makeInvoice({ documentNumber: 'INV-NULL', bankAccount: null }),
      purchaseOrder: makePo(),
      existingCases: [],
      findVendorByGstin: (g) => store.getVendorByGstin(g),
    });

    expect(result.flags.map((f) => f.code)).toEqual(['R8']);
    expect(result.riskLevel).toBe('Needs review');
    expect(result.status).toBe('Pending');
  });

  it('enforces exact risk precedence: 3+ Medium => High (Held), and R8 beats 1-2 Medium', () => {
    const store = new MemoryStore();

    // 3 Medium flags (R5 invalid GSTIN + R6 unknown vendor + R4 math mismatch) + R8 missing IFSC => High!
    const threeMediumAndR8 = evaluateRules({
      invoice: makeInvoice({
        documentNumber: 'INV-3MED',
        gstin: 'BAD123',
        total: 31000,
        ifsc: null,
      }),
      purchaseOrder: makePo(),
      existingCases: [],
      findVendorByGstin: (g) => store.getVendorByGstin(g),
    });
    expect(threeMediumAndR8.flags.map((f) => f.code)).toEqual(['R4', 'R5', 'R6', 'R8']);
    expect(threeMediumAndR8.riskLevel).toBe('High');
    expect(threeMediumAndR8.status).toBe('Held');

    // 1 Medium flag (R6 unknown vendor) + R8 missing bankAccount => Needs review (R8 before Medium)
    const oneMediumAndR8 = evaluateRules({
      invoice: makeInvoice({
        documentNumber: 'INV-MED-R8',
        gstin: '27ZZZZZ9999K1Z8',
        bankAccount: null,
      }),
      purchaseOrder: makePo(),
      existingCases: [],
      findVendorByGstin: (g) => store.getVendorByGstin(g),
    });
    expect(oneMediumAndR8.flags.map((f) => f.code)).toEqual(['R6', 'R8']);
    expect(oneMediumAndR8.riskLevel).toBe('Needs review');
    expect(oneMediumAndR8.status).toBe('Pending');
  });
});
