import { CaseRecord, Vendor } from '../types.js';

export interface Storage {
  getVendors(): Vendor[];
  getVendorByGstin(gstin: string): Vendor | undefined;
  listCases(): CaseRecord[];
  getCaseById(id: string): CaseRecord | undefined;
  getCasesByGstin(gstin: string): CaseRecord[];
  saveCase(record: CaseRecord): void;
  updateCase(record: CaseRecord): void;
  resetCases(): void;
}
