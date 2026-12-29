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
  compareTo?: PublicExtractedDocument;
}

export function DocumentCard({ title, doc, compareTo }: DocumentCardProps) {
  const isDiff = (a: string | number | null, b: string | number | null | undefined) => {
    if (!compareTo || b === undefined) return false;
    if (a === null && b === null) return false;
    return String(a ?? '').trim().toUpperCase() !== String(b ?? '').trim().toUpperCase();
  };

  const bankDiff = isDiff(doc.bankAccount, compareTo?.bankAccount);
  const ifscDiff = isDiff(doc.ifsc, compareTo?.ifsc);
  const gstinDiff = isDiff(doc.gstin, compareTo?.gstin);
  const totalDiff =
    compareTo !== undefined &&
    doc.total !== null &&
    compareTo.total !== null &&
    Math.abs(doc.total - compareTo.total) > 1;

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
        <div className={`field-row${gstinDiff ? ' field-mismatch' : ''}`}>
          <dt>
            GSTIN {gstinDiff && <span className="diff-tag">Differs</span>}
          </dt>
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
        <div className={`field-row${bankDiff ? ' field-mismatch' : ''}`}>
          <dt>
            Bank Account {bankDiff && <span className="diff-tag">Mismatch</span>}
          </dt>
          <dd>{renderValue(doc.bankAccount, true)}</dd>
        </div>
        <div className={`field-row${ifscDiff ? ' field-mismatch' : ''}`}>
          <dt>
            IFSC Code {ifscDiff && <span className="diff-tag">Mismatch</span>}
          </dt>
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
                {doc.lineItems.map((item, idx) => {
                  const poMatch = compareTo?.lineItems[idx];
                  const priceHigher =
                    poMatch?.unitPrice !== null &&
                    poMatch?.unitPrice !== undefined &&
                    item.unitPrice !== null &&
                    item.unitPrice > poMatch.unitPrice + 0.001;
                  const qtyHigher =
                    poMatch?.quantity !== null &&
                    poMatch?.quantity !== undefined &&
                    item.quantity !== null &&
                    item.quantity > poMatch.quantity + 0.001;
                  return (
                    <tr
                      key={`${item.description ?? 'item'}-${idx}`}
                      className={priceHigher || qtyHigher ? 'row-mismatch' : undefined}
                    >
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
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className={`totals-box${totalDiff ? ' totals-mismatch' : ''}`}>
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
          <span>
            Grand Total {totalDiff && <span className="diff-tag">Differs from PO</span>}
          </span>
          <span className="mono">
            {doc.total === null ? <span className="null-value">null</span> : formatInr(doc.total)}
          </span>
        </div>
      </div>
    </section>
  );
}
