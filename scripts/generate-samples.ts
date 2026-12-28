import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const samplesDir = path.resolve(__dirname, '../samples');

interface SampleDocSpec {
  filename: string;
  title: string;
  documentNumber: string;
  date: string;
  poReference?: string;
  vendorName: string;
  vendorAddress: string;
  gstin: string;
  buyerName: string;
  buyerAddress: string;
  items: Array<{
    description: string;
    quantity: number;
    unitPrice: number;
    amount: number;
  }>;
  subtotal: number;
  taxRateLabel: string;
  tax: number;
  total: number;
  bankName: string;
  bankAccount: string;
  ifsc: string;
  note?: string;
}

function formatInr(value: number): string {
  return `Rs. ${value.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

async function generatePdf(spec: SampleDocSpec): Promise<void> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595.28, 841.89]); // A4
  const { width, height } = page.getSize();

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const slateDark = rgb(0.09, 0.14, 0.22);
  const slateMuted = rgb(0.39, 0.45, 0.55);
  const accentBlue = rgb(0.11, 0.31, 0.65);
  const borderGray = rgb(0.84, 0.87, 0.91);
  const bgLight = rgb(0.96, 0.97, 0.99);

  // Header bar
  page.drawRectangle({
    x: 0,
    y: height - 96,
    width,
    height: 96,
    color: slateDark,
  });

  page.drawText(spec.title.toUpperCase(), {
    x: 48,
    y: height - 48,
    size: 20,
    font: fontBold,
    color: rgb(1, 1, 1),
  });

  page.drawText('FICTIONAL DEMO DOCUMENT FOR PAYGUARD', {
    x: 48,
    y: height - 70,
    size: 9,
    font: fontRegular,
    color: rgb(0.75, 0.82, 0.92),
  });

  page.drawText(`Document No: ${spec.documentNumber}`, {
    x: width - 220,
    y: height - 44,
    size: 11,
    font: fontBold,
    color: rgb(1, 1, 1),
  });

  page.drawText(`Date: ${spec.date}`, {
    x: width - 220,
    y: height - 62,
    size: 10,
    font: fontRegular,
    color: rgb(0.85, 0.9, 0.96),
  });

  if (spec.poReference) {
    page.drawText(`PO Reference: ${spec.poReference}`, {
      x: width - 220,
      y: height - 78,
      size: 10,
      font: fontRegular,
      color: rgb(0.85, 0.9, 0.96),
    });
  }

  let y = height - 135;

  // Vendor & Buyer columns
  page.drawText('VENDOR DETAILS', {
    x: 48,
    y,
    size: 9,
    font: fontBold,
    color: accentBlue,
  });

  page.drawText('BILL TO / BUYER', {
    x: 320,
    y,
    size: 9,
    font: fontBold,
    color: accentBlue,
  });

  y -= 18;
  page.drawText(spec.vendorName, { x: 48, y, size: 12, font: fontBold, color: slateDark });
  page.drawText(spec.buyerName, { x: 320, y, size: 12, font: fontBold, color: slateDark });

  y -= 16;
  page.drawText(spec.vendorAddress, { x: 48, y, size: 10, font: fontRegular, color: slateMuted });
  page.drawText(spec.buyerAddress, { x: 320, y, size: 10, font: fontRegular, color: slateMuted });

  y -= 16;
  page.drawText(`GSTIN: ${spec.gstin}`, { x: 48, y, size: 10, font: fontBold, color: slateDark });

  // Line items table header
  y -= 42;
  page.drawRectangle({
    x: 48,
    y: y - 8,
    width: width - 96,
    height: 26,
    color: bgLight,
    borderColor: borderGray,
    borderWidth: 1,
  });

  page.drawText('Item Description', { x: 58, y: y + 1, size: 10, font: fontBold, color: slateDark });
  page.drawText('Qty', { x: 315, y: y + 1, size: 10, font: fontBold, color: slateDark });
  page.drawText('Unit Price', { x: 370, y: y + 1, size: 10, font: fontBold, color: slateDark });
  page.drawText('Amount', { x: 465, y: y + 1, size: 10, font: fontBold, color: slateDark });

  y -= 30;
  for (const item of spec.items) {
    page.drawText(item.description, { x: 58, y, size: 10, font: fontRegular, color: slateDark });
    page.drawText(String(item.quantity), { x: 315, y, size: 10, font: fontRegular, color: slateDark });
    page.drawText(formatInr(item.unitPrice), { x: 370, y, size: 10, font: fontRegular, color: slateDark });
    page.drawText(formatInr(item.amount), { x: 465, y, size: 10, font: fontRegular, color: slateDark });

    page.drawLine({
      start: { x: 48, y: y - 10 },
      end: { x: width - 48, y: y - 10 },
      thickness: 0.75,
      color: borderGray,
    });
    y -= 28;
  }

  // Totals box
  y -= 14;
  const totalsX = 335;
  page.drawText('Subtotal:', { x: totalsX, y, size: 10, font: fontRegular, color: slateMuted });
  page.drawText(formatInr(spec.subtotal), { x: 465, y, size: 10, font: fontRegular, color: slateDark });

  y -= 20;
  page.drawText(`${spec.taxRateLabel}:`, { x: totalsX, y, size: 10, font: fontRegular, color: slateMuted });
  page.drawText(formatInr(spec.tax), { x: 465, y, size: 10, font: fontRegular, color: slateDark });

  y -= 12;
  page.drawLine({
    start: { x: totalsX, y },
    end: { x: width - 48, y },
    thickness: 1,
    color: slateDark,
  });

  y -= 20;
  page.drawText('Grand Total:', { x: totalsX, y, size: 12, font: fontBold, color: slateDark });
  page.drawText(formatInr(spec.total), { x: 455, y, size: 12, font: fontBold, color: accentBlue });

  // Bank details box
  y -= 64;
  page.drawRectangle({
    x: 48,
    y: y - 76,
    width: width - 96,
    height: 92,
    color: bgLight,
    borderColor: borderGray,
    borderWidth: 1,
  });

  page.drawText('BANK & PAYMENT DETAILS', {
    x: 62,
    y: y - 6,
    size: 9,
    font: fontBold,
    color: accentBlue,
  });

  page.drawText(`Beneficiary: ${spec.vendorName}`, {
    x: 62,
    y: y - 26,
    size: 10,
    font: fontRegular,
    color: slateDark,
  });
  page.drawText(`Bank: ${spec.bankName}`, {
    x: 62,
    y: y - 44,
    size: 10,
    font: fontRegular,
    color: slateDark,
  });
  page.drawText(`Account Number: ${spec.bankAccount}`, {
    x: 310,
    y: y - 26,
    size: 10,
    font: fontBold,
    color: slateDark,
  });
  page.drawText(`IFSC Code: ${spec.ifsc}`, {
    x: 310,
    y: y - 44,
    size: 10,
    font: fontBold,
    color: slateDark,
  });

  if (spec.note) {
    page.drawText(`Note: ${spec.note}`, {
      x: 62,
      y: y - 64,
      size: 9,
      font: fontRegular,
      color: slateMuted,
    });
  }

  fs.mkdirSync(samplesDir, { recursive: true });
  const pdfBytes = await pdfDoc.save();
  fs.writeFileSync(path.join(samplesDir, spec.filename), pdfBytes);
  console.log(`Generated ${spec.filename} (${pdfBytes.length} bytes)`);
}

const commonVendor = {
  vendorName: 'ABC Traders',
  vendorAddress: 'Plot 14, Industrial Estate, Hyderabad, Telangana 500018',
  gstin: '36ABCDE1234F1Z5',
  buyerName: 'Deccan Manufacturing Pvt Ltd',
  buyerAddress: 'Banjara Hills, Hyderabad, Telangana 500034',
  bankName: 'Demo Commercial Bank, Hyderabad',
  ifsc: 'DEMO0001234',
};

const samples: SampleDocSpec[] = [
  {
    ...commonVendor,
    filename: 'PO-101.pdf',
    title: 'Purchase Order',
    documentNumber: 'PO-101',
    date: '2026-12-20',
    items: [
      {
        description: 'Ergonomic Office Chairs',
        quantity: 10,
        unitPrice: 2500,
        amount: 25000,
      },
    ],
    subtotal: 25000,
    taxRateLabel: 'GST (18%)',
    tax: 4500,
    total: 29500,
    bankAccount: '000011111234',
    note: 'Delivery within 7 business days. Payment within 15 days of verified invoice.',
  },
  {
    ...commonVendor,
    filename: 'INV-101.pdf',
    title: 'Tax Invoice',
    documentNumber: 'INV-101',
    date: '2026-12-26',
    poReference: 'PO-101',
    items: [
      {
        description: 'Ergonomic Office Chairs',
        quantity: 10,
        unitPrice: 2500,
        amount: 25000,
      },
    ],
    subtotal: 25000,
    taxRateLabel: 'GST (18%)',
    tax: 4500,
    total: 29500,
    bankAccount: '000011111234',
    note: 'Thank you for your business.',
  },
  {
    ...commonVendor,
    filename: 'INV-102.pdf',
    title: 'Tax Invoice',
    documentNumber: 'INV-102',
    date: '2026-12-27',
    poReference: 'PO-101',
    items: [
      {
        description: 'Ergonomic Office Chairs',
        quantity: 10,
        unitPrice: 2500,
        amount: 25000,
      },
    ],
    subtotal: 25000,
    taxRateLabel: 'GST (18%)',
    tax: 4500,
    total: 29500,
    bankAccount: '000022229876',
    note: 'Updated remittance account for this invoice. Please remit urgently.',
  },
  {
    ...commonVendor,
    filename: 'INV-103.pdf',
    title: 'Tax Invoice',
    documentNumber: 'INV-103',
    date: '2026-12-28',
    poReference: 'PO-101',
    items: [
      {
        description: 'Ergonomic Office Chairs',
        quantity: 10,
        unitPrice: 2800,
        amount: 28000,
      },
    ],
    subtotal: 28000,
    taxRateLabel: 'GST (18%)',
    tax: 5040,
    total: 33040,
    bankAccount: '000011111234',
    note: 'Revised unit price applied for current batch.',
  },
];

async function main() {
  for (const spec of samples) {
    await generatePdf(spec);
  }
}

main().catch((err) => {
  console.error('Failed to generate sample PDFs:', err);
  process.exit(1);
});
