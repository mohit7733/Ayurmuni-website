import { contentHref } from '../site/contentLinks';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Download, Printer, ReceiptText, ShieldCheck } from 'lucide-react';
import AppShell from '../components/AppShell';
import ShareButton from '../components/ShareButton';
import { Button } from '../components/ui';
import {
  ActionStack,
  DetailCard,
  DetailEmpty,
  DetailLayout,
  DetailPage,
  DetailSkeleton,
  DetailTop,
  InfoGrid,
  PersonCard,
  StatusPill,
  SummaryRows,
} from '../components/detail/Detail';
import { formatDoctorDisplayName } from '../consult/appointmentUtils';
import { doctorDisplayName, doctorImage, formatDoctorSpecialization } from '../consult/doctors';
import { formatConsultationAmount } from '../home/catalog';
import { showSuccessToast } from '../config/key';
import { requireAuth } from '../services/guestAuth';
import { getAppointmentDetail, getMedicalReceipt } from '../services/consultService';
import { getMyPackages, loadConsultPackages } from '../services/packageService';
import { readPlanPage } from '../utils/planUtils';
import {
  buildConsultationReceiptBillRows,
  extractConsultationPayment,
  mergeReceiptPayment,
  parseConsultationReceiptBreakdown,
  receiptBreakdownIsIncomplete,
} from '../utils/consultationReceiptUtils';
import { saveBrowserFile } from '../utils/prescriptionDetailUtils';
import { buildReceiptDocument, consultationInvoiceDate, formatInvoiceDate } from '../documents/documentData';
import { readInvoiceCode } from '../documents/invoiceCode';
import { resolveDocumentAccess } from '../payment/documentAccess';
import PaymentDocumentActions from '../components/payment/PaymentDocumentActions';
import { printDocumentHtml, renderDocumentHtml } from '../documents/documentHtml';
import { createDocumentPdfBytes } from '../documents/documentPdf';

const COMPANY = 'TruIndyaWellness Private Limited';

const formatReceiptDate = (value) => formatInvoiceDate(value);

const specializationOf = (receipt) =>
  formatDoctorSpecialization(receipt?.info) ||
  (Array.isArray(receipt?.info?.doctor_specialization)
    ? receipt.info.doctor_specialization.join(', ')
    : receipt?.info?.doctor_specialization || '');

const isReceiptTaxRow = (row) =>
  /^(gst|igst|cgst|sgst|ugst)(_amount)?$/i.test(String(row?.key || '')) ||
  /^(gst|igst|cgst|sgst|ugst)\b/i.test(String(row?.label || ''));

const isReceiptFeeRow = (row) =>
  row?.key === 'consultation_fee' || row?.key === 'consultation_fees' || row?.key === 'consultation';

const buildReceiptText = (receipt, breakdown) => {
  const specialization = specializationOf(receipt);
  const doctorName = receipt?.info?.doctor_name || receipt?.doctor_name || 'Doctor';
  const statusLabel = breakdown.paymentStatus
    ? breakdown.paymentStatus.charAt(0).toUpperCase() + breakdown.paymentStatus.slice(1)
    : '';
  return [
    'AyurMuni',
    COMPANY,
    'INVOICE',
    '----------------------------------------',
    readInvoiceCode(receipt) ? `Invoice No.: ${readInvoiceCode(receipt)}` : '',
    `Date: ${formatReceiptDate(consultationInvoiceDate(receipt))}`,
    `Patient: ${receipt?.patient_name || '-'}`,
    `Payment Method: ${breakdown.paymentMethod}`,
    breakdown.packageName ? `Package: ${breakdown.packageName}` : '',
    breakdown.packageId ? `Package ID: ${breakdown.packageId}` : '',
    statusLabel ? `Payment Status: ${statusLabel}` : '',
    breakdown.bank ? `Bank: ${breakdown.bank}` : '',
    breakdown.paymentId ? `Payment ID: ${breakdown.paymentId}` : '',
    breakdown.orderId ? `Order ID: ${breakdown.orderId}` : '',
    breakdown.bankTransactionId ? `Bank Transaction ID: ${breakdown.bankTransactionId}` : '',
    `Doctor: ${doctorName}`,
    specialization ? `Specialization: ${specialization}` : '',
    '----------------------------------------',
    ...buildConsultationReceiptBillRows(breakdown)
      .filter((row) => !isReceiptTaxRow(row) && row.key !== 'package' && !/covered by package/i.test(row.label))
      .map((row) => {
        const label = isReceiptFeeRow(row) ? 'Online Consultation' : row.label;
        return `${label}: ${row.effect === 'subtract' ? '− ' : ''}${formatConsultationAmount(row.amount) || '₹0'}`;
      }),
    `IGST${breakdown.gstPercent > 0 ? ` ${Number(breakdown.gstPercent)}%` : ''}: ${formatConsultationAmount(breakdown.gstAmount) || '₹0'}`,
    `Grand Total: ${formatConsultationAmount(breakdown.packageVisit ? breakdown.consultationFee - breakdown.discount + breakdown.platformFee + breakdown.convenienceFee + breakdown.gstAmount + breakdown.administrativeCharges + breakdown.digitalReportAccess : breakdown.totalPaid) || '₹0'}`,
    breakdown.packageVisit ? 'Amount due: ₹0' : '',
    '----------------------------------------',
    'THIS IS A COMPUTER GENERATED INVOICE. NO SIGNATURE IS REQUIRED.',
  ]
    .filter(Boolean)
    .join('\n');
};

