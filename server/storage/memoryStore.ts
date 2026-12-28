import { CaseRecord, Vendor } from '../types.js';
import { Storage } from './store.js';

export const SEEDED_VENDORS: Vendor[] = [
  {
    name: 'ABC Traders',
    gstin: '36ABCDE1234F1Z5',
    bankAccount: '000011111234',
    ifsc: 'DEMO0001234',
    email: 'accounts@abctraders.example',
  },
];

export class MemoryStore implements Storage {
  private vendors: Vendor[];
  private cases: CaseRecord[] = [];

  constructor(initialVendors: Vendor[] = SEEDED_VENDORS) {
    this.vendors = initialVendors.map((v) => ({ ...v }));
  }

  getVendors(): Vendor[] {
    return this.vendors.map((v) => ({ ...v }));
  }

  getVendorByGstin(gstin: string): Vendor | undefined {
    const normalized = gstin.trim().toUpperCase();
    const found = this.vendors.find((v) => v.gstin.trim().toUpperCase() === normalized);
    return found ? { ...found } : undefined;
  }

  listCases(): CaseRecord[] {
    return [...this.cases].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  getCaseById(id: string): CaseRecord | undefined {
    return this.cases.find((c) => c.id === id);
  }

  getCasesByGstin(gstin: string): CaseRecord[] {
    const normalized = gstin.trim().toUpperCase();
    return this.cases.filter(
      (c) => (c.invoice.gstin || '').trim().toUpperCase() === normalized
    );
  }

  saveCase(record: CaseRecord): void {
    this.cases.push(record);
  }

  updateCase(record: CaseRecord): void {
    const idx = this.cases.findIndex((c) => c.id === record.id);
    if (idx !== -1) {
      this.cases[idx] = record;
    }
  }

  resetCases(): void {
    this.cases = [];
  }
}

export const store: Storage = new MemoryStore();
