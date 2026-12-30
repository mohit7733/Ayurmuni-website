import { contentHref } from '../site/contentLinks';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  ClipboardList,
  Download,
  FileText,
  Heart,
  History,
  Leaf,
  Package,
  Phone,
  Pill,
  Share2,
  Stethoscope,
  User,
  Users,
  X,
} from 'lucide-react';
import AppShell from '../components/AppShell';
import CartFloat from '../components/CartFloat';
import {
  formatAppointmentTimeLabel,
  formatDoctorDisplayName,
} from '../consult/appointmentUtils';
import { doctorDisplayName, doctorExperience, doctorImage, getDoctorId } from '../consult/doctors';
import { resolveDietImage } from '../diet/utils';
import { formatPaymentStatusLabel, getPaymentBreakdown } from '../utils/paymentHistoryUtils';
import { showSuccessToast } from '../config/key';
import { isAuthenticated } from '../services/guestAuth';
import { downloadPrescriptionFile, getAppointmentDetail } from '../services/consultService';
import { formatPrescriptionId } from '../utils/formatDisplayId';
import { catalogHref } from '../site/catalogLinks';
import { createPlainTextPdfBytes } from '../utils/plainPdf';
import { buildPrescriptionDocument } from '../documents/documentData';
import { printDocumentHtml, renderDocumentHtml } from '../documents/documentHtml';
import {
  buildPrescriptionDownloadText,
  consultationHasPrescription,
  formatIssuedLabel,
  getAllergiesList,
  getDiagnosisText,
  getDoctorLocationLine,
  getDoList,
  getDontList,
  getFamilyHistoryText,
  getFollowUpInfo,
  getGynaecologicalLines,
  formatDiscountOff,
  getMedicineDiscountPercent,
  getMedicineGstPercent,
  getMedicineItems,
  getMedicineMrp,
  getMedicineQuantity,
  getMedicineScheduleChips,
  getMedicineUnitPrice,
  mergeMedicineItems,
  getPastIllnessText,
  getPaymentAmount,
  getPersonalHistoryLines,
  getRecommendedCarePlans,
  getRecommendedDietPlans,
  getSuggestionList,
  getSymptomDescription,
  normalizePrescriptionPayload,
  saveBrowserFile,
} from '../utils/prescriptionDetailUtils';
import '../design/pages/doctor-slip.css';
import { nameInitial } from '../utils/initials';

const firstId = (...values) => {
  for (const value of values) {
    const id = String(value ?? '').trim();
    if (id && id !== 'null' && id !== 'undefined') return id;
  }
  return '';
};

const medicineVariantId = (medicine) => {
  const product = medicine?.product;
  const variant = medicine?.variant || medicine?.product_variant;
  const firstVariant = Array.isArray(product?.variants) ? product.variants[0] : null;
  return firstId(
    medicine?.variant_id,
    medicine?.product_variant_id,
    medicine?.variantId,
    variant?.variant_id,
    variant?.id,
    product?.variant_id,
    product?.default_variant_id,
    firstVariant?.variant_id,
    firstVariant?.id,
    medicine?.medicine_id,
    medicine?.medicine?.id,
    medicine?.product_id,
    product?.id,
  );
};

const medicineImage = (medicine) => {
  const product = medicine?.product || medicine?.medicine || {};
  const media = Array.isArray(product?.media) ? product.media[0] : product?.media;
  return (
    medicine?.image ||
    medicine?.medicine_image ||
    medicine?.medicine_image_url ||
    medicine?.image_url ||
    medicine?.thumbnail ||
    product?.image ||
    product?.image_url ||
    media?.url ||
    media?.file ||
    ''
  );
};

