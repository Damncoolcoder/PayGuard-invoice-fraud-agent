import { useEffect, useState } from 'react';
import { recordDecision, translateCaseAgent } from '../api';
import { DocumentCard } from '../components/DocumentCard';
import { RiskBadge } from '../components/RiskBadge';
import { CaseStatus, Flag, PublicCaseRecord, TranslationLanguage } from '../types';

const RULE_TITLES: Record<Flag['code'], string> = {
  R1: 'Duplicate Invoice',
  R2: 'Bank Account or IFSC Changed',
  R3: 'Price or Quantity Above PO',
  R4: 'Total Calculation Mismatch',
  R5: 'Invalid GSTIN Format',
  R6: 'Vendor Not in Saved Records',
  R7: 'Invoice Item Not on PO',
  R8: 'Missing or Unreadable Field',
};

const RULE_CATALOG: Array<{ code: Flag['code']; label: string }> = [
  { code: 'R1', label: 'Duplicate Check' },
  { code: 'R2', label: 'Bank / IFSC Match' },
  { code: 'R3', label: 'PO Price & Qty' },
  { code: 'R4', label: 'Tax + Total Math' },
  { code: 'R5', label: 'GSTIN Format' },
  { code: 'R6', label: 'Vendor Master' },
  { code: 'R7', label: 'PO Line Match' },
  { code: 'R8', label: 'Required Fields' },
];

interface ResultPageProps {
  caseRecord: PublicCaseRecord | null;
  loading: boolean;
  error: string | null;
  onCaseUpdated: (updated: PublicCaseRecord) => void;
  onStartNewReview: () => void;
  onOpenHistory: () => void;
}

