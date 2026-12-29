export interface HealthResponse {
  status: 'ok';
  service: string;
  phase: number;
  model: string;
  geminiConfigured: boolean;
  timestamp: string;
}

export interface VendorSummary {
  name: string;
  gstin: string;
  bankAccountMasked: string | null;
  ifsc: string;
  email: string;
}

export interface SampleScenario {
  id: string;
  label: string;
  description: string;
  expectedBadge: string;
  invoiceFile: string;
  poFile: string;
}

export interface LineItem {
  description: string | null;
  quantity: number | null;
  unitPrice: number | null;
  amount: number | null;
}

export interface PublicExtractedDocument {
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

export interface PublicCaseRecord {
  id: string;
  invoice: PublicExtractedDocument;
  purchaseOrder: PublicExtractedDocument;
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
