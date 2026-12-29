import { useCallback, useEffect, useState } from 'react';
import {
  fetchCaseById,
  fetchCases,
  fetchHealth,
  fetchVendors,
  resetCases,
} from './api';
import { HistoryPage } from './pages/HistoryPage';
import { ResultPage } from './pages/ResultPage';
import { ReviewPage } from './pages/ReviewPage';
import { HealthResponse, PublicCaseRecord, VendorSummary } from './types';

type Tab = 'review' | 'result' | 'history';

export function App() {
  const [activeTab, setActiveTab] = useState<Tab>('review');
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);

  const [vendors, setVendors] = useState<VendorSummary[]>([]);
  const [vendorsLoading, setVendorsLoading] = useState(true);
  const [vendorsError, setVendorsError] = useState<string | null>(null);

  const [cases, setCases] = useState<PublicCaseRecord[]>([]);
  const [casesLoading, setCasesLoading] = useState(false);
  const [casesError, setCasesError] = useState<string | null>(null);

  const [invoiceFile, setInvoiceFile] = useState<File | null>(null);
  const [poFile, setPoFile] = useState<File | null>(null);

  const [selectedCase, setSelectedCase] = useState<PublicCaseRecord | null>(null);
  const [selectedCaseLoading, setSelectedCaseLoading] = useState(false);
  const [selectedCaseError, setSelectedCaseError] = useState<string | null>(null);

  const loadCases = useCallback(async () => {
    setCasesLoading(true);
    setCasesError(null);
    try {
      const list = await fetchCases();
      setCases(list);
    } catch (err) {
      setCasesError(err instanceof Error ? err.message : 'Failed to load cases.');
    } finally {
      setCasesLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchHealth()
      .then((data) => {
        setHealth(data);
        setHealthError(null);
      })
      .catch((err) => {
        setHealthError(err instanceof Error ? err.message : 'Health check failed');
      });

    fetchVendors()
      .then((list) => {
        setVendors(list);
        setVendorsError(null);
      })
      .catch((err) => {
        setVendorsError(err instanceof Error ? err.message : 'Could not load vendors');
      })
      .finally(() => setVendorsLoading(false));

    void loadCases();
  }, [loadCases]);

  const handleCaseCreated = (created: PublicCaseRecord) => {
    setSelectedCase(created);
    setSelectedCaseError(null);
    setCases((prev) => [created, ...prev.filter((c) => c.id !== created.id)]);
    setActiveTab('result');
  };

  const handleCaseUpdated = (updated: PublicCaseRecord) => {
    setSelectedCase(updated);
    setCases((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
  };

  const handleSelectCaseFromHistory = async (id: string) => {
    setActiveTab('result');
    setSelectedCaseLoading(true);
    setSelectedCaseError(null);
    try {
      const fresh = await fetchCaseById(id);
      setSelectedCase(fresh);
      setCases((prev) => prev.map((c) => (c.id === fresh.id ? fresh : c)));
    } catch (err) {
      setSelectedCaseError(err instanceof Error ? err.message : 'Failed to load case.');
    } finally {
      setSelectedCaseLoading(false);
    }
  };

  const handleResetCases = async () => {
    await resetCases();
    setCases([]);
    setSelectedCase(null);
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-inner">
          <div className="brand">
            <div className="brand-mark" aria-hidden="true">
              PG
            </div>
            <div>
              <h1 className="brand-title">PayGuard</h1>
              <p className="brand-subtitle">Pre-payment Invoice Fraud &amp; Error Guard</p>
            </div>
          </div>

          <nav className="nav-tabs" aria-label="Primary navigation">
            <button
              type="button"
              className={`nav-tab${activeTab === 'review' ? ' active' : ''}`}
              onClick={() => setActiveTab('review')}
            >
              Review
            </button>
            <button
              type="button"
              className={`nav-tab${activeTab === 'result' ? ' active' : ''}`}
              onClick={() => setActiveTab('result')}
            >
              Result
            </button>
            <button
              type="button"
              className={`nav-tab${activeTab === 'history' ? ' active' : ''}`}
              onClick={() => {
                setActiveTab('history');
                void loadCases();
              }}
            >
              History{cases.length > 0 ? ` (${cases.length})` : ''}
            </button>
          </nav>

          <div
            className="health-pill"
            title={
              health
                ? `Model: ${health.model} · Gemini key: ${health.geminiConfigured ? 'configured' : 'missing'}`
                : healthError ?? 'Checking server health'
            }
          >
            <span
              className={`health-dot${health ? ' ok' : healthError ? ' err' : ''}`}
              aria-hidden="true"
            />
            {health
              ? `API OK · ${health.model}`
              : healthError
                ? 'API Unreachable'
                : 'Checking API…'}
          </div>
        </div>
      </header>

      <main className="main-content">
        {activeTab === 'review' && (
          <ReviewPage
            invoiceFile={invoiceFile}
            poFile={poFile}
            onSelectInvoice={setInvoiceFile}
            onSelectPo={setPoFile}
            onCaseCreated={handleCaseCreated}
            cases={cases}
            vendors={vendors}
            vendorsLoading={vendorsLoading}
            vendorsError={vendorsError}
          />
        )}

        {activeTab === 'result' && (
          <ResultPage
            caseRecord={selectedCase}
            loading={selectedCaseLoading}
            error={selectedCaseError}
            onCaseUpdated={handleCaseUpdated}
            onStartNewReview={() => setActiveTab('review')}
            onOpenHistory={() => {
              setActiveTab('history');
              void loadCases();
            }}
          />
        )}

        {activeTab === 'history' && (
          <HistoryPage
            cases={cases}
            loading={casesLoading}
            error={casesError}
            onRefresh={() => void loadCases()}
            onSelectCase={(id) => void handleSelectCaseFromHistory(id)}
            onResetCases={handleResetCases}
            onGoToReview={() => setActiveTab('review')}
          />
        )}
      </main>
    </div>
  );
}
