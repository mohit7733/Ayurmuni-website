import { Download } from 'lucide-react';
import { Button } from '../ui';
import { formatRupee } from '../../home/catalog';
import '../../design/payment-docs.css';

const openDocument = (url) => {
  const href = String(url || '').trim();
  if (!href) return;
  const link = document.createElement('a');
  link.href = href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  link.remove();
};

/**
 * Invoice and receipt actions for one purchase.
 * Receipt downloads render only for payment rows that include a file URL.
 */
export default function PaymentDocumentActions({
  access,
  onInvoice,
  invoiceLoading = false,
  showRefund = true,
  showPayments = true,
  size = 'sm',
}) {
  if (!access) return null;
  const downloads = access.receiptDownloads || [];
  const payments = showPayments && (access.receipts || []).length > 1 ? access.receipts : [];
  const refund = showRefund ? access.refund : null;
  if (!access.showInvoice && !downloads.length && !payments.length && !refund) return null;

  return (
    <div className="pay-docs">
      {access.showInvoice ? (
        <Button
          variant="secondary"
          size={size}
          leadingIcon={<Download size={14} aria-hidden />}
          loading={invoiceLoading}
          onClick={onInvoice}
        >
          Download invoice
        </Button>
      ) : null}
      {downloads.map((row, index) => (
        <Button
          key={row.id}
          variant="secondary"
          size={size}
          leadingIcon={<Download size={14} aria-hidden />}
          onClick={() => openDocument(row.url)}
        >
          {downloads.length > 1 ? `Download receipt ${index + 1}` : 'Download receipt'}
        </Button>
      ))}
      {payments.length ? (
        <ul className="pay-docs__list">
          {payments.map((row, index) => (
            <li key={`${row.id}-${index}`} className="pay-docs__row">
              <span>{row.label || 'Payment'}</span>
              <strong>{row.amount != null ? formatRupee(row.amount) : ''}</strong>
            </li>
          ))}
        </ul>
      ) : null}
      {refund ? (
        <p className="pay-docs__note">
          {refund.label}
          {refund.amount != null ? ` · ${formatRupee(refund.amount)}` : ''}
          {refund.status ? ` · ${String(refund.status).replace(/_/g, ' ')}` : ''}
        </p>
      ) : null}
    </div>
  );
}