export default function MedicalReceipt() {
  const { consultationId = '' } = useParams();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [receipt, setReceipt] = useState(null);

  const fetchReceipt = useCallback(async () => {
    if (!consultationId) {
      showSuccessToast('Consultation id missing', 'error');
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const response = await getMedicalReceipt(consultationId);
      if (response?.success === false) {
        showSuccessToast(response?.message || 'Invoice not found', 'error');
        setReceipt(null);
      } else {
        let data = response?.data ?? null;
        if (data) {
          const first = parseConsultationReceiptBreakdown(data);
          const needsFees = receiptBreakdownIsIncomplete(first);
          const needsName = Boolean(first.packageId) && !first.packageName;
          const needsPaymentDate = !consultationInvoiceDate(data);
          if (needsFees || needsName || needsPaymentDate) {
            try {
              const extra = await getAppointmentDetail(consultationId);
              const payment = extractConsultationPayment(extra);
              if (payment) data = mergeReceiptPayment(data, payment);
            } catch {
              /* keep the receipt payload we already have */
            }
          }
          const named = parseConsultationReceiptBreakdown(data);
          const catalogId = String(
            data?.package?.package_id ||
              data?.payment_information?.package_id ||
              data?.payment?.package_id ||
              '',
          ).trim();
          if (
            named.packageId &&
            (!named.packageName || (named.packageVisit && !(named.gstAmount > 0)) || !consultationInvoiceDate(data))
          ) {
            try {
              const planRes = named.packageId ? await getMyPackages({ id: named.packageId }) : null;
              const purchases = readPlanPage(planRes).list;
              const single =
                planRes?.success !== false &&
                planRes?.data &&
                typeof planRes.data === 'object' &&
                !Array.isArray(planRes.data) &&
                !Array.isArray(planRes.data.results)
                  ? planRes.data
                  : null;
              const plan =
                purchases.find(
                  (item) =>
                    String(item?.id || '') === String(named.packageId) ||
                    String(item?.package_purchase_id || '') === String(named.packageId) ||
                    (catalogId && String(item?.package_id || '') === catalogId),
                ) ||
                purchases[0] ||
                single;
              const name = String(plan?.name || plan?.package_name_snapshot || '').trim();
              const bookedOn =
                plan?.booked_at ||
                plan?.booked_on ||
                plan?.booking_date ||
                plan?.purchased_at ||
                plan?.paid_at ||
                plan?.created_at ||
                plan?.starts_at ||
                '';
              let percent = Number(plan?.fees?.gst_percent ?? plan?.fees?.gstPercent);
              if (!(percent > 0) && catalogId) {
                const catalog = await loadConsultPackages().catch(() => []);
                const match = catalog.find((item) => String(item.id) === catalogId);
                percent = Number(match?.fees?.gstPercent);
              }
              const fee = named.consultationFee;
              const gst =
                named.gstAmount > 0
                  ? named.gstAmount
                  : percent > 0 && fee > 0
                    ? Math.round(fee * percent) / 100
                    : 0;
              if (name || gst > 0 || bookedOn) {
                data = {
                  ...data,
                  ...(gst > 0 ? { gst_amount: gst, gst_percent: percent > 0 ? percent : data?.gst_percent } : {}),
                  package: {
                    ...(data.package && typeof data.package === 'object' ? data.package : {}),
                    ...(name ? { name } : {}),
                    ...(bookedOn ? { booked_at: bookedOn } : {}),
                    package_purchase_id: named.packageId,
                  },
                };
              }
            } catch {
              /* id still shows without the plan name */
            }
          }
        }
        setReceipt(data);
      }
    } catch {
      showSuccessToast('Unable to load invoice', 'error');
      setReceipt(null);
    } finally {
      setLoading(false);
    }
  }, [consultationId]);

  useEffect(() => {
    (async () => {
      if (!(await requireAuth('Please login to view this invoice'))) return;
      fetchReceipt();
    })();
  }, [fetchReceipt]);

  const specialization = specializationOf(receipt);
  const doctorName = receipt?.info?.doctor_name || receipt?.doctor_name || 'Doctor';
  const doctor = receipt?.info || { doctor_name: doctorName };
  const parsed = receipt ? parseConsultationReceiptBreakdown(receipt) : null;
  const breakdown = parsed
    ? {
        ...parsed,
        paymentMethod: /^(upi|cod|emi|nb)$/i.test(parsed.paymentMethod || '')
          ? parsed.paymentMethod.toUpperCase()
          : parsed.paymentMethod,
      }
    : null;
  const documentAccess = receipt
    ? resolveDocumentAccess(receipt, {
        kind: 'consultation',
        amount: breakdown?.totalPaid,
      })
    : null;
  const statusLabel =
    documentAccess?.statusLabel ||
    (breakdown?.paymentStatus
      ? breakdown.paymentStatus.charAt(0).toUpperCase() + breakdown.paymentStatus.slice(1)
      : '');
  const canDownloadInvoice = Boolean(documentAccess?.showInvoice);
  const invoiceTotal = breakdown
    ? Math.round(
        ((breakdown.consultationFee || 0) -
          (breakdown.discount || 0) +
          (breakdown.platformFee || 0) +
          (breakdown.convenienceFee || 0) +
          (breakdown.gstAmount || 0) +
          (breakdown.administrativeCharges || 0) +
          (breakdown.digitalReportAccess || 0)) *
          100,
      ) / 100
    : 0;
  const headlineAmount = breakdown?.packageVisit ? invoiceTotal : breakdown?.totalPaid || 0;
  const billRows = breakdown ? buildConsultationReceiptBillRows(breakdown) : [];
  const receiptText = receipt && breakdown ? buildReceiptText(receipt, breakdown) : '';
  const invoiceCode = receipt ? readInvoiceCode(receipt) : '';

  const receiptFileStem = () =>
    `Invoice_${String(readInvoiceCode(receipt) || receipt?.consultation_id || 'invoice').replace(
      /[^a-zA-Z0-9._-]/g,
      '_',
    )}`;

  const downloadReceipt = async () => {
    if (!receipt || pdfBusy) {
      if (!receipt) showSuccessToast('Invoice data not loaded yet', 'error');
      return;
    }
    setPdfBusy(true);
    try {
      const bytes = createDocumentPdfBytes(buildReceiptDocument(receipt));
      saveBrowserFile(new Blob([bytes], { type: 'application/pdf' }), `${receiptFileStem()}.pdf`);
    } catch (error) {
      showSuccessToast(error?.message || 'Unable to download invoice', 'error');
    } finally {
      setPdfBusy(false);
    }
  };

  const printReceipt = async () => {
    if (!receipt || pdfBusy) {
      if (!receipt) showSuccessToast('Invoice data not loaded yet', 'error');
      return;
    }
    setPdfBusy(true);
    try {
      const title = readInvoiceCode(receipt) ? `Invoice ${readInvoiceCode(receipt)}` : 'Invoice';
      const html = renderDocumentHtml(buildReceiptDocument(receipt), title);
      if (await printDocumentHtml(html)) return;
      window.print();
    } catch (error) {
      showSuccessToast(error?.message || 'Unable to print invoice', 'error');
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <AppShell tab="profile">
      <DetailPage className="dx-page--print">
        <DetailTop
          backLabel="Back"
          actions={
            receipt ? (
              <ShareButton
                title="Invoice - Ayurmuni"
                text={receiptText}
                url={window.location.href}
                variant="soft"
                size="sm"
              />
            ) : null
          }
        />

        {loading ? (
          <DetailSkeleton media={false} label="Loading invoice" />
        ) : !receipt ? (
          <DetailEmpty
            icon={ReceiptText}
            title="Invoice not found"
            text="This invoice isn't available yet. Invoices appear once the consultation payment is confirmed."
            action={<Button onClick={() => navigate('/profile/appointments')}>My appointments</Button>}
          />
        ) : (
          <DetailLayout
            aside={
              <>
                <DetailCard id="receipt-actions" title="Save or share" icon={Download}>
                  {canDownloadInvoice ? (
                    <ActionStack>
                      <Button
                        leadingIcon={<Download size={16} aria-hidden />}
                        loading={pdfBusy}
                        onClick={downloadReceipt}
                      >
                        Download invoice
                      </Button>
                      <Button
                        variant="secondary"
                        leadingIcon={<Printer size={16} aria-hidden />}
                        loading={pdfBusy}
                        onClick={printReceipt}
                      >
                        Print
                      </Button>
                      {documentAccess.receiptDownloads.length ? (
                        <PaymentDocumentActions
                          access={{ ...documentAccess, showInvoice: false, refund: null }}
                          showPayments={false}
                          showRefund={false}
                        />
                      ) : null}
                    </ActionStack>
                  ) : (
                    <p className="dx-note">
                      Invoice download is available after this payment is successful.
                    </p>
                  )}
                  {documentAccess?.refund ? (
                    <p className="pay-docs__note">
                      {documentAccess.refund.label}
                      {documentAccess.refund.amount != null
                        ? ` · ${formatConsultationAmount(documentAccess.refund.amount)}`
                        : ''}
                    </p>
                  ) : null}
                </DetailCard>
                <p className="dx-note">
                  <ShieldCheck size={14} aria-hidden />
                  Valid for insurance and reimbursement claims. Keep it with your prescription.
                </p>
              </>
            }
          >
            <article className="dx-doc" aria-labelledby="receipt-title">
              <header className="dx-doc__head">
                <img className="dx-doc__logo" src="/images/FinalLogo.webp" alt="" />
                <div className="dx-doc__brand">
                  <strong>AyurMuni</strong>
                  <span>{COMPANY}</span>
                </div>
                {statusLabel ? (
                  <StatusPill status={breakdown.paymentStatus || statusLabel}>{statusLabel}</StatusPill>
                ) : null}
              </header>

              <div className="dx-doc__title">
                <p className="dx-eyebrow">Invoice</p>
                <h1 id="receipt-title" className="dx-title">
                  {formatConsultationAmount(headlineAmount)}
                </h1>
                <span className="dx-doc__sub">
                  {invoiceCode ? `${invoiceCode} · ` : ''}
                  {consultationInvoiceDate(receipt) ? formatReceiptDate(consultationInvoiceDate(receipt)) : ''}
                </span>
              </div>

              <InfoGrid
                items={[
                  { label: 'Invoice code', value: invoiceCode },
                  { label: 'Patient', value: receipt?.patient_name || '—' },
                  { label: 'Payment method', value: breakdown.paymentMethod },
                  { label: 'Package', value: breakdown.packageName },
                  { label: 'Package ID', value: breakdown.packageId },
                  { label: 'Bank', value: breakdown.bank },
                  { label: 'Payment ID', value: breakdown.paymentId },
                  { label: 'Order ID', value: breakdown.orderId },
                  { label: 'Bank transaction', value: breakdown.bankTransactionId },
                ]}
              />

              <div className="dx-doc__section">
                <p className="dx-doc__label">Consulting doctor</p>
                <PersonCard
                  image={doctorImage(doctor) || receipt?.info?.doctor_image}
                  name={formatDoctorDisplayName(doctorDisplayName(doctor) || doctorName)}
                  role={specialization}
                  onClick={
                    receipt?.info?.doctor_id
                      ? () => navigate(contentHref('doctor', receipt.info.doctor_id))
                      : undefined
                  }
                />
              </div>

              <div className="dx-doc__section">
                <p className="dx-doc__label">Item details</p>
                <SummaryRows
                  rows={billRows
                    .filter((row) => !isReceiptTaxRow(row) && row.key !== 'package' && !/covered by package/i.test(row.label))
                    .map((row) => ({
                      label: isReceiptFeeRow(row) ? 'Online Consultation' : row.label,
                      value:
                        row.effect === 'subtract'
                          ? `− ${formatConsultationAmount(row.amount) || '₹0'}`
                          : formatConsultationAmount(row.amount) || '₹0',
                      tone: row.effect === 'subtract' ? 'success' : undefined,
                    }))}
                />
                <p className="dx-doc__label">Tax breakdown</p>
                <SummaryRows
                  rows={[
                    {
                      label: 'IGST',
                      value: (
                        <span className="dx-tax">
                          {breakdown.gstPercent > 0 ? <span>{Number(breakdown.gstPercent)}%</span> : null}
                          <span>{formatConsultationAmount(breakdown.gstAmount) || '₹0'}</span>
                        </span>
                      ),
                    },
                  ]}
                  total={{
                    label: 'Grand total',
                    value: formatConsultationAmount(breakdown.packageVisit ? invoiceTotal : breakdown.totalPaid) || '₹0',
                  }}
                />
                {breakdown.packageVisit ? (
                  <SummaryRows rows={[{ label: 'Amount due', value: '₹0' }]} />
                ) : null}
              </div>

              <footer className="dx-doc__foot">
                This is a computer generated invoice. No signature is required.
              </footer>
            </article>
          </DetailLayout>
        )}
      </DetailPage>
    </AppShell>
  );
}
