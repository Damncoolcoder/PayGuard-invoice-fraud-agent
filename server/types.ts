export interface Vendor {
  name: string;
  gstin: string;
  bankAccount: string;
  ifsc: string;
  email: string;
}

export interface PublicVendor {
  name: string;
  gstin: string;
  bankAccountMasked: string | null;
  ifsc: string;
  email: string;
}

export interface LineItem {
  description: string | null;
  quantity: number | null;
  unitPrice: number | null;
  amount: number | null;
}

export interface ExtractedDocument {
  type: 'invoice' | 'purchase_order';
  vendorName: string | null;
  gstin: string | null;
  documentNumber: string | null;
  date: string | null;
  lineItems: LineItem[];
  subtotal: number | null;
  tax: number | null;
  total: number | null;
  bankAccount: string | null;
  ifsc: string | null;
}

export interface PublicExtractedDocument extends Omit<ExtractedDocument, 'bankAccount'> {
  bankAccount: string | null; // Masked to last 4 digits only
}

export type FlagSeverity = 'High' | 'Medium' | 'Needs review';
export type RiskLevel = 'High' | 'Needs review' | 'Medium' | 'Low';
export type CaseStatus = 'Pending' | 'Held' | 'Approved' | 'Rejected';

export interface Flag {
  code: 'R1' | 'R2' | 'R3' | 'R4' | 'R5' | 'R6' | 'R7' | 'R8';
  severity: FlagSeverity;
  evidence: string;
}

export interface AgentStep {
  tool: string;
  args: Record<string, unknown>;
  resultSummary: string;
}

export type TranslationLanguage = 'hi' | 'te';

export interface LocalizedAgentContent {
  explanation: string;
  recommendedAction: string;
  emailDraft: string;
}

export interface CaseRecord {
  id: string;
  invoice: ExtractedDocument;
  purchaseOrder: ExtractedDocument;
  rulesEvaluated: boolean;
  flags: Flag[];
  riskLevel: RiskLevel;
  agentSteps: AgentStep[];
  agentError: string | null;
  explanation: string | null;
  recommendedAction: string | null;
  emailDraft: string | null;
  translations?: Partial<Record<TranslationLanguage, LocalizedAgentContent>>;
  status: CaseStatus;
  decisionReason: string | null;
  createdAt: string;
}

export interface PublicCaseRecord extends Omit<CaseRecord, 'invoice' | 'purchaseOrder'> {
  invoice: PublicExtractedDocument;
  purchaseOrder: PublicExtractedDocument;
}

export function maskBankAccount(account: string | null | undefined): string | null {
  if (!account) return null;
  const cleaned = account.replace(/\s+/g, '');
  if (cleaned.length <= 4) {
    return `••••${cleaned}`;
  }
  return `••••${cleaned.slice(-4)}`;
}

export function toPublicVendor(vendor: Vendor): PublicVendor {
  return {
    name: vendor.name,
    gstin: vendor.gstin,
    bankAccountMasked: maskBankAccount(vendor.bankAccount),
    ifsc: vendor.ifsc,
    email: vendor.email,
  };
}

export function toPublicDocument(doc: ExtractedDocument): PublicExtractedDocument {
  return {
    ...doc,
    bankAccount: maskBankAccount(doc.bankAccount),
  };
}

export function toPublicCase(record: CaseRecord): PublicCaseRecord {
  return {
    ...record,
    invoice: toPublicDocument(record.invoice),
    purchaseOrder: toPublicDocument(record.purchaseOrder),
  };
}
