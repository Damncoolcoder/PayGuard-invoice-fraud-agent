import React, { useRef, useState } from 'react';
import { fetchSampleFile, submitCase } from '../api';
import { ProgressSteps } from '../components/ProgressSteps';
import { PublicCaseRecord, SampleScenario, VendorSummary } from '../types';

const ALLOWED_TYPES = new Set(['application/pdf', 'image/jpeg', 'image/png']);
const MAX_BYTES = 10 * 1024 * 1024;

const SAMPLE_SCENARIOS: SampleScenario[] = [
  {
    id: 'sample-1',
    label: '1. Clean Invoice (INV-101)',
    description: 'Matches PO-101 (10 chairs @ Rs 2,500 + 18% GST = Rs 29,500)',
    expectedBadge: 'Expected: Low risk',
    invoiceFile: 'INV-101.pdf',
    poFile: 'PO-101.pdf',
  },
  {
    id: 'sample-2',
    label: '2. Duplicate Invoice (INV-101 again)',
    description: 'Same vendor GSTIN & invoice number submitted a second time',
    expectedBadge: 'Expected: High (R1)',
    invoiceFile: 'INV-101.pdf',
    poFile: 'PO-101.pdf',
  },
  {
    id: 'sample-3',
    label: '3. Changed Bank Account (INV-102)',
    description: 'Remittance account ends in 9876 instead of saved ••••1234',
    expectedBadge: 'Expected: High (R2)',
    invoiceFile: 'INV-102.pdf',
    poFile: 'PO-101.pdf',
  },
  {
    id: 'sample-4',
    label: '4. Price Above PO (INV-103)',
    description: 'Unit price Rs 2,800 (vs PO Rs 2,500), total Rs 33,040',
    expectedBadge: 'Expected: Medium (R3)',
    invoiceFile: 'INV-103.pdf',
    poFile: 'PO-101.pdf',
  },
];

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function validateFile(file: File): string | null {
  if (!ALLOWED_TYPES.has(file.type)) {
    return `"${file.name}" is not a supported file type. Please upload PDF, JPG, or PNG.`;
  }
  if (file.size > MAX_BYTES) {
    return `"${file.name}" exceeds the 10 MB limit.`;
  }
  return null;
}

interface UploadBoxProps {
  title: string;
  subtitle: string;
  file: File | null;
  disabled: boolean;
  onSelect: (file: File | null) => void;
  onValidationError: (msg: string) => void;
  inputId: string;
}

function UploadBox({
  title,
  subtitle,
  file,
  disabled,
  onSelect,
  onValidationError,
  inputId,
}: UploadBoxProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = (files: FileList | null) => {
    if (disabled || !files || files.length === 0) return;
    const picked = files[0];
    const err = validateFile(picked);
    if (err) {
      onValidationError(err);
      return;
    }
    onSelect(picked);
  };

  return (
    <div
      className={`dropzone${isDragging ? ' dragover' : ''}${file ? ' filled' : ''}`}
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        handleFiles(e.dataTransfer.files);
      }}
    >
      <div className="dropzone-label">{title}</div>
      <div className="dropzone-hint">{subtitle}</div>

      <input
        id={inputId}
        ref={inputRef}
        type="file"
        disabled={disabled}
        accept="application/pdf,image/jpeg,image/png"
        className="file-input-hidden"
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {!file ? (
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
        >
          Choose PDF, JPG, or PNG
        </button>
      ) : (
        <div className="file-chip">
          <div>
            <div className="file-chip-name">{file.name}</div>
            <div className="file-chip-meta">{formatFileSize(file.size)}</div>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={disabled}
            onClick={() => onSelect(null)}
          >
            Remove
          </button>
        </div>
      )}
    </div>
  );
}

interface ReviewPageProps {
  invoiceFile: File | null;
  poFile: File | null;
  onSelectInvoice: (file: File | null) => void;
  onSelectPo: (file: File | null) => void;
  onCaseCreated: (created: PublicCaseRecord) => void;
  cases: PublicCaseRecord[];
  vendors: VendorSummary[];
  vendorsLoading: boolean;
  vendorsError: string | null;
}