export function ResultPage({
  caseRecord,
  loading,
  error,
  onCaseUpdated,
  onStartNewReview,
  onOpenHistory,
}: ResultPageProps) {
  const [savingDecision, setSavingDecision] = useState<Exclude<CaseStatus, 'Pending'> | null>(null);
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [decisionSuccess, setDecisionSuccess] = useState<string | null>(null);
  const [showHighApprovePrompt, setShowHighApprovePrompt] = useState(false);
  const [reasonText, setReasonText] = useState('');
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [activeLang, setActiveLang] = useState<'en' | TranslationLanguage>('en');
  const [translatingLang, setTranslatingLang] = useState<TranslationLanguage | null>(null);
  const [translationError, setTranslationError] = useState<string | null>(null);

  useEffect(() => {
    setSavingDecision(null);
    setDecisionError(null);
    setDecisionSuccess(null);
    setShowHighApprovePrompt(false);
    setReasonText(caseRecord?.decisionReason ?? '');
    setCopiedEmail(false);
    setActiveLang('en');
    setTranslatingLang(null);
    setTranslationError(null);
  }, [caseRecord?.id]);

  if (loading) {
    return (
      <div className="card empty-state" role="status">
        <h3>Loading case details…</h3>
        <p>Fetching extracted invoice fields, rule checks, and agent investigation.</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="card stack">
        <div className="alert alert-error" role="alert">
          <strong>Could not load case:</strong> {error}
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button type="button" className="btn btn-secondary" onClick={onOpenHistory}>
            Back to History
          </button>
          <button type="button" className="btn btn-primary" onClick={onStartNewReview}>
            Go to Review
          </button>
        </div>
      </div>
    );
  }

  if (!caseRecord) {
    return (
      <div className="card empty-state">
        <h3>No analysis result yet</h3>
        <p>
          Upload a vendor invoice and purchase order (or run a sample PDF) on the Review tab, or
          open any past case from History.
        </p>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginTop: 14 }}>
          <button type="button" className="btn btn-primary" onClick={onStartNewReview}>
            Go to Review
          </button>
          <button type="button" className="btn btn-secondary" onClick={onOpenHistory}>
            View History
          </button>
        </div>
      </div>
    );
  }

  const submitDecision = async (
    decision: Exclude<CaseStatus, 'Pending'>,
    reason?: string
  ) => {
    setDecisionError(null);
    setDecisionSuccess(null);
    setSavingDecision(decision);
    try {
      const updated = await recordDecision(caseRecord.id, decision, reason);
      onCaseUpdated(updated);
      setShowHighApprovePrompt(false);
      setDecisionSuccess(`Decision saved: ${updated.status}.`);
    } catch (err) {
      setDecisionError(err instanceof Error ? err.message : 'Failed to save decision.');
    } finally {
      setSavingDecision(null);
    }
  };

  const handleApproveClick = () => {
    setDecisionError(null);
    setDecisionSuccess(null);
    if (caseRecord.riskLevel === 'High') {
      setShowHighApprovePrompt(true);
      return;
    }
    void submitDecision('Approved', reasonText);
  };

  const handleConfirmHighApprove = () => {
    if (!reasonText.trim()) {
      setDecisionError('Approving a High risk invoice requires a typed reason.');
      return;
    }
    void submitDecision('Approved', reasonText);
  };

  const displayedExplanation =
    activeLang === 'en'
      ? caseRecord.explanation
      : caseRecord.translations?.[activeLang]?.explanation ?? caseRecord.explanation;
  const displayedAction =
    activeLang === 'en'
      ? caseRecord.recommendedAction
      : caseRecord.translations?.[activeLang]?.recommendedAction ?? caseRecord.recommendedAction;
  const displayedEmail =
    activeLang === 'en'
      ? caseRecord.emailDraft
      : caseRecord.translations?.[activeLang]?.emailDraft ?? caseRecord.emailDraft;

  const handleSelectLanguage = async (lang: 'en' | TranslationLanguage) => {
    setTranslationError(null);
    if (lang === 'en') {
      setActiveLang('en');
      return;
    }
    if (caseRecord.translations?.[lang]) {
      setActiveLang(lang);
      return;
    }
    setTranslatingLang(lang);
    try {
      const translated = await translateCaseAgent(caseRecord.id, lang);
      const updated: PublicCaseRecord = {
        ...caseRecord,
        translations: {
          ...(caseRecord.translations ?? {}),
          [lang]: translated,
        },
      };
      onCaseUpdated(updated);
      setActiveLang(lang);
    } catch (err) {
      setTranslationError(
        err instanceof Error ? err.message : 'Translation failed. Showing English version.'
      );
    } finally {
      setTranslatingLang(null);
    }
  };

  const handleCopyEmail = async () => {
    if (!displayedEmail) return;
    try {
      await navigator.clipboard.writeText(displayedEmail);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 2500);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = displayedEmail;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopiedEmail(true);
      setTimeout(() => setCopiedEmail(false), 2500);
    }
  };

  return (
    <div className="stack">
      <div className="result-header card">
        <div>
          <div className="result-title-row">
            <h2 style={{ margin: 0, fontSize: 22 }}>
              {caseRecord.invoice.documentNumber ?? 'Invoice Review'}
            </h2>
            <RiskBadge riskLevel={caseRecord.riskLevel} />
            <span className={`status-pill status-${caseRecord.status.toLowerCase()}`}>
              Decision: {caseRecord.status}
            </span>
          </div>
          <p className="section-subtitle" style={{ margin: '6px 0 0' }}>
            Case ID: <span className="mono">{caseRecord.id.slice(0, 8)}</span> · Checked at{' '}
            {new Date(caseRecord.createdAt).toLocaleString('en-IN')} · Bank accounts masked to last
            4 digits.
          </p>
        </div>

        <div className="header-actions">
          <button type="button" className="btn btn-secondary" onClick={onOpenHistory}>
            View History
          </button>
          <button type="button" className="btn btn-primary" onClick={onStartNewReview}>
            Check Another Invoice
          </button>
        </div>
      </div>

      {/* Decision Panel */}
      <section className="card stack" aria-label="Payment decision">
        <div className="decision-header">
          <div>
            <h3 className="section-title">Payment Decision</h3>
            <p className="section-subtitle" style={{ marginBottom: 0 }}>
              {caseRecord.riskLevel === 'High'
                ? 'High-risk invoices are automatically Held. Approving a High-risk invoice requires a typed reason.'
                : 'Review the flags, agent explanation, and extracted documents below, then choose Approve, Hold, or Reject.'}
            </p>
          </div>
          <span className={`status-pill status-${caseRecord.status.toLowerCase()}`}>
            Current: {caseRecord.status}
          </span>
        </div>

        {caseRecord.decisionReason && (
          <div className="decision-reason-box">
            <strong>Recorded note / reason:</strong> {caseRecord.decisionReason}
          </div>
        )}

        {decisionError && (
          <div className="alert alert-error" role="alert">
            {decisionError}
          </div>
        )}

        {decisionSuccess && (
          <div className="alert alert-success" role="status">
            {decisionSuccess}
          </div>
        )}

        <div className="decision-actions">
          <button
            type="button"
            className="btn btn-approve"
            disabled={savingDecision !== null}
            onClick={handleApproveClick}
          >
            {savingDecision === 'Approved' ? 'Saving…' : 'Approve'}
          </button>
          <button
            type="button"
            className="btn btn-hold"
            disabled={savingDecision !== null}
            onClick={() => {
              setShowHighApprovePrompt(false);
              void submitDecision('Held', reasonText);
            }}
          >
            {savingDecision === 'Held' ? 'Saving…' : 'Hold'}
          </button>
          <button
            type="button"
            className="btn btn-reject"
            disabled={savingDecision !== null}
            onClick={() => {
              setShowHighApprovePrompt(false);
              void submitDecision('Rejected', reasonText);
            }}
          >
            {savingDecision === 'Rejected' ? 'Saving…' : 'Reject'}
          </button>
        </div>

        {showHighApprovePrompt && caseRecord.riskLevel === 'High' && (
          <div className="high-approve-box">
            <label htmlFor="high-approve-reason" className="reason-label">
              Typed reason required to approve this High-risk invoice
            </label>
            <textarea
              id="high-approve-reason"
              className="reason-textarea"
              rows={3}
              placeholder="e.g., Confirmed bank account update via callback to vendor phone number already on file."
              value={reasonText}
              onChange={(e) => {
                setReasonText(e.target.value);
                if (decisionError) setDecisionError(null);
              }}
              disabled={savingDecision !== null}
            />
            <div className="high-approve-actions">
              <button
                type="button"
                className="btn btn-approve"
                disabled={savingDecision !== null}
                onClick={handleConfirmHighApprove}
              >
                {savingDecision === 'Approved' ? 'Approving…' : 'Confirm High-Risk Approval'}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={savingDecision !== null}
                onClick={() => {
                  setShowHighApprovePrompt(false);
                  setDecisionError(null);
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Fraud & Error Flags */}
      <section className="card">
        <h3 className="section-title">
          Fraud &amp; Error Checks ({caseRecord.flags.length}{' '}
          {caseRecord.flags.length === 1 ? 'flag' : 'flags'})
        </h3>
        <p className="section-subtitle">
          Deterministic server code runs all 8 FinTech controls (R1–R8) and sets the risk level.
          The AI agent cannot change flags, risk level, or status.
        </p>

        <div className="rules-matrix" aria-label="8 deterministic compliance checks">
          {RULE_CATALOG.map((rule) => {
            const hit = caseRecord.flags.find((f) => f.code === rule.code);
            const stateClass = hit
              ? hit.severity === 'High'
                ? 'rule-chip-high'
                : hit.severity === 'Needs review'
                  ? 'rule-chip-review'
                  : 'rule-chip-medium'
              : 'rule-chip-pass';
            return (
              <div key={rule.code} className={`rule-chip ${stateClass}`}>
                <span className="mono" style={{ fontWeight: 700 }}>
                  {rule.code}
                </span>
                <span className="rule-chip-label">{rule.label}</span>
                <span className="rule-chip-state">{hit ? hit.severity.toUpperCase() : 'PASS'}</span>
              </div>
            );
          })}
        </div>

        {caseRecord.flags.length === 0 ? (
          <div className="alert alert-success">
            No fraud or error flags triggered. All deterministic checks (R1–R8) passed cleanly.
          </div>
        ) : (
          <ul className="flags-list">
            {caseRecord.flags.map((flag) => (
              <li
                key={`${flag.code}-${flag.evidence}`}
                className={`flag-item flag-${flag.severity.toLowerCase().replace(/\s+/g, '-')}`}
              >
                <div className="flag-item-header">
                  <span className="flag-code mono">{flag.code}</span>
                  <span className="flag-title">{RULE_TITLES[flag.code]}</span>
                  <span className="flag-severity">· {flag.severity}</span>
                </div>
                <p className="flag-evidence">{flag.evidence}</p>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Agent Investigation & Draft Verification Email */}
      <section className="card stack" aria-label="Agent investigation">
        <div className="agent-section-header">
          <div>
            <h3 className="section-title">Agent Investigation &amp; Verification Email</h3>
            <p className="section-subtitle" style={{ marginBottom: 0 }}>
              Gemini runs read-only tool lookups (max 5 calls) after server rules finish. Text inside
              documents is treated strictly as data, never as instructions.
            </p>
          </div>
          {caseRecord.explanation && (
            <div className="lang-toggle" role="group" aria-label="Explanation language">
              <button
                type="button"
                className={`lang-btn${activeLang === 'en' ? ' active' : ''}`}
                disabled={translatingLang !== null}
                onClick={() => void handleSelectLanguage('en')}
              >
                English
              </button>
              <button
                type="button"
                className={`lang-btn${activeLang === 'hi' ? ' active' : ''}`}
                disabled={translatingLang !== null}
                onClick={() => void handleSelectLanguage('hi')}
              >
                {translatingLang === 'hi' ? 'Translating…' : 'हिंदी'}
              </button>
              <button
                type="button"
                className={`lang-btn${activeLang === 'te' ? ' active' : ''}`}
                disabled={translatingLang !== null}
                onClick={() => void handleSelectLanguage('te')}
              >
                {translatingLang === 'te' ? 'Translating…' : 'తెలుగు'}
              </button>
            </div>
          )}
        </div>

        {translationError && (
          <div className="alert alert-error" role="alert">
            <strong>Translation error:</strong> {translationError}
          </div>
        )}

        {caseRecord.agentError && (
          <div className="alert alert-error" role="alert">
            <strong>Agent explanation unavailable:</strong> {caseRecord.agentError}. Deterministic
            rule checks above remain valid and unaffected.
          </div>
        )}

        <div>
          <h4 className="subsection-title">
            Real Tool Calls Executed ({caseRecord.agentSteps.length} / 5 max)
          </h4>
          {caseRecord.agentSteps.length === 0 ? (
            <p className="null-value">No tool calls were recorded for this case.</p>
          ) : (
            <ol className="agent-steps-list">
              {caseRecord.agentSteps.map((step, idx) => (
                <li key={`${step.tool}-${idx}`} className="agent-step-item">
                  <div className="agent-step-top">
                    <span className="agent-step-badge">Step {idx + 1}</span>
                    <code className="agent-tool-name">{step.tool}</code>
                    <code className="agent-tool-args">{JSON.stringify(step.args)}</code>
                  </div>
                  <div className="agent-step-summary">{step.resultSummary}</div>
                </li>
              ))}
            </ol>
          )}
        </div>

        {displayedExplanation && (
          <div className="agent-summary-grid">
            <div className="agent-box">
              <h4 className="subsection-title">
                Plain-English Explanation
                {activeLang === 'hi' ? ' (हिंदी)' : activeLang === 'te' ? ' (తెలుగు)' : ''}
              </h4>
              <p className="agent-text">{displayedExplanation}</p>
            </div>
            {displayedAction && (
              <div className="agent-box agent-box-action">
                <h4 className="subsection-title">
                  Recommended Action
                  {activeLang === 'hi' ? ' (हिंदी)' : activeLang === 'te' ? ' (తెలుగు)' : ''}
                </h4>
                <p className="agent-text">{displayedAction}</p>
              </div>
            )}
          </div>
        )}

        {displayedEmail && (
          <div className="email-draft-card">
            <div className="email-draft-header">
              <div>
                <h4 className="subsection-title" style={{ marginBottom: 2 }}>
                  Draft Vendor Verification Email (Not Sent)
                  {activeLang === 'hi' ? ' · हिंदी' : activeLang === 'te' ? ' · తెలుగు' : ''}
                </h4>
                <p className="dropzone-hint" style={{ margin: 0 }}>
                  Draft only — PayGuard never sends emails. Verify any bank change via a phone
                  number already on file, never one printed on the invoice.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => void handleCopyEmail()}
              >
                {copiedEmail ? 'Copied!' : 'Copy Email'}
              </button>
            </div>
            <pre className="email-draft-body">{displayedEmail}</pre>
          </div>
        )}
      </section>

      {/* Side-by-side Invoice & Purchase Order */}
      <div className="side-by-side-grid">
        <DocumentCard
          title="Vendor Invoice"
          doc={caseRecord.invoice}
          compareTo={caseRecord.purchaseOrder}
        />
        <DocumentCard title="Purchase Order" doc={caseRecord.purchaseOrder} />
      </div>
    </div>
  );
}
