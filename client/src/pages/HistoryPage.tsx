import { useState } from 'react';
import { RiskBadge } from '../components/RiskBadge';
import { PublicCaseRecord } from '../types';

function formatInr(amount: number | null): string {
  if (amount === null || Number.isNaN(amount)) return '—';
  return `₹${amount.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

interface HistoryPageProps {
  cases: PublicCaseRecord[];
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
  onSelectCase: (id: string) => void;
  onResetCases: () => Promise<void>;
  onGoToReview: () => void;
}

export function HistoryPage({
  cases,
  loading,
  error,
  onRefresh,
  onSelectCase,
  onResetCases,
  onGoToReview,
}: HistoryPageProps) {
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  const handleReset = async () => {
    setResetError(null);
    setResetting(true);
    try {
      await onResetCases();
    } catch (err) {
      setResetError(err instanceof Error ? err.message : 'Failed to reset cases.');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="stack">
      <div className="history-header">
        <div>
          <h2 style={{ margin: '0 0 4px', fontSize: 24 }}>Review History</h2>
          <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: 14 }}>
            Click any reviewed invoice to inspect its full extraction, flags, and decision.
          </p>
        </div>

        <div className="header-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={loading || resetting}
            onClick={onRefresh}
          >
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
          {cases.length > 0 && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={loading || resetting}
              onClick={handleReset}
            >
              {resetting ? 'Clearing…' : 'Reset Demo Cases'}
            </button>
          )}
        </div>
      </div>

      {resetError && (
        <div className="alert alert-error" role="alert">
          {resetError}
        </div>
      )}

      {error && (
        <div className="card stack">
          <div className="alert alert-error" role="alert">
            <strong>Could not load history:</strong> {error}
          </div>
          <div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onRefresh}>
              Retry
            </button>
          </div>
        </div>
      )}

      {loading && cases.length === 0 && !error && (
        <div className="card empty-state" role="status">
          <h3>Loading review history…</h3>
          <p>Fetching processed invoice cases from the server.</p>
        </div>
      )}

      {!loading && !error && cases.length === 0 && (
        <div className="card empty-state">
          <h3>No reviewed invoices yet</h3>
          <p>
            Upload an invoice and purchase order or run one of the sample cases to populate the
            history log.
          </p>
          <button
            type="button"
            className="btn btn-primary"
            style={{ marginTop: 12 }}
            onClick={onGoToReview}
          >
            Review an Invoice
          </button>
        </div>
      )}

      {cases.length > 0 && (
        <div className="card history-table-card">
          <div className="table-scroll">
            <table className="data-table history-table">
              <thead>
                <tr>
                  <th>Invoice No.</th>
                  <th>Vendor</th>
                  <th className="num">Amount</th>
                  <th>Risk</th>
                  <th>Decision</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {cases.map((item) => (
                  <tr
                    key={item.id}
                    className="history-row"
                    tabIndex={0}
                    role="button"
                    onClick={() => onSelectCase(item.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onSelectCase(item.id);
                      }
                    }}
                  >
                    <td data-label="Invoice No." className="mono" style={{ fontWeight: 600 }}>
                      {item.invoice.documentNumber ?? 'Missing'}
                    </td>
                    <td data-label="Vendor">{item.invoice.vendorName ?? 'Unknown vendor'}</td>
                    <td data-label="Amount" className="num mono">
                      {formatInr(item.invoice.total)}
                    </td>
                    <td data-label="Risk">
                      <RiskBadge riskLevel={item.riskLevel} />
                    </td>
                    <td data-label="Decision">
                      <span className={`status-pill status-${item.status.toLowerCase()}`}>
                        {item.status}
                      </span>
                    </td>
                    <td data-label="Time" className="history-time">
                      {new Date(item.createdAt).toLocaleString('en-IN', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
