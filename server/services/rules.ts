import {
  CaseRecord,
  CaseStatus,
  ExtractedDocument,
  Flag,
  LineItem,
  maskBankAccount,
  RiskLevel,
  Vendor,
} from '../types.js';

export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export interface RulesEvaluationInput {
  invoice: ExtractedDocument;
  purchaseOrder: ExtractedDocument;
  existingCases: CaseRecord[];
  findVendorByGstin: (gstin: string) => Vendor | undefined;
}

export interface RulesEvaluationResult {
  flags: Flag[];
  riskLevel: RiskLevel;
  status: CaseStatus;
}

export function normalizeInvoiceNumber(value: string): string {
  return value.toUpperCase().replace(/[\s\-\/]+/g, '');
}

export function normalizeGstin(value: string): string {
  return value.trim().toUpperCase();
}

function normalizeAccountValue(value: string): string {
  return value.replace(/\s+/g, '').toUpperCase();
}

function normalizeItemDescription(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function singularizePhrase(normalized: string): string {
  return normalized
    .split(' ')
    .map((word) => (word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word))
    .join(' ');
}

function findMatchingPoItem(invItem: LineItem, poItems: LineItem[]): LineItem | undefined {
  if (!invItem.description) return undefined;
  const invNorm = normalizeItemDescription(invItem.description);
  const invSing = singularizePhrase(invNorm);

  // 1. Exact normalized match
  const exact = poItems.find(
    (po) => po.description && normalizeItemDescription(po.description) === invNorm
  );
  if (exact) return exact;

  // 2. Simple singular/plural match (e.g. "Office Chair" vs "Office Chairs")
  return poItems.find(
    (po) => po.description && singularizePhrase(normalizeItemDescription(po.description)) === invSing
  );
}

function collectMissingRequiredFields(
  invoice: ExtractedDocument,
  purchaseOrder: ExtractedDocument
): string[] {
  const missing: string[] = [];

  if (!invoice.vendorName) missing.push('invoice.vendorName');
  if (!invoice.gstin) missing.push('invoice.gstin');
  if (!invoice.documentNumber) missing.push('invoice.documentNumber');
  if (!invoice.date) missing.push('invoice.date');
  if (invoice.tax === null) missing.push('invoice.tax');
  if (invoice.total === null) missing.push('invoice.total');
  if (!invoice.bankAccount) missing.push('invoice.bankAccount');
  if (!invoice.ifsc) missing.push('invoice.ifsc');

  if (!invoice.lineItems || invoice.lineItems.length === 0) {
    missing.push('invoice.lineItems');
  } else {
    invoice.lineItems.forEach((item, idx) => {
      if (!item.description) missing.push(`invoice.lineItems[${idx}].description`);
      if (item.quantity === null) missing.push(`invoice.lineItems[${idx}].quantity`);
      if (item.unitPrice === null) missing.push(`invoice.lineItems[${idx}].unitPrice`);
      if (item.amount === null) missing.push(`invoice.lineItems[${idx}].amount`);
    });
  }

  if (!purchaseOrder.documentNumber) missing.push('purchaseOrder.documentNumber');
  if (purchaseOrder.total === null) missing.push('purchaseOrder.total');

  if (!purchaseOrder.lineItems || purchaseOrder.lineItems.length === 0) {
    missing.push('purchaseOrder.lineItems');
  } else {
    purchaseOrder.lineItems.forEach((item, idx) => {
      if (!item.description) missing.push(`purchaseOrder.lineItems[${idx}].description`);
      if (item.quantity === null) missing.push(`purchaseOrder.lineItems[${idx}].quantity`);
      if (item.unitPrice === null) missing.push(`purchaseOrder.lineItems[${idx}].unitPrice`);
    });
  }

  return missing;
}

export function determineRiskLevel(flags: Flag[]): RiskLevel {
  const highCount = flags.filter((f) => f.severity === 'High').length;
  const mediumCount = flags.filter((f) => f.severity === 'Medium').length;
  const hasR8 = flags.some((f) => f.code === 'R8');

  // First match wins:
  // 1. High: any High flag, or 3+ Medium flags
  if (highCount > 0 || mediumCount >= 3) {
    return 'High';
  }
  // 2. Needs review: R8 fired
  if (hasR8) {
    return 'Needs review';
  }
  // 3. Medium: 1-2 Medium flags
  if (mediumCount >= 1) {
    return 'Medium';
  }
  // 4. Low: no flags
  return 'Low';
}

export function evaluateRules(input: RulesEvaluationInput): RulesEvaluationResult {
  const { invoice, purchaseOrder, existingCases, findVendorByGstin } = input;
  const flags: Flag[] = [];

  // R1 (High): same GSTIN + invoice number already exists (ignoring case, spaces, hyphens, slashes)
  if (invoice.gstin && invoice.documentNumber) {
    const targetGstin = normalizeGstin(invoice.gstin);
    const targetInvNo = normalizeInvoiceNumber(invoice.documentNumber);

    const duplicate = existingCases.find((existing) => {
      if (!existing.invoice.gstin || !existing.invoice.documentNumber) return false;
      return (
        normalizeGstin(existing.invoice.gstin) === targetGstin &&
        normalizeInvoiceNumber(existing.invoice.documentNumber) === targetInvNo
      );
    });

    if (duplicate) {
      flags.push({
        code: 'R1',
        severity: 'High',
        evidence: `Duplicate invoice detected: invoice "${invoice.documentNumber}" for GSTIN ${targetGstin} matches previously processed case ${duplicate.id.slice(0, 8)} ("${duplicate.invoice.documentNumber}").`,
      });
    }
  }

  // Lookup saved vendor record for R2 and R6
  const vendor = invoice.gstin ? findVendorByGstin(invoice.gstin) : undefined;

  // R2 (High): invoice bank account or IFSC differs from saved vendor record (compare FULL values, mask in evidence)
  if (vendor) {
    const mismatches: string[] = [];

    if (invoice.bankAccount) {
      const invAccountFull = normalizeAccountValue(invoice.bankAccount);
      const savedAccountFull = normalizeAccountValue(vendor.bankAccount);
      if (invAccountFull !== savedAccountFull) {
        const invMasked = maskBankAccount(invoice.bankAccount);
        const savedMasked = maskBankAccount(vendor.bankAccount);
        const sameLast4Note =
          invMasked === savedMasked ? ' (full account numbers differ despite matching last 4 digits)' : '';
        mismatches.push(
          `bank account ${invMasked} does not match saved vendor record ${savedMasked}${sameLast4Note}`
        );
      }
    }

    if (invoice.ifsc) {
      const invIfscFull = normalizeAccountValue(invoice.ifsc);
      const savedIfscFull = normalizeAccountValue(vendor.ifsc);
      if (invIfscFull !== savedIfscFull) {
        mismatches.push(`IFSC ${invIfscFull} does not match saved vendor record ${savedIfscFull}`);
      }
    }

    if (mismatches.length > 0) {
      flags.push({
        code: 'R2',
        severity: 'High',
        evidence: `Payment details changed for ${vendor.name}: ${mismatches.join('; ')}.`,
      });
    }
  }

  // R3 (Medium): item unit price or quantity above the purchase order
  // R7 (Medium): invoice item not on the purchase order
  const r3Reasons: string[] = [];
  const r7Items: string[] = [];

  for (const invItem of invoice.lineItems) {
    if (!invItem.description) continue;
    const poItem = findMatchingPoItem(invItem, purchaseOrder.lineItems);

    if (!poItem) {
      r7Items.push(invItem.description);
      continue;
    }

    if (
      invItem.unitPrice !== null &&
      poItem.unitPrice !== null &&
      invItem.unitPrice > poItem.unitPrice + 0.001
    ) {
      r3Reasons.push(
        `"${invItem.description}" unit price ₹${invItem.unitPrice.toLocaleString('en-IN')} exceeds PO price ₹${poItem.unitPrice.toLocaleString('en-IN')}`
      );
    }

    if (
      invItem.quantity !== null &&
      poItem.quantity !== null &&
      invItem.quantity > poItem.quantity + 0.001
    ) {
      r3Reasons.push(
        `"${invItem.description}" quantity ${invItem.quantity} exceeds PO quantity ${poItem.quantity}`
      );
    }
  }

  if (r3Reasons.length > 0) {
    flags.push({
      code: 'R3',
      severity: 'Medium',
      evidence: `Invoice exceeds Purchase Order limits: ${r3Reasons.join('; ')}.`,
    });
  }

  // R4 (Medium): line items + tax differ from total by more than Rs 1
  const allItemAmountsPresent =
    invoice.lineItems.length > 0 && invoice.lineItems.every((i) => i.amount !== null);
  if (allItemAmountsPresent && invoice.tax !== null && invoice.total !== null) {
    const lineItemsSum = invoice.lineItems.reduce((sum, i) => sum + (i.amount ?? 0), 0);
    const expectedTotal = lineItemsSum + invoice.tax;
    const diff = Math.abs(expectedTotal - invoice.total);
    if (diff > 1) {
      flags.push({
        code: 'R4',
        severity: 'Medium',
        evidence: `Invoice total mismatch: line items (₹${lineItemsSum.toLocaleString('en-IN')}) + tax (₹${invoice.tax.toLocaleString('en-IN')}) = ₹${expectedTotal.toLocaleString('en-IN')}, but invoice total is ₹${invoice.total.toLocaleString('en-IN')} (difference ₹${diff.toFixed(2)}, exceeds ₹1 tolerance).`,
      });
    }
  }

  // R5 (Medium): GSTIN fails ^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$
  if (invoice.gstin !== null) {
    const trimmedGstin = invoice.gstin.trim();
    if (!GSTIN_REGEX.test(trimmedGstin)) {
      flags.push({
        code: 'R5',
        severity: 'Medium',
        evidence: `GSTIN "${trimmedGstin}" does not match the valid 15-character Indian GSTIN format.`,
      });
    }
  }

  // R6 (Medium): vendor not in saved records
  if (invoice.gstin !== null && !vendor) {
    flags.push({
      code: 'R6',
      severity: 'Medium',
      evidence: `Vendor with GSTIN ${normalizeGstin(invoice.gstin)} is not in saved vendor records.`,
    });
  }

  // R7 (Medium): invoice item not on the purchase order
  if (r7Items.length > 0) {
    flags.push({
      code: 'R7',
      severity: 'Medium',
      evidence: `Invoice contains item(s) not listed on the Purchase Order: ${r7Items.map((i) => `"${i}"`).join(', ')}.`,
    });
  }

  // R8 (Needs review): required field missing or unreadable
  const missingFields = collectMissingRequiredFields(invoice, purchaseOrder);
  if (missingFields.length > 0) {
    flags.push({
      code: 'R8',
      severity: 'Needs review',
      evidence: `Required field(s) missing or unreadable: ${missingFields.join(', ')}.`,
    });
  }

  const riskLevel = determineRiskLevel(flags);
  const status: CaseStatus = riskLevel === 'High' ? 'Held' : 'Pending';

  return { flags, riskLevel, status };
}
