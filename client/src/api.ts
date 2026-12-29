import {
  CaseStatus,
  HealthResponse,
  LocalizedAgentContent,
  PublicCaseRecord,
  TranslationLanguage,
  VendorSummary,
} from './types';

async function handleJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message =
      typeof data?.error === 'string'
        ? data.error
        : `Request failed with status ${res.status}`;
    throw new Error(message);
  }
  return data as T;
}

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch('/api/health');
  return handleJson<HealthResponse>(res);
}

export async function fetchVendors(): Promise<VendorSummary[]> {
  const res = await fetch('/api/vendors');
  const data = await handleJson<{ vendors: VendorSummary[] }>(res);
  return data.vendors;
}

export async function fetchCases(): Promise<PublicCaseRecord[]> {
  const res = await fetch('/api/cases');
  const data = await handleJson<{ cases: PublicCaseRecord[] }>(res);
  return data.cases;
}

export async function fetchCaseById(id: string): Promise<PublicCaseRecord> {
  const res = await fetch(`/api/cases/${encodeURIComponent(id)}`);
  const data = await handleJson<{ case: PublicCaseRecord }>(res);
  return data.case;
}

export async function fetchSampleFile(filename: string): Promise<File> {
  const res = await fetch(`/samples/${encodeURIComponent(filename)}`);
  if (!res.ok) {
    throw new Error(`Could not load sample PDF (${filename}).`);
  }
  const blob = await res.blob();
  return new File([blob], filename, { type: 'application/pdf' });
}

export async function submitCase(invoice: File, purchaseOrder: File): Promise<PublicCaseRecord> {
  const form = new FormData();
  form.append('invoice', invoice);
  form.append('purchaseOrder', purchaseOrder);
  const res = await fetch('/api/cases', {
    method: 'POST',
    body: form,
  });
  const data = await handleJson<{ case: PublicCaseRecord }>(res);
  return data.case;
}

export async function recordDecision(
  id: string,
  decision: Exclude<CaseStatus, 'Pending'>,
  reason?: string
): Promise<PublicCaseRecord> {
  const res = await fetch(`/api/cases/${encodeURIComponent(id)}/decision`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      decision,
      reason: reason?.trim() ? reason.trim() : undefined,
    }),
  });
  const data = await handleJson<{ case: PublicCaseRecord }>(res);
  return data.case;
}

export async function translateCaseAgent(
  id: string,
  language: TranslationLanguage
): Promise<LocalizedAgentContent> {
  const res = await fetch(`/api/cases/${encodeURIComponent(id)}/translate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ language }),
  });
  const data = await handleJson<{ translation: LocalizedAgentContent }>(res);
  return data.translation;
}

export async function resetCases(): Promise<void> {
  const res = await fetch('/api/reset', { method: 'POST' });
  await handleJson<{ status: string }>(res);
}
