import { PublicExtractedDocument } from '../types';

function formatInr(amount: number | null): string {
  if (amount === null || Number.isNaN(amount)) return '—';
  return `₹${amount.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function renderValue(value: string | null, mono = false) {
  if (value === null) {
    return <span className="null-value">Missing (null)</span>;
  }
  return <span className={mono ? 'mono' : undefined}>{value}</span>;
}

interface DocumentCardProps {
  title: string;
  doc: PublicExtractedDocument;
}

export function DocumentCard({ title, doc }: DocumentCardProps) {
  return (
    <section className="card doc-card">
      <div className="doc-card-header">
        <div>
          <h3 className="section-title" style={{ margin: 0 }}>
            {title}
          </h3>
          <p className="doc-card-subtitle">
            {doc.documentNumber ? `Document #${doc.documentNumber}` : 'Document number missing'}
          </p>
        </div>
        <span className="doc-type-pill">
          {doc.type === 'invoice' ? 'INVOICE' : 'PURCHASE ORDER'}
        </span>
      </div>

      <dl className="field-grid">
        <div className="field-row">
          <dt>Vendor Name</dt>
          <dd>{renderValue(doc.vendorName)}</dd>
        </div>
        <div className="field-row">
          <dt>GSTIN</dt>
          <dd>{renderValue(doc.gstin, true)}</dd>
        </div>
        <div className="field-row">
          <dt>Document No.</dt>
          <dd>{renderValue(doc.documentNumber, true)}</dd>
        </div>
        <div className="field-row">
          <dt>Date</dt>
          <dd>{renderValue(doc.date)}</dd>
        </div>
        <div className="field-row">
          <dt>Bank Account</dt>
          <dd>{renderValue(doc.bankAccount, true)}</dd>
        </div>
        <div className="field-row">
          <dt>IFSC Code</dt>
          <dd>{renderValue(doc.ifsc, true)}</dd>
        </div>
      </dl>

      <div className="line-items-section">
        <h4 className="subsection-title">Line Items ({doc.lineItems.length})</h4>
        {doc.lineItems.length === 0 ? (
          <p className="null-value">No line items extracted.</p>
        ) : (
          <div className="table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Description</th>
                  <th className="num">Qty</th>
                  <th className="num">Unit Price</th>
                  <th className="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {doc.lineItems.map((item, idx) => (
                  <tr key={`${item.description ?? 'item'}-${idx}`}>
                    <td>{renderValue(item.description)}</td>
                    <td className="num">
                      {item.quantity === null ? (
                        <span className="null-value">null</span>
                      ) : (
                        item.quantity
                      )}
                    </td>
                    <td className="num">
                      {item.unitPrice === null ? (
                        <span className="null-value">null</span>
                      ) : (
                        formatInr(item.unitPrice)
                      )}
                    </td>
                    <td className="num">
                      {item.amount === null ? (
                        <span className="null-value">null</span>
                      ) : (
                        formatInr(item.amount)
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="totals-box">
        <div className="totals-row">
          <span>Subtotal</span>
          <span className="mono">
            {doc.subtotal === null ? <span className="null-value">null</span> : formatInr(doc.subtotal)}
          </span>
        </div>
        <div className="totals-row">
          <span>Tax / GST</span>
          <span className="mono">
            {doc.tax === null ? <span className="null-value">null</span> : formatInr(doc.tax)}
          </span>
        </div>
        <div className="totals-row totals-grand">
          <span>Grand Total</span>
          <span className="mono">
            {doc.total === null ? <span className="null-value">null</span> : formatInr(doc.total)}
          </span>
        </div>
      </div>
    </section>
  );
}
