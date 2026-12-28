import { describe, expect, it } from 'vitest';
import {
  AgentExecutionError,
  AgentGenerateFn,
  executeAgentTool,
  MAX_AGENT_TOOL_CALLS,
  runInvestigationAgent,
} from '../services/agent.js';
import { MemoryStore } from '../storage/memoryStore.js';
import { CaseRecord } from '../types.js';

function seedInv102Case(store: MemoryStore): CaseRecord {
  const record: CaseRecord = {
    id: 'case-inv-102',
    invoice: {
      type: 'invoice',
      vendorName: 'ABC Traders',
      gstin: '36ABCDE1234F1Z5',
      documentNumber: 'INV-102',
      date: '2026-12-27',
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
      bankAccount: '000022229876',
      ifsc: 'DEMO0001234',
    },
    purchaseOrder: {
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
    },
    rulesEvaluated: true,
    flags: [
      {
        code: 'R2',
        severity: 'High',
        evidence:
          'Payment details changed for ABC Traders: bank account ••••9876 does not match saved vendor record ••••1234.',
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
  };
  store.saveCase(record);
  return record;
}

describe('PayGuard Read-Only Investigation Agent', () => {
  it('all three read-only tools return masked bank accounts only (never full digits)', () => {
    const store = new MemoryStore();
    const seeded = seedInv102Case(store);

    const vendorOut = executeAgentTool('get_vendor_record', { gstin: '36ABCDE1234F1Z5' }, store);
    const vendorJson = JSON.stringify(vendorOut.payload);
    expect(vendorJson).toContain('••••1234');
    expect(vendorJson).not.toContain('000011111234');

    const historyOut = executeAgentTool('get_invoice_history', { gstin: '36ABCDE1234F1Z5' }, store);
    const historyJson = JSON.stringify(historyOut.payload);
    expect(historyJson).toContain('••••9876');
    expect(historyJson).not.toContain('000022229876');

    const rulesOut = executeAgentTool('get_rule_results', { caseId: seeded.id }, store);
    const rulesJson = JSON.stringify(rulesOut.payload);
    expect(rulesJson).toContain('••••9876');
    expect(rulesJson).toContain('••••1234');
    expect(rulesJson).not.toContain('000022229876');
    expect(rulesJson).not.toContain('000011111234');
  });

  it('caps tool execution at MAX_AGENT_TOOL_CALLS (5) and never modifies flags, riskLevel, or status', async () => {
    const store = new MemoryStore();
    const seeded = seedInv102Case(store);

    let turn = 0;
    const stubGenerate: AgentGenerateFn = async ({ withTools }) => {
      turn += 1;
      if (withTools) {
        return {
          candidateContent: { role: 'model', parts: [{ text: `calling tool ${turn}` }] },
          functionCalls: [
            { id: `call-${turn}`, name: 'get_rule_results', args: { caseId: seeded.id } },
          ],
        };
      }
      return {
        text: JSON.stringify({
          explanation: 'Rule R2 flagged a changed bank account (••••9876 vs ••••1234).',
          recommendedAction: 'Keep invoice Held and call ABC Traders on their phone number on file.',
          emailDraft:
            'Subject: Verification needed for INV-102\n\nPlease confirm your bank details via callback on our phone number already on file.',
        }),
      };
    };

    const result = await runInvestigationAgent(seeded.id, store, stubGenerate);
    expect(result.agentSteps).toHaveLength(MAX_AGENT_TOOL_CALLS);
    expect(result.explanation).toContain('R2');

    // Verify stored rule results remain completely untouched
    const storedAfter = store.getCaseById(seeded.id)!;
    expect(storedAfter.flags).toEqual(seeded.flags);
    expect(storedAfter.riskLevel).toBe('High');
    expect(storedAfter.status).toBe('Held');
  });

  it('preserves partial real steps and rule results when the agent fails', async () => {
    const store = new MemoryStore();
    const seeded = seedInv102Case(store);

    let calls = 0;
    const failingGenerate: AgentGenerateFn = async () => {
      calls += 1;
      if (calls === 1) {
        return {
          candidateContent: { role: 'model', parts: [] },
          functionCalls: [{ id: 'c1', name: 'get_vendor_record', args: { gstin: '36ABCDE1234F1Z5' } }],
        };
      }
      throw new Error('Upstream Gemini quota exhausted');
    };

    let caught: unknown;
    try {
      await runInvestigationAgent(seeded.id, store, failingGenerate);
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(AgentExecutionError);
    const agentErr = caught as AgentExecutionError;
    expect(agentErr.message).toMatch(/Upstream Gemini quota exhausted/);
    expect(agentErr.agentSteps).toHaveLength(1);
    expect(agentErr.agentSteps[0].tool).toBe('get_vendor_record');

    // Stored rule results still intact
    const storedAfter = store.getCaseById(seeded.id)!;
    expect(storedAfter.flags).toHaveLength(1);
    expect(storedAfter.riskLevel).toBe('High');
    expect(storedAfter.status).toBe('Held');
  });
});