const dietImage = (diet) => {
  const nested = diet?.diet_plan || diet?.plan || {};
  return resolveDietImage({
    ...nested,
    ...diet,
    diet_plan_gallery: diet?.diet_plan_gallery || nested?.diet_plan_gallery || diet?.gallery,
    diet_gallery: diet?.diet_gallery || nested?.diet_gallery,
    image_url: diet?.image_url || diet?.thumbnail_url || nested?.image_url || nested?.thumbnail_url,
    cover_image: diet?.cover_image || nested?.cover_image,
    thumbnail_url: diet?.thumbnail_url || nested?.thumbnail_url,
  });
};

/** App prescription amounts keep two decimals, including whole rupees. */
const rxAmount = (value) => {
  const n = Number(value);
  if (!Number.isFinite(n)) return '';
  const sign = n < 0 ? '-' : '';
  return `${sign}₹${Math.abs(n).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

const SectionLabel = ({ icon: Icon, title }) => (
  <div className="rx-screen__label">
    <span className="rx-screen__label-icon" aria-hidden>
      <Icon size={15} />
    </span>
    <h2>{title}</h2>
  </div>
);

const FindingRow = ({ icon: Icon, label, value, alert = false }) => (
  <div className={`rx-screen__finding${alert ? ' is-alert' : ''}`}>
    <span aria-hidden>
      <Icon size={14} />
    </span>
    <div>
      <p>{label}</p>
      <strong>{capitalize(value)}</strong>
    </div>
  </div>
);

const capitalize = (value) => {
  const text = String(value || '').trim();
  if (!text) return '';
  return text.charAt(0).toUpperCase() + text.slice(1);
};

const ExpandableList = ({ title, items, tone }) => {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? items : items.slice(0, 2);
  const canToggle = items.length > 2;
  const Icon = tone === 'do' ? Check : X;
  const ToggleIcon = expanded ? ChevronUp : ChevronDown;
  return (
    <div className={`rx-screen__advice rx-screen__advice--${tone}`}>
      <div className="rx-screen__advice-head">
        <span aria-hidden>
          <Icon size={14} />
        </span>
        <strong>{title}</strong>
      </div>
      <ul>
        {shown.map((item, index) => (
          <li key={`${title}-${index}`}>{item}</li>
        ))}
      </ul>
      {canToggle ? (
        <button type="button" onClick={() => setExpanded((v) => !v)}>
          {expanded ? 'Read less' : `Read more (+${items.length - 2})`}
          <ToggleIcon size={14} aria-hidden />
        </button>
      ) : null}
    </div>
  );
};

export default function PrescriptionDetail() {
  const { lookupId: routeId = '' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const params = location.state || {};
  const lookupId = String(
    routeId ||
      params.appointment_id ||
      params.consultation_id ||
      params.PrisData?.appointment_id ||
      params.PrisData?.consultation_id ||
      '',
  ).trim();

  const [loading, setLoading] = useState(true);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [payload, setPayload] = useState(
    params.PrisData
      ? { ...params.PrisData, doctor: params.doctorData || params.PrisData?.doctor }
      : null,
  );
  const hasSeedData = useMemo(() => consultationHasPrescription(params.PrisData), []);

  const fetchPrescription = useCallback(async () => {
    if (!lookupId) {
      if (!params.PrisData) showSuccessToast('Appointment id missing', 'error');
      setLoading(false);
      return;
    }
    try {
      if (!hasSeedData) setLoading(true);
      const res = await getAppointmentDetail(
        {
          appointment_id: params.appointment_id || lookupId,
          consultation_id: params.consultation_id || lookupId,
        },
        { auth: await isAuthenticated() },
      );
      if (!res?.success) {
        if (!hasSeedData) {
          const message = String(res?.message || '');
          const asksForLogin =
            res?.status === 401 || /log in|login|authentication/i.test(message);
          if (!asksForLogin) showSuccessToast(message || 'Prescription not found', 'error');
          if (!params.PrisData) setPayload(null);
        }
        return;
      }
      setPayload(res?.data ?? null);
    } catch {
      if (!hasSeedData) showSuccessToast('Unable to load prescription', 'error');
    } finally {
      setLoading(false);
    }
  }, [lookupId, hasSeedData]);

  useEffect(() => {
    fetchPrescription();
  }, [fetchPrescription]);

  const normalized = useMemo(() => normalizePrescriptionPayload(payload), [payload]);
  const doctor = normalized.doctor || params.doctorData || null;
  const patient = normalized.patient || payload?.appointment?.patient || payload?.patient || null;
  const prescription = normalized.prescription;
  const appointment = normalized.appointment || payload?.appointment || null;
  const medicines = getMedicineItems(prescription);
  const medicineTotal = medicines.reduce((sum, medicine) => {
    const unit = getMedicineUnitPrice(medicine);
    return unit != null ? sum + unit * getMedicineQuantity(medicine) : sum;
  }, 0);
  const dietPlans = getRecommendedDietPlans(payload);
  const carePlans = getRecommendedCarePlans(payload);
  const doItems = getDoList(prescription);
  const dontItems = getDontList(prescription);
  const suggestions = getSuggestionList(prescription);
  const doctorLocation = getDoctorLocationLine(doctor);
  const doctorId = getDoctorId(doctor);
  const hasContent = consultationHasPrescription(payload);
  const paymentAmount = getPaymentAmount(payload);
  const paymentBreakdown = getPaymentBreakdown(payload, payload?.payment, appointment);
  const paymentLines = paymentBreakdown?.lines || [];
  const diagnosisText = getDiagnosisText(prescription);
  const prescriptionCode = formatPrescriptionId(
    prescription?.prescription_code || prescription?.id || normalized.prescriptionId,
  );
  const symptomText = getSymptomDescription(prescription);
  const allergies = getAllergiesList(prescription);
  const pastIllnessText = getPastIllnessText(prescription);
  const familyHistoryText = getFamilyHistoryText(prescription);
  const personalHistory = getPersonalHistoryLines(prescription);
  const gynaecological = getGynaecologicalLines(prescription);
  const followUp = getFollowUpInfo(prescription, appointment);
  const paymentStatus = String(
    payload?.payment?.status ||
      payload?.payment?.payment_status ||
      appointment?.payment?.status ||
      appointment?.payment?.payment_status ||
      '',
  ).trim();
  const doctorPhone = doctor?.phone || doctor?.mobile || doctor?.contact_number || '';
  const diseaseTags = Array.isArray(doctor?.health_diseases)
    ? doctor.health_diseases.map((d) => d?.name).filter(Boolean).slice(0, 4)
    : [];
  const specialization = Array.isArray(doctor?.doctor_specialization)
    ? doctor.doctor_specialization.filter(Boolean).join(', ')
    : doctor?.doctor_specialization ||
      doctor?.specialization ||
      doctor?.speciality ||
      diseaseTags.slice(0, 2).join(' · ') ||
      '';
  const patientLine = [
    patient?.age != null ? `${patient.age} yrs` : '',
    patient?.gender ? capitalize(patient.gender) : '',
    patient?.relation ? capitalize(patient.relation) : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const visitLine = [
    appointment?.consultation_type ? capitalize(String(appointment.consultation_type).replace(/_/g, ' ')) : '',
    appointment?.start_time && appointment?.end_time
      ? `${formatAppointmentTimeLabel(appointment.start_time)} – ${formatAppointmentTimeLabel(appointment.end_time)}`
      : formatAppointmentTimeLabel(appointment?.start_time),
  ]
    .filter(Boolean)
    .join(' · ');
  const appointmentStatusRaw = String(
    appointment?.appointment_status_label ||
      appointment?.appointment_status ||
      payload?.appointment_status_label ||
      payload?.appointment_status ||
      appointment?.status ||
      '',
  )
    .replace(/_/g, ' ')
    .trim();
  const appointmentStatusLabel = appointmentStatusRaw
    ? appointmentStatusRaw.replace(/\b\w/g, (char) => char.toUpperCase())
    : '';
  const negativeVisit = /cancel|miss|no.?show|fail|reject|declin|expire|refused/i.test(
    appointmentStatusRaw,
  );
  const statusLabel = String(
    (negativeVisit && appointmentStatusLabel) ||
      prescription?.status ||
      normalized.status ||
      appointmentStatusLabel ||
      'issued',
  )
    .replace(/_/g, ' ')
    .trim()
    .replace(/\b\w/g, (char) => char.toUpperCase());
  const presentingComplaint = symptomText;

  const openDietPlan = (diet) => {
    const planId = diet?.diet_plan_id || diet?.id || diet?.plan_id || null;
    if (!planId) {
      showSuccessToast('Diet plan unavailable', 'error');
      return;
    }
    navigate(contentHref('diet', planId), {
      state: {
        item: {
          ...diet,
          id: planId,
          diet_plan_id: planId,
          name: diet?.name || diet?.title || 'Diet Plan',
        },
      },
    });
  };

  const openCarePlan = (plan) => {
    const planId = String(plan?.package_id || plan?.id || '').trim();
    if (!planId) {
      showSuccessToast('Care plan unavailable', 'error');
      return;
    }
    navigate(contentHref('package', planId));
  };

  const onShare = async () => {
    const message = [
      `Prescription ${prescriptionCode || ''}`.trim(),
      `Patient: ${patient?.patient_name || 'patient'}`,
      doctor?.doctor_name ? `Doctor: ${doctor.doctor_name}` : '',
      diagnosisText ? `Diagnosis: ${diagnosisText}` : '',
      medicines
        .map((m) => m?.medicine_name)
        .filter(Boolean)
        .join(', ')
        ? `Medicines: ${medicines.map((m) => m?.medicine_name).filter(Boolean).join(', ')}`
        : '',
    ]
      .filter(Boolean)
      .join('\n');
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Ayurmuni Prescription', text: message });
        return;
      }
      await navigator.clipboard.writeText(message);
      showSuccessToast('Prescription copied', 'success');
    } catch {
      // ignore cancel
    }
  };

  const onOrderMedicines = () => {
    navigate('/medicines');
  };

  /** Download PDF and Print PDF use the same official designed document. */
  const openOfficialPdf = async () => {
    if (downloadingPdf) return;
    const prescriptionId =
      normalized.prescriptionId ||
      String(prescription?.id || prescription?.prescription_id || '').trim();
    if (!prescriptionId) {
      showSuccessToast('Prescription id missing', 'error');
      return;
    }
    try {
      setDownloadingPdf(true);
      const response = await downloadPrescriptionFile(prescriptionId);
      if (!response?.success) throw new Error('Prescription PDF data not found');
      const code = formatPrescriptionId(
        response.prescriptionData?.prescription_code ||
          prescription?.prescription_code ||
          prescriptionId,
      ).replace(/[^a-zA-Z0-9._-]/g, '_');
      const fileName = `Ayurmuni_Prescription_${code}.pdf`;
      if (response.prescriptionData) {
        const downloadRx = response.prescriptionData.prescription ?? response.prescriptionData;
        const mergedPayload = {
          ...(payload ?? {}),
          ...response.prescriptionData,
          doctor: response.prescriptionData.doctor ?? payload?.doctor ?? params.doctorData,
          patient:
            response.prescriptionData.patient ??
            payload?.patient ??
            payload?.appointment?.patient,
          appointment: response.prescriptionData.appointment ?? payload?.appointment,
          payment:
            response.prescriptionData.payment ??
            payload?.payment ??
            payload?.appointment?.payment,
          prescription: {
            ...(prescription ?? {}),
            ...downloadRx,
            items: mergeMedicineItems(getMedicineItems(downloadRx), getMedicineItems(prescription ?? {})),
          },
          diets:
            response.prescriptionData.diets ?? payload?.diets ?? payload?.appointment?.diets,
          prescribe_package:
            response.prescriptionData.prescribe_package ??
            response.prescriptionData.prescription?.prescribe_package ??
            payload?.prescription?.prescribe_package ??
            payload?.prescribe_package,
        };
        // Designed prescription (same for Download PDF + Print PDF): print dialog -> "Save as PDF".
        const html = renderDocumentHtml(buildPrescriptionDocument(mergedPayload), `Prescription ${code}`);
        if (await printDocumentHtml(html)) return;
        const text = buildPrescriptionDownloadText(mergedPayload);
        saveBrowserFile(new Blob([createPlainTextPdfBytes(text)], { type: 'application/pdf' }), fileName);
        return;
      }
      if (response.data && !response.base64) {
        saveBrowserFile(new Blob([response.data], { type: 'application/pdf' }), fileName);
        return;
      }
      if (!response.base64) throw new Error('Prescription PDF data is empty');
      const binary = atob(String(response.base64).replace(/^data:application\/pdf;base64,/, ''));
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      saveBrowserFile(new Blob([bytes], { type: 'application/pdf' }), fileName);
    } catch (error) {
      showSuccessToast(error?.message || 'Unable to open prescription PDF', 'error');
    } finally {
      setDownloadingPdf(false);
    }
  };

  const doctorName = formatDoctorDisplayName(doctorDisplayName(doctor) || doctor?.doctor_name);
  const doctorPhoto = doctorImage(doctor);
  const doctorMeta = [
    doctorExperience(doctor),
    doctorLocation,
  ]
    .filter(Boolean)
    .join(' · ');
  const hasCode = prescriptionCode && prescriptionCode !== '-';
  const hasClinical = Boolean(
    presentingComplaint ||
      allergies.length ||
      pastIllnessText ||
      familyHistoryText ||
      personalHistory.length ||
      gynaecological.length,
  );

  return (
    <AppShell tab="profile" hideFooter>
      <div className="rx-screen">
        <header className="rx-screen__bar">
          <button type="button" className="rx-screen__back" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeft size={18} aria-hidden />
          </button>
          <h1>Prescription</h1>
          <div className="rx-screen__bar-actions">
            {hasContent ? (
              <button
                type="button"
                className="rx-screen__icon-btn"
                onClick={openOfficialPdf}
                disabled={downloadingPdf}
                aria-label="Download prescription"
              >
                <Download size={18} aria-hidden />
              </button>
            ) : null}
            {doctorId ? (
              <button
                type="button"
                className="rx-screen__history"
                onClick={() =>
                  navigate(contentHref('doctor', doctorId, '/history'), {
                    state: { doctorName: doctor?.doctor_name },
                  })
                }
              >
                History
              </button>
            ) : null}
          </div>
        </header>

        {loading && !payload ? (
          <p className="rx-screen__status">Loading prescription…</p>
        ) : !hasContent ? (
          <div className="rx-screen__empty">
            <span aria-hidden>
              <FileText size={28} />
            </span>
            <h2>No prescription yet</h2>
            <p>Medicines and advice will appear here once the doctor issues them.</p>
          </div>
        ) : (
          <>
            <div className="rx-screen__scroll">
              <article className="rx-screen__paper">
                <header className="rx-screen__letter">
                  <button
                    type="button"
                    className="rx-screen__doctor"
                    onClick={() => doctorId && navigate(contentHref('doctor', doctorId))}
                    disabled={!doctorId}
                  >
                    <span className="rx-screen__avatar" aria-hidden>
                      {doctorPhoto ? <img src={doctorPhoto} alt="" /> : nameInitial(doctorName, 'D')}
                    </span>
                    <span>
                      <strong>{doctorName}</strong>
                      {specialization ? <span className="rx-screen__spec">{specialization}</span> : null}
                      {doctorMeta ? <span>{doctorMeta}</span> : null}
                    </span>
                  </button>
                  <span className="rx-screen__mark" aria-hidden>
                    ℞
                  </span>
                </header>
                {diseaseTags.length ? (
                  <div className="rx-screen__tags">
                    {diseaseTags.map((tag) => (
                      <span key={tag}>{tag}</span>
                    ))}
                  </div>
                ) : null}
                <div className="rx-screen__patient">
                  <div>
                    <p>Patient</p>
                    <strong>{patient?.patient_name || 'Patient'}</strong>
                    {patientLine ? <span>{patientLine}</span> : null}
                    {visitLine ? <span>{visitLine}</span> : null}
                  </div>
                  <div className="rx-screen__meta">
                    {hasCode ? <strong>{prescriptionCode}</strong> : null}
                    <span>{formatIssuedLabel(normalized.issuedOn)}</span>
                    <em>{statusLabel}</em>
                    {!paymentLines.length && paymentAmount != null ? (
                      <span className="rx-screen__fee">{rxAmount(paymentAmount)}</span>
                    ) : null}
                    {!paymentLines.length && paymentStatus ? (
                      <span>{paymentStatus.replace(/_/g, ' ')}</span>
                    ) : null}
                  </div>
                </div>
              </article>

              {paymentLines.length ? (
                <section className="rx-screen__card">
                  <SectionLabel icon={ClipboardList} title="Payment Breakdown" />
                  {paymentBreakdown?.status ? (
                    <div className="rx-screen__pay-status">
                      <span>Status</span>
                      <strong>{formatPaymentStatusLabel(paymentBreakdown.status)}</strong>
                    </div>
                  ) : null}
                  <ul className="rx-screen__pay">
                    {paymentLines.map((line) => (
                      <li
                        key={line.key || line.label}
                        className={`${line.emphasize ? 'is-total' : ''}${line.muted ? ' is-muted' : ''}`}
                      >
                        <span>{line.label}</span>
                        <strong>{rxAmount(line.amount)}</strong>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              {hasClinical ? (
                <section className="rx-screen__card">
                  <SectionLabel icon={Stethoscope} title="Clinical Findings" />
                  {presentingComplaint ? (
                    <FindingRow icon={ClipboardList} label="Chief Complaint" value={presentingComplaint} />
                  ) : null}
                  {allergies.length ? (
                    <FindingRow icon={AlertCircle} label="Allergies" value={allergies.join(', ')} alert />
                  ) : null}
                  {pastIllnessText ? (
                    <FindingRow icon={History} label="Past Illness" value={pastIllnessText} />
                  ) : null}
                  {familyHistoryText ? (
                    <FindingRow icon={Users} label="Family History" value={familyHistoryText} />
                  ) : null}
                  {personalHistory.length ? (
                    <FindingRow icon={User} label="Personal History" value={personalHistory.join('\n')} />
                  ) : null}
                  {gynaecological.length ? (
                    <FindingRow icon={Heart} label="Gynaecological History" value={gynaecological.join('\n')} />
                  ) : null}
                </section>
              ) : null}

              {diagnosisText ? (
                <section className="rx-screen__diagnosis">
                  <div>
                    <Stethoscope size={16} aria-hidden />
                    <h2>Diagnosis & Advice</h2>
                  </div>
                  <p>{diagnosisText}</p>
                </section>
              ) : null}

              <section className="rx-screen__card">
                <SectionLabel icon={Pill} title="Prescribed Medicines" />
                {medicines.length === 0 ? (
                  <p className="rx-screen__note">No medicines prescribed</p>
                ) : (
                  <ul className="rx-screen__meds">
                    {medicines.map((medicine, index) => {
                      const chips = getMedicineScheduleChips(medicine).filter((chip) => chip.key !== 'qty');
                      const quantity = getMedicineQuantity(medicine);
                      const unitPrice = getMedicineUnitPrice(medicine);
                      const unitMrp = getMedicineMrp(medicine);
                      const lineTotal = unitPrice != null ? unitPrice * quantity : null;
                      const lineMrp = unitMrp != null ? unitMrp * quantity : null;
                      const discountLabel = formatDiscountOff(
                        getMedicineDiscountPercent(medicine, unitMrp, unitPrice),
                      );
                      const gstPercent = getMedicineGstPercent(medicine);
                      const image = medicineImage(medicine);
                      const subtitle =
                        medicine?.product_name || medicine?.brand_name || medicine?.composition || '';
                      const showSub =
                        !!subtitle &&
                        String(subtitle).toLowerCase() !== String(medicine?.medicine_name || '').toLowerCase();
                      const variantId = medicineVariantId(medicine);
                      return (
                        <li key={medicine?.id || `${medicine?.medicine_name}-${index}`}>
                          <button
                            type="button"
                            onClick={() => variantId && navigate(catalogHref({ ...medicine, variant_id: variantId }, '/products'))}
                            disabled={!variantId}
                          >
                            <span className="rx-screen__med-photo" aria-hidden>
                              {image ? <img src={image} alt="" /> : <Pill size={18} />}
                              <em>×{quantity}</em>
                            </span>
                            <span className="rx-screen__med-copy">
                              <strong>{medicine?.medicine_name || medicine?.product_name || 'Medicine'}</strong>
                              {showSub ? <small>{subtitle}</small> : null}
                              {chips.length ? (
                                <span className="rx-screen__schedule">
                                  {chips.map((chip) => (
                                    <span key={chip.key}>
                                      <small>{chip.caption}</small>
                                      {chip.label}
                                    </span>
                                  ))}
                                </span>
                              ) : null}
                              {medicine?.instruction ? (
                                <span className="rx-screen__instruction">
                                  <FileText size={13} aria-hidden />
                                  {medicine.instruction}
                                </span>
                              ) : null}
                              {lineTotal != null ? (
                                <span className="rx-screen__price">
                                  <b>{rxAmount(lineTotal)}</b>
                                  {lineMrp != null && lineMrp > lineTotal ? <s>MRP {rxAmount(lineMrp)}</s> : null}
                                  {discountLabel ? <i>{discountLabel}</i> : null}
                                  {gstPercent > 0 ? <small>GST {gstPercent}%</small> : null}
                                </span>
                              ) : null}
                            </span>
                            <ChevronRight size={16} aria-hidden />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {medicineTotal > 0 ? (
                  <div className="rx-screen__med-total">
                    <span>Medicine total</span>
                    <strong>{rxAmount(medicineTotal)}</strong>
                  </div>
                ) : null}
              </section>

              {dietPlans.length ? (
                <section className="rx-screen__card">
                  <SectionLabel icon={Leaf} title="Recommended Diet" />
                  <ul className="rx-screen__diets">
                    {dietPlans.map((diet, index) => {
                      const calories = diet?.avg_daily_calories;
                      const meals = diet?.meals_per_day;
                      const cover = dietImage(diet);
                      return (
                        <li key={String(diet?.diet_plan_id || diet?.id || index)}>
                          <button type="button" onClick={() => openDietPlan(diet)}>
                            <span aria-hidden>
                              {cover ? <img src={cover} alt="" /> : <Leaf size={18} />}
                            </span>
                            <span>
                              <strong>{diet?.name || diet?.title || 'Diet Plan'}</strong>
                              <small>
                                {[
                                  calories != null ? `~${Math.round(Number(calories))} kcal/day` : '',
                                  meals != null ? `${meals} meals/day` : '',
                                ]
                                  .filter(Boolean)
                                  .join(' · ') || 'Tap to view'}
                              </small>
                            </span>
                            <em>
                              Open <ChevronRight size={16} aria-hidden />
                            </em>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ) : null}

              {carePlans.length ? (
                <section className="rx-screen__card">
                  <SectionLabel icon={Package} title="Recommended Care Plans" />
                  <ul className="rx-screen__diets rx-screen__care-plans">
                    {carePlans.map((plan, index) => {
                      const planId = plan?.package_id || plan?.id || '';
                      const cover = plan?.image_url || plan?.image || '';
                      const selling = Number(plan?.selling_price ?? plan?.price);
                      const original = Number(plan?.original_price ?? plan?.mrp);
                      const validity = Number(plan?.validity_days);
                      const meta =
                        [
                          plan?.category_name || '',
                          Number.isFinite(validity) && validity > 0
                            ? validity + (validity === 1 ? ' day' : ' days') + ' validity'
                            : '',
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'Tap to view details';
                      return (
                        <li key={String(planId || index)}>
                          <button type="button" onClick={() => openCarePlan(plan)}>
                            <span aria-hidden>
                              {cover ? <img src={cover} alt="" /> : <Package size={18} />}
                            </span>
                            <span>
                              <strong>{plan?.name || plan?.title || 'Care Plan'}</strong>
                              <small>{meta}</small>
                              {Number.isFinite(selling) && selling > 0 ? (
                                <span className="rx-screen__price">
                                  <b>{rxAmount(selling)}</b>
                                  {Number.isFinite(original) && original > selling ? (
                                    <s>MRP {rxAmount(original)}</s>
                                  ) : null}
                                </span>
                              ) : null}
                            </span>
                            <em>
                              Open <ChevronRight size={16} aria-hidden />
                            </em>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  <p className="rx-screen__note rx-screen__care-note">
                    Recommended by your doctor. Buying a care plan is optional.
                  </p>
                </section>
              ) : null}

              {doItems.length || dontItems.length ? (
                <section className="rx-screen__card">
                  <SectionLabel icon={Heart} title="Lifestyle Guidelines" />
                  <div className="rx-screen__advice">
                    {doItems.length ? <ExpandableList title="Do's" items={doItems} tone="do" /> : null}
                    {dontItems.length ? <ExpandableList title="Don'ts" items={dontItems} tone="dont" /> : null}
                  </div>
                </section>
              ) : null}

              {suggestions.length ? (
                <section className="rx-screen__card">
                  <SectionLabel icon={ClipboardList} title="Additional Instructions" />
                  <ul className="rx-screen__bullets">
                    {suggestions.map((item, index) => (
                      <li key={`sug-${index}`}>{item}</li>
                    ))}
                  </ul>
                </section>
              ) : null}

              <section className="rx-screen__follow">
                <span className="rx-screen__follow-icon" aria-hidden>
                  <Calendar size={18} />
                </span>
                <div>
                  <p>
                    {followUp.dateLabel
                      ? followUp.schedule
                        ? 'Follow-up scheduled'
                        : 'Follow-up advised'
                      : 'Follow-up'}
                  </p>
                  <strong>{followUp.dateLabel || 'No follow-up given'}</strong>
                  {followUp.reason ? <span>{followUp.reason}</span> : null}
                </div>
              </section>

              <section
                className="rx-screen__help"
                role="button"
                tabIndex={0}
                onClick={() => lookupId && navigate(`/profile/chat/${lookupId}`)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    if (lookupId) navigate(`/profile/chat/${lookupId}`);
                  }
                }}
              >
                <span className="rx-screen__help-icon" aria-hidden>
                  <Phone size={16} />
                </span>
                <div>
                  <strong>Need help with this Rx?</strong>
                  <p>For severe reactions or worsening symptoms, contact your doctor right away.</p>
                  {doctorPhone ? (
                    <a
                      href={`tel:${doctorPhone}`}
                      onClick={(event) => event.stopPropagation()}
                    >
                      Call doctor <ArrowRight size={14} aria-hidden />
                    </a>
                  ) : null}
                </div>
              </section>
              <div className="rx-screen__actions">
                <button type="button" className="rx-screen__order" onClick={onOrderMedicines}>
                  Order Medicines
                  <ArrowRight size={16} aria-hidden />
                </button>
                <CartFloat inline />
                <button type="button" className="rx-screen__share" onClick={onShare}>
                  <Share2 size={16} aria-hidden />
                  Share
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