export function ReviewPage({
  invoiceFile,
  poFile,
  onSelectInvoice,
  onSelectPo,
  onCaseCreated,
  cases,
  vendors,
  vendorsLoading,
  vendorsError,
}: ReviewPageProps) {
  const [activeSampleId, setActiveSampleId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const currentStep: 0 | 1 | 2 | 3 | 4 = submitting
    ? 2
    : invoiceFile && poFile
      ? 1
      : 0;

  const runLiveExtraction = async (inv: File, po: File) => {
    setError(null);
    setSubmitting(true);
    setStatusMessage(
      `Running live pipeline on ${inv.name} and ${po.name}: Gemini extraction → Fraud rules → Agent investigation…`
    );
    try {
      const created = await submitCase(inv, po);
      setStatusMessage(null);
      onCaseCreated(created);
    } catch (err) {
      setStatusMessage(null);
      setError(err instanceof Error ? err.message : 'Extraction failed.');
    } finally {
      setSubmitting(false);
      setActiveSampleId(null);
    }
  };

  const handleRunSample = async (scenario: SampleScenario) => {
    setError(null);
    setActiveSampleId(scenario.id);
    setStatusMessage(`Loading real sample PDFs (${scenario.invoiceFile} + ${scenario.poFile})…`);
    try {
      const [inv, po] = await Promise.all([
        fetchSampleFile(scenario.invoiceFile),
        fetchSampleFile(scenario.poFile),
      ]);
      onSelectInvoice(inv);
      onSelectPo(po);
      await runLiveExtraction(inv, po);
    } catch (err) {
      setStatusMessage(null);
      setActiveSampleId(null);
      setError(err instanceof Error ? err.message : 'Failed to load sample PDFs.');
    }
  };

  const handleAnalyse = async () => {
    if (!invoiceFile || !poFile) {
      setError('Please upload both a Vendor Invoice and a Purchase Order.');
      return;
    }
    await runLiveExtraction(invoiceFile, poFile);
  };

  const highRiskCount = cases.filter((c) => c.riskLevel === 'High').length;
  const protectedAmount = cases
    .filter((c) => c.status === 'Held' || c.status === 'Rejected' || c.riskLevel === 'High')
    .reduce((sum, c) => sum + (c.invoice.total ?? 0), 0);

  return (
    <div className="stack">
      <div className="page-header">
        <h2>Check a vendor invoice before payment</h2>
        <p>
          Upload the vendor invoice and matching purchase order. Gemini reads both documents into
          structured JSON, deterministic server rules check for fraud, and you make the final call.
        </p>
      </div>

      <div className="kpi-strip" aria-label="Pre-payment protection summary">
        <div className="kpi-card">
          <span className="kpi-label">Invoices Checked</span>
          <strong className="kpi-value">{cases.length}</strong>
        </div>
        <div className="kpi-card kpi-card-accent">
          <span className="kpi-label">At-Risk Value Protected</span>
          <strong className="kpi-value mono">
            ₹{protectedAmount.toLocaleString('en-IN')}
          </strong>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">High-Risk Alerts</span>
          <strong className="kpi-value">{highRiskCount}</strong>
        </div>
        <div className="kpi-card">
          <span className="kpi-label">Deterministic Controls</span>
          <strong className="kpi-value">8 Rules (R1–R8)</strong>
        </div>
      </div>

      <ProgressSteps currentStep={currentStep} />

      {error && (
        <div className="alert alert-error" role="alert">
          <strong>Extraction error:</strong> {error}
        </div>
      )}

      {statusMessage && (
        <div className="alert alert-info" role="status">
          {statusMessage}
        </div>
      )}

      <div className="card stack">
        <div>
          <h3 className="section-title">1. Upload documents</h3>
          <p className="section-subtitle">
            Accepted formats: PDF, JPG, PNG · Max 10 MB per file. Files are deleted immediately
            after extraction.
          </p>
        </div>

        <div className="upload-grid">
          <UploadBox
            inputId="invoice-upload"
            title="Vendor Invoice"
            subtitle="Drop the vendor's tax invoice here"
            file={invoiceFile}
            disabled={submitting}
            onSelect={(f) => {
              setError(null);
              onSelectInvoice(f);
            }}
            onValidationError={(msg) => setError(msg)}
          />
          <UploadBox
            inputId="po-upload"
            title="Purchase Order"
            subtitle="Drop your company's approved PO here"
            file={poFile}
            disabled={submitting}
            onSelect={(f) => {
              setError(null);
              onSelectPo(f);
            }}
            onValidationError={(msg) => setError(msg)}
          />
        </div>

        <div className="actions-row">
          <span className="dropzone-hint">
            {submitting
              ? 'Extracting structured data with Gemini…'
              : invoiceFile && poFile
                ? 'Both documents selected and ready.'
                : 'Select both files or run a sample case below.'}
          </span>
          <div style={{ display: 'flex', gap: '10px' }}>
            {(invoiceFile || poFile) && (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={submitting}
                onClick={() => {
                  onSelectInvoice(null);
                  onSelectPo(null);
                  setError(null);
                  setStatusMessage(null);
                }}
              >
                Clear
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary"
              disabled={!invoiceFile || !poFile || submitting}
              onClick={handleAnalyse}
            >
              {submitting ? 'Extracting…' : 'Analyse Invoice'}
            </button>
          </div>
        </div>
      </div>

      <div className="card">
        <h3 className="section-title">2. Or run a sample case (live PDF pipeline)</h3>
        <p className="section-subtitle">
          Each button sends real generated PDFs through POST /api/cases and live Gemini extraction
          — no mocked or hardcoded results.
        </p>

        <div className="samples-grid">
          {SAMPLE_SCENARIOS.map((scenario) => (
            <button
              key={scenario.id}
              type="button"
              className="sample-btn"
              disabled={submitting || activeSampleId !== null}
              onClick={() => handleRunSample(scenario)}
            >
              <span className="sample-btn-title">
                {activeSampleId === scenario.id ? 'Running live extraction…' : scenario.label}
              </span>
              <span className="sample-btn-meta">{scenario.description}</span>
              <span className="sample-btn-meta" style={{ fontWeight: 600 }}>
                {scenario.expectedBadge}
              </span>
            </button>
          ))}
        </div>
      </div>

      <div className="card">
        <h3 className="section-title">Saved Vendor Master (seeded)</h3>
        <p className="section-subtitle">
          Used by server rules R2 and R6. Only the last 4 digits of bank accounts are ever
          displayed.
        </p>

        {vendorsLoading && <p className="dropzone-hint">Loading vendor records…</p>}
        {vendorsError && <div className="alert alert-error">{vendorsError}</div>}
        {!vendorsLoading && !vendorsError && vendors.length === 0 && (
          <p className="dropzone-hint">No saved vendors found.</p>
        )}
        {!vendorsLoading && !vendorsError && vendors.length > 0 && (
          <div className="vendor-list">
            {vendors.map((v) => (
              <div key={v.gstin} className="vendor-card">
                <strong>{v.name}</strong>
                <div>
                  GSTIN: <span className="mono">{v.gstin}</span>
                </div>
                <div>
                  Bank Account: <span className="mono">{v.bankAccountMasked ?? '—'}</span>
                </div>
                <div>
                  IFSC: <span className="mono">{v.ifsc}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
