import { contentHref } from "../site/contentLinks";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import useContentParams from "../hooks/useContentRoute";
import { Loader2, Star } from "lucide-react";
import AppShell from "../components/AppShell";
import CouponApplyCard from "../components/CouponApplyCard";
import PageHeader from "../components/PageHeader";
import DietitianBadge from "../components/DietitianBadge";
import { formatConsultationAmount } from "../home/catalog";
import { useCheckoutCoupons } from "../hooks/useCheckoutCoupons";
import useConsultPlans from "../hooks/useConsultPlans";
import usePaymentGateways from "../hooks/usePaymentGateways";
import ConsultPlanPicker from "../components/ConsultPlanPicker";
import PaymentGatewaySelector from "../components/PaymentGatewaySelector";
import {
  calculateFeeBreakdown,
  feeRateLabel,
  parseFeeQuoteConfig,
  roundMoney,
} from "../cart/feeQuote";
import {
  CONSULT_BOOKING_KEY,
  CONSULT_PAY_KEY,
  CONSULT_PENDING_PAYMENT_KEY,
  consultPayableRupees,
  doctorDisplayName,
  doctorImage,
  doctorQualification,
  formatSlotTime,
  isDietitian,
  listedConsultationFee,
  resolveDoctorSpecializations,
} from "../consult/doctors";
import { formatDoctorDisplayName } from "../consult/appointmentUtils";
import { formatRecordType, isImageRecord } from "../services/patientService";
import {
  getConsultBenefit,
  consultationCheckout,
  isApiSuccess,
  isBookingAlreadyPaid,
  isConsultationPaymentSettled,
  isDuplicateGatewayOrder,
  isSlotAlreadyPaid,
  matchBookedConsultation,
  normalConsultPayable,
  isPaymentAlreadyExists,
  pickConsultPaymentData,
  pickConsultRazorpayKey,
  pickConsultRazorpayOrderId,
  planRemainingLabel,
  readAppointmentId,
  readPlanFunding,
} from "../consult/consultPayment";
import { hasGatewayOrder, toApiPaymentGateway } from "../payment/gateways";
import { openRazorpayCheckout, toRazorpayPaise } from "../payment/razorpayCheckout";
import {
  createConsultationPayment,
  getConsultationFeeQuote,
  getConsultHistory,
  retryConsultationPayment,
  verifyConsultationPayment,
} from "../services/consultService";
import {
  getPatientList,
  listPatients,
  switchPatient,
} from "../services/patientService";
import { requireAuth } from "../services/guestAuth";
import { showSuccessToast } from "../config/key";
import {
  buildCashfreeVerifyPayload,
  clearCashfreePending,
  extractCashfreeCheckout,
  goToCashfreePaymentReturn,
  isCashfreePaymentVerified,
  openCashfreeCheckout,
  preloadCashfree,
  saveCashfreePending,
  shouldVerifyCashfreePayment,
  verifyCashfreeUntilSettled,
} from "../payment/cashfree";
import {
  Button,
  EmptyState,
  StepIndicator,
} from "../components/ui";
import { BOOKING_COPY as T } from "../content/booking";
import { nameInitial } from '../utils/initials';
import { readPaidConsultationRupees } from '../consult/consultationConversion';
import "../design/pages/booking.css";
import "../design/components/consult-plan.css";



const patientName = (patient) =>
  `${patient?.first_name || ""} ${patient?.last_name || ""}`.trim() ||
  patient?.full_name ||
  "Patient";

const readPending = (slotId) => {
  try {
    const stored = JSON.parse(
      sessionStorage.getItem(CONSULT_PENDING_PAYMENT_KEY) || "null",
    );
    if (!stored?.appointment_id || String(stored.slot_id) !== String(slotId))
      return null;
    return stored;
  } catch {
    return null;
  }
};

const savePending = (slotId, appointmentId, paymentId, gateway) => {
  if (!slotId || !appointmentId) return;
  sessionStorage.setItem(
    CONSULT_PENDING_PAYMENT_KEY,
    JSON.stringify({
      slot_id: String(slotId),
      appointment_id: String(appointmentId),
      ...(paymentId ? { payment_id: String(paymentId) } : {}),
      ...(gateway ? { gateway } : {}),
    }),
  );
};

const clearPending = (slotId) => {
  const stored = readPending(slotId);
  if (!slotId || stored) sessionStorage.removeItem(CONSULT_PENDING_PAYMENT_KEY);
};

const formatDisplayDate = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
};

const money = formatConsultationAmount;

export default function ConsultPay() {
  const { doctorId } = useContentParams();
  const navigate = useNavigate();
  const location = useLocation();
  const booking = useMemo(() => {
    if (location.state?.slot) return location.state;
    try {
      return JSON.parse(sessionStorage.getItem(CONSULT_PAY_KEY) || "null");
    } catch {
      return null;
    }
  }, [location.state]);

  const doctor = booking?.doctor || {};
  const slot = booking?.slot || {};
  const [patients, setPatients] = useState([]);
  const [activePatient, setActivePatient] = useState(null);
  const [feeQuote, setFeeQuote] = useState(null);
  const [quotedCouponCode, setQuotedCouponCode] = useState("");
  const [feeQuoteLoading, setFeeQuoteLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [recordPreview, setRecordPreview] = useState(null);
  const startedRef = useRef(false);
  const { gateways, gateway, setGateway } = usePaymentGateways();
  const [planSheetOpen, setPlanSheetOpen] = useState(false);
  const [selectedPlan, setSelectedPlan] = useState(null);
  const planPurchaseRef = useRef(null);
  const [planPayable, setPlanPayable] = useState(null);
  const [planQuoteLoading, setPlanQuoteLoading] = useState(false);
  const planPromptShownRef = useRef(false);

  const slotAmount = listedConsultationFee(doctor);

  const loadFeeQuote = useCallback(
    async (couponCode) => {
      if (!slot?.id) {
        setFeeQuoteLoading(false);
        return;
      }
      setFeeQuoteLoading(true);
      try {
        const response = await getConsultationFeeQuote(slot.id, couponCode);
        const parsed = parseFeeQuoteConfig(response?.data ?? response, slotAmount);
        setQuotedCouponCode(String(couponCode || "").trim());
        setFeeQuote(isApiSuccess(response) && parsed ? parsed : null);
      } catch {
        setFeeQuote(null);
      } finally {
        setFeeQuoteLoading(false);
      }
    },
    [slot?.id, slotAmount],
  );

  const consultationFee = feeQuote?.baseAmount || roundMoney(slotAmount);

  const {
    coupons,
    eligibleCoupons,
    loading: couponsLoading,
    applied: appliedCoupon,
    error: couponError,
    discount: couponDiscount,
    applyCode,
    remove: removeCoupon,
  } = useCheckoutCoupons("consultation", consultationFee);

  useEffect(() => {
    loadFeeQuote(appliedCoupon?.code);
  }, [appliedCoupon?.code, loadFeeQuote]);

  useEffect(() => {
    (async () => {
      if (!(await requireAuth("Please login to confirm this booking"))) return;
      const list = listPatients(await getPatientList());
      setPatients(list);
      setActivePatient(
        list.find((item) => item?.is_selected || item?.is_active) ||
          list[0] ||
          null,
      );
    })();
  }, []);

  const feeBreakdown = useMemo(() => {
    const requested = String(appliedCoupon?.code || "").trim();
    const quoteDiscount =
      requested === quotedCouponCode && feeQuote?.couponDiscount != null
        ? feeQuote.couponDiscount
        : couponDiscount;
    const serverPayable =
      requested === quotedCouponCode && feeQuote?.summaryTotalPayable != null
        ? feeQuote.summaryTotalPayable
        : null;
    const quote = calculateFeeBreakdown({
      baseAmount: consultationFee,
      discount: quoteDiscount,
      gst: feeQuote?.gst ?? { flat: 0, percent: 0 },
      platformFee: feeQuote?.platformFee ?? { flat: 0, percent: 0 },
      includeShipping: false,
      includeCod: false,
    });
    return {
      consultationFee: quote.baseAmount,
      discount: quote.discount,
      afterDiscount: quote.taxable,
      gst: quote.gst,
      gstLabel: feeRateLabel("GST", quote.gstRate),
      platformFee: quote.platformFee,
      platformLabel: feeRateLabel("Platform fee", quote.platformRate),
      total: normalConsultPayable(serverPayable, quote.total),
    };
  }, [
    feeQuote,
    consultationFee,
    couponDiscount,
    appliedCoupon,
    quotedCouponCode,
  ]);

  const dietitianVisit = isDietitian(doctor) || isDietitian({ is_dietitian: booking?.is_dietitian });
  const planBenefitKind = dietitianVisit ? "diet" : "doctor";
  const { plans: activePlans, eligibility: planEligibility, usablePlans } = useConsultPlans({
    doctorId: doctorId || doctor?.doctor_id || doctor?.id,
    slotId: slot?.id,
  });

  // Offer the customer's active plans once, like the app's Confirm Booking screen.
  useEffect(() => {
    if (activePlans.length > 0 && !planPromptShownRef.current) {
      planPromptShownRef.current = true;
      setPlanSheetOpen(true);
    }
  }, [activePlans]);

  const handleSelectPlan = async (plan) => {
    planPurchaseRef.current = plan?.id || null;
    setPlanSheetOpen(false);
    if (!slot?.id) return;
    setSelectedPlan(plan);
    const cached = planEligibility[plan.id];
    if (cached && !cached.loading && cached.canFund) {
      setPlanPayable(cached.payable ?? 0);
      return;
    }
    setPlanQuoteLoading(true);
    try {
      const response = await getConsultationFeeQuote(slot.id, undefined, plan.id);
      const funding = readPlanFunding(response);
      if (!funding.canFund) {
        showSuccessToast(funding.reason, "error");
        planPurchaseRef.current = null;
        setSelectedPlan(null);
        setPlanPayable(null);
        return;
      }
      setPlanPayable(funding.payable ?? 0);
    } catch (error) {
      showSuccessToast(error?.message || "Unable to apply plan", "error");
      planPurchaseRef.current = null;
      setSelectedPlan(null);
      setPlanPayable(null);
    } finally {
      setPlanQuoteLoading(false);
    }
  };

  const clearSelectedPlan = () => {
    planPurchaseRef.current = null;
    setSelectedPlan(null);
    setPlanPayable(null);
  };

  const responseUsesPackage = (response) => {
    const paid = consultationCheckout(response) || response?.data || {};
    return paid?.funded_by_package === true || Boolean(paid?.package_purchase_id);
  };

  const usingPlan = Boolean(selectedPlan) && planPayable != null;
  const totalAmount = usingPlan ? planPayable : feeBreakdown.total;
  const planCoveredAmount = usingPlan
    ? Math.max(0, roundMoney(feeBreakdown.total - planPayable))
    : 0;
  const planIsFree = usingPlan && planPayable === 0;
  // A 100% coupon can bring the server quote to ₹0. book-slot then confirms
  // the booking itself and no gateway opens. The server re-checks the amount.
  const couponIsFree =
    !usingPlan &&
    Boolean(appliedCoupon?.code) &&
    String(appliedCoupon.code).trim() === quotedCouponCode &&
    feeQuote?.summaryTotalPayable != null &&
    Number(feeQuote.summaryTotalPayable) <= 0;
  const noPaymentNeeded = planIsFree || couponIsFree;
  const totalLabel = noPaymentNeeded ? T.freeTotal : money(totalAmount);
  const payLabel = couponIsFree ? T.confirmBooking : T.payNow;
  const selectedBenefit = selectedPlan
    ? getConsultBenefit(selectedPlan, { kind: planBenefitKind })
    : null;
  const selectedPlanRemaining = !selectedBenefit
    ? ""
    : planRemainingLabel(selectedPlan, false, { kind: planBenefitKind });

  useEffect(() => {
    preloadCashfree();
  }, []);

  const openBookedVisit = async () => {
    const knownId = readPending(slot.id)?.appointment_id || "";
    clearPending(slot.id);
    let appointmentId = knownId;
    if (!appointmentId) {
      try {
        const history = await getConsultHistory({
          status: "confirmed",
          page: 1,
          page_size: 50,
        });
        const rows = history?.data?.results || history?.results || [];
        appointmentId = matchBookedConsultation(rows, {
          date: booking.date || slot.date,
          startTime: slot.start_time,
          doctorId: doctorId || doctor?.id || doctor?.doctor_id,
        });
      } catch {
        appointmentId = "";
      }
    }
    if (appointmentId) {
      showSuccessToast(
        "This slot is already booked. Opening your appointment.",
        "success",
      );
      navigate(`/profile/appointments/${appointmentId}`, { replace: true });
      return;
    }
    showSuccessToast(
      "This time is already booked. Please choose another slot.",
      "error",
    );
    navigate(contentHref("doctor", doctorId, "/slots"), { replace: true });
  };

  const finish = (result, message = "Payment Successful") => {
    clearCashfreePending();
    clearPending(slot.id);
    sessionStorage.removeItem(CONSULT_PAY_KEY);
    const paid = result?.data || result || {};
    const paidRupees = readPaidConsultationRupees(paid, totalAmount);
    sessionStorage.setItem(
      CONSULT_BOOKING_KEY,
      JSON.stringify({
        ...paid,
        doctor_name: doctorDisplayName(doctor),
        doctor_image: doctorImage(doctor),
        date: booking.date,
        start_time: slot.start_time,
        end_time: slot.end_time,
        concern: booking.concern,
        doctor,
        slot,
        patient: paid.patient || {
          patient_name: patientName(activePatient),
          phone_number: activePatient?.phone_number || activePatient?.phone,
        },
        patient_name: paid.patient_name || patientName(activePatient),
        paid_amount: paidRupees,
        amount: paidRupees != null ? paidRupees : paid.amount,
        consultation_mode:
          paid.consultation_mode || paid.mode || "Video consultation",
        hospital_name:
          paid.hospital_name || doctor?.hospital_name || doctor?.clinic_name,
        doctor_specialization:
          paid.doctor_specialization || resolveDoctorSpecializations(doctor),
        appointment_status: ["confirmed", "completed"].includes(
          String(paid.appointment_status || paid.booking?.status || "").toLowerCase(),
        )
          ? String(paid.appointment_status || paid.booking?.status).toLowerCase()
          : "confirmed",
      }),
    );
    showSuccessToast(message || "Payment Successful", "success");
    navigate("/consult/booking-confirm", { replace: true });
  };

  const pay = async () => {
    if (paying || startedRef.current) return;
    startedRef.current = true;
    setPaying(true);
    try {
      const planPurchaseId =
        planPurchaseRef.current && planPayable != null ? planPurchaseRef.current : undefined;
      const apiGateway = toApiPaymentGateway(gateway);
      const pending = planPurchaseId ? null : readPending(slot.id);
      let paymentResponse;
      if (planPurchaseId) {
        // Package booking does not open Cashfree. A balance still due includes the gateway.
        paymentResponse = await createConsultationPayment({
          slot_id: slot.id,
          package_purchase_id: planPurchaseId,
          concern: booking.concern,
          medical_record_ids: booking.medical_record_ids,
          ...(planPayable > 0 ? { payment_gateway: apiGateway } : {}),
        });
        if (!isApiSuccess(paymentResponse)) {
          if (isSlotAlreadyPaid(paymentResponse)) {
            await openBookedVisit();
            return;
          }
          showSuccessToast(
            paymentResponse?.message || "Unable to book with this plan",
            "error",
          );
          return;
        }
        if (!hasGatewayOrder(paymentResponse?.data)) {
          finish(
            paymentResponse,
            paymentResponse?.message || "Appointment confirmed with your plan",
          );
          return;
        }
      } else {
        // Retry only a pending order created for the SAME gateway, otherwise book fresh.
        const canRetry =
          Boolean(pending?.appointment_id) &&
          (!pending.gateway || pending.gateway === apiGateway);
        if (canRetry) {
          try {
            paymentResponse = await retryConsultationPayment(
              pending.appointment_id,
              apiGateway,
            );
          } catch {
            paymentResponse = null;
          }
          const retryData = pickConsultPaymentData(paymentResponse);
          const retryGateway = String(
            retryData?.payment_gateway ?? retryData?.gateway ?? "",
          ).toLowerCase();
          if (isSlotAlreadyPaid(paymentResponse)) {
            await openBookedVisit();
            return;
          }
          if (
            !isApiSuccess(paymentResponse) ||
            responseUsesPackage(paymentResponse) ||
            (retryGateway && retryGateway !== apiGateway)
          ) {
            clearPending(slot.id);
            paymentResponse = null;
          }
        } else if (pending?.appointment_id) {
          clearPending(slot.id);
        }
        if (!paymentResponse) {
          paymentResponse = await createConsultationPayment({
            slot_id: slot.id,
            concern: booking.concern,
            medical_record_ids: booking.medical_record_ids,
            coupon_code: appliedCoupon?.code,
            payment_gateway: apiGateway,
            // Pay normally: do not let the server attach an active package.
            skip_package_funding: true,
          });
          const existing = consultationCheckout(paymentResponse);
          const duplicateAppointmentId = isDuplicateGatewayOrder(paymentResponse)
            ? readAppointmentId(pickConsultPaymentData(paymentResponse)) ||
              readAppointmentId(paymentResponse?.data?.errors)
            : isPaymentAlreadyExists(paymentResponse)
              ? readAppointmentId(existing) || pending?.appointment_id
              : "";
          if (isPaymentAlreadyExists(paymentResponse) && existing?.payment_session_id) {
            paymentResponse = {
              success: true,
              status: 200,
              message: paymentResponse.message,
              data: existing,
            };
          } else if (duplicateAppointmentId) {
            try {
              const retryResponse = await retryConsultationPayment(
                duplicateAppointmentId,
                apiGateway,
              );
              if (isApiSuccess(retryResponse)) paymentResponse = retryResponse;
            } catch {
              // keep the original response
            }
          }
        }
      }
      if (!planPurchaseId && responseUsesPackage(paymentResponse)) {
        clearPending(slot.id);
        showSuccessToast(
          "Normal payment was not started. Please try again.",
          "error",
        );
        return;
      }
      if (!isApiSuccess(paymentResponse)) {
        if (isSlotAlreadyPaid(paymentResponse)) {
          await openBookedVisit();
          return;
        }
        showSuccessToast(
          isDuplicateGatewayOrder(paymentResponse)
            ? "A payment for this slot is already in progress. Please try again in a minute or choose another payment method."
            : paymentResponse?.message || "Unable to start payment",
          "error",
        );
        return;
      }
      let payment = paymentResponse?.data ?? {};
      const appointmentId = String(
        payment.appointment_id ||
          payment.appointmentId ||
          payment.consultation_id ||
          pending?.appointment_id ||
          "",
      ).trim();
      const paymentData = pickConsultPaymentData({
        ...paymentResponse,
        data: { ...(paymentResponse?.data || {}), ...payment },
      });
      // ₹0 coupon booking: the server confirmed it without a gateway order.
      if (
        paymentData?.payment_required === false ||
        paymentData?.confirmed === true ||
        isBookingAlreadyPaid(paymentData)
      ) {
        finish(
          paymentResponse,
          paymentResponse?.message || "Appointment confirmed",
        );
        return;
      }
      const payable = consultPayableRupees(payment, totalAmount);
      const checkout = extractCashfreeCheckout({
        ...paymentResponse,
        data: { ...(paymentResponse?.data || {}), ...payment },
      });
      if (!checkout.paymentId && payment.payment_id) {
        checkout.paymentId = String(payment.payment_id);
      }
      // Creating the payment only holds the slot. Confirmation happens after verify.
      if (appointmentId) {
        savePending(slot.id, appointmentId, payment.payment_id, apiGateway);
      }

      if (apiGateway === "razorpay") {
        const razorpayKey = pickConsultRazorpayKey(paymentData);
        const razorpayOrderId = pickConsultRazorpayOrderId(paymentData);
        if (!razorpayKey || !razorpayOrderId) {
          showSuccessToast(
            !razorpayKey
              ? "Payment key missing from order response"
              : "Razorpay order was not created",
            "error",
          );
          return;
        }
        const outcome = await openRazorpayCheckout({
          key: razorpayKey,
          orderId: razorpayOrderId,
          amountPaise: toRazorpayPaise(
            paymentData?.amount ?? paymentData?.summary?.total_payable_amount,
            payable,
          ),
          description: "Consultation payment",
          customerName: patientName(activePatient),
          customerEmail: activePatient?.email,
          customerPhone: activePatient?.phone_number || activePatient?.phone,
        });
        if (outcome.status === "cancelled") {
          showSuccessToast(
            "Payment cancelled. You can try again anytime.",
            "error",
          );
          return;
        }
        if (outcome.status === "failed") {
          showSuccessToast(outcome.message, "error");
          return;
        }
        setVerifying(true);
        try {
          const rz = outcome.response || {};
          const verify = await verifyConsultationPayment({
            payment_id: String(paymentData?.payment_id ?? ""),
            gateway_order_id: String(rz.razorpay_order_id || razorpayOrderId),
            gateway_payment_id: String(rz.razorpay_payment_id ?? ""),
            gateway_signature: String(rz.razorpay_signature ?? ""),
            payment_gateway: "razorpay",
          });
          if (isConsultationPaymentSettled(verify)) {
            clearPending(slot.id);
            finish(verify);
          } else {
            showSuccessToast(
              verify?.message || "Payment verification failed",
              "error",
            );
          }
        } finally {
          setVerifying(false);
        }
        return;
      }

      if (!checkout.sessionId) {
        showSuccessToast("Payment details missing. Please try again.", "error");
        return;
      }
      saveCashfreePending({
        kind: "consultation",
        paymentId: checkout.paymentId,
        orderId: checkout.orderId,
        gatewayPaymentId: checkout.gatewayPaymentId,
        signature: checkout.signature,
        sessionId: checkout.sessionId,
        confirmBase: {
          doctor_name: doctorDisplayName(doctor),
          doctor_image: doctorImage(doctor),
          date: booking.date,
          start_time: slot.start_time,
          end_time: slot.end_time,
          concern: booking.concern,
          doctor,
          slot,
          patient: {
            patient_name: patientName(activePatient),
            phone_number: activePatient?.phone_number || activePatient?.phone,
          },
          patient_name: patientName(activePatient),
          amount: payable,
          consultation_mode: "Video consultation",
          hospital_name: doctor?.hospital_name || doctor?.clinic_name,
          doctor_specialization: resolveDoctorSpecializations(doctor),
        },
      });
      const cfResult = await openCashfreeCheckout({
        sessionId: checkout.sessionId,
        mode: checkout.mode,
        paymentId: checkout.paymentId,
        settledCheck: async () => {
          const probe = buildCashfreeVerifyPayload(checkout, {});
          if (!probe.payment_id || !probe.gateway_order_id) return false;
          const reply = await verifyConsultationPayment(probe);
          return isConsultationPaymentSettled(reply) || isCashfreePaymentVerified(reply);
        },
      });
      if (cfResult?.settled || cfResult?.redirect) {
        goToCashfreePaymentReturn();
        return;
      }
      if (cfResult?.error || !shouldVerifyCashfreePayment(cfResult)) {
        showSuccessToast(
          cfResult?.error?.message || "Payment cancelled. You can try again anytime.",
          "error",
        );
        return;
      }
      setVerifying(true);
      try {
        const payload = buildCashfreeVerifyPayload(checkout, cfResult);
        if (!payload.payment_id || !payload.gateway_order_id) {
          showSuccessToast(
            "Payment details missing. Please try again.",
            "error",
          );
          return;
        }
        const verify = await verifyCashfreeUntilSettled(
          verifyConsultationPayment,
          payload,
        );
        if (isConsultationPaymentSettled(verify)) {
          clearPending(slot.id);
          clearCashfreePending();
          finish(verify);
        } else {
          const pendingPayment = String(verify?.message || "").toLowerCase().includes("pending");
          showSuccessToast(
            verify?.message ||
              (pendingPayment
                ? "Payment is still pending. Confirm the booking again in a moment."
                : "Payment verification failed"),
            "error",
          );
        }
      } finally {
        setVerifying(false);
      }
    } catch (error) {
      showSuccessToast(error?.message || "Unable to start payment", "error");
    } finally {
      setPaying(false);
      startedRef.current = false;
    }
  };
  const changePatient = async (patient) => {
    if (!patient?.id || String(patient.id) === String(activePatient?.id))
      return;
    const res = await switchPatient(patient.id);
    if (res?.success === false) {
      showSuccessToast(res?.message || "Failed to switch patient", "error");
      return;
    }
    setActivePatient(patient);
    showSuccessToast("Patient switched successfully", "success");
  };

  if (!booking?.slot?.id) {
    return (
      <AppShell tab="consult">
        <div className="bk-page bk-pay-page">
          <PageHeader
            title={T.payTitle}
            onBack={() =>
              navigate(contentHref("doctor", doctorId, "/slots"), { replace: true })
            }
          />
          <EmptyState
            className="bk-pay-empty"
            compact
            title={T.noSlotTitle}
            description={T.noSlotText}
            action={
              <Button
                onClick={() =>
                  navigate(contentHref("doctor", doctorId, "/slots"), { replace: true })
                }
              >
                {T.pickASlot}
              </Button>
            }
          />
        </div>
      </AppShell>
    );
  }

  const image = doctorImage(doctor);
  const name = formatDoctorDisplayName(doctorDisplayName(doctor));
  const records = booking.medical_records || [];
  const payDisabled =
    paying || planQuoteLoading || (usingPlan ? false : feeQuoteLoading || !feeQuote);
  const priceLoading =
    !listedConsultationFee(doctor) &&
    (usingPlan ? planQuoteLoading : feeQuoteLoading || planQuoteLoading);
  const whenLabel = [
    formatDisplayDate(booking.date),
    formatSlotTime(slot.start_time) || slot.displayTime,
  ]
    .filter(Boolean)
    .join(" · ");
  const consultationMode =
    booking.consultation_mode || booking.mode || "Video consultation";

  return (
    <AppShell tab="consult">
      <div className="bk-page bk-pay-page">
        <PageHeader
          title={T.payTitle}
          onBack={() =>
            navigate(contentHref("doctor", doctorId, "/slots"), { replace: true })
          }
        />
        <StepIndicator steps={T.steps} current={1} label={T.stepsLabel} />

        <div className="bk-layout">
          <div className="bk-main">
            <div className="bk-doctor">
              <span className="bk-doctor__photo" aria-hidden={!image}>
                {image ? (
                  <img src={image} alt="" />
                ) : (
                  <span>{nameInitial(name)}</span>
                )}
              </span>
              <div className="bk-doctor__copy">
                <strong>{name}</strong>
                <DietitianBadge doctor={doctor} />
                {doctorQualification(doctor) ? (
                  <p>{doctorQualification(doctor)}</p>
                ) : null}
                <small>{whenLabel}</small>
                <div
                  className="bk-doctor__meta"
                  aria-label="Consultation summary"
                >
                  <span className="bk-pill bk-pill--primary">
                    {consultationMode}
                  </span>
                </div>
              </div>
            </div>

            {/* {patients.length > 0 ? (
              <section className="bk-card" aria-labelledby="bk-patient-title">
                <div className="bk-card__head">
                  <h2 id="bk-patient-title">{T.patientTitle}</h2>
                </div>
                <div
                  className="bk-record-list"
                  role="radiogroup"
                  aria-labelledby="bk-patient-title"
                >
                  {patients.map((item) => {
                    const on = String(activePatient?.id) === String(item.id);
                    const patientPhone = item.phone_number || item.phone || "";
                    const patientMeta = [
                      item.relation || item.relationship || "Self",
                      patientPhone,
                    ]
                      .filter(Boolean)
                      .join(" · ");
                    return (
                      <label
                        key={item.id}
                        className={`bk-record${on ? " is-on" : ""}`}
                      >
                        <input
                          type="radio"
                          name="patient"
                          checked={on}
                          onChange={() => changePatient(item)}
                        />
                        <span className="bk-record__copy">
                          <strong>{patientName(item)}</strong>
                          <small>{patientMeta || "Self"}</small>
                        </span>
                      </label>
                    );
                  })}
                </div>
              </section>
            ) : null} */}

            {booking.concern ? (
              <section className="bk-card" aria-labelledby="bk-pay-concern">
                <div className="bk-card__head">
                  <h2 id="bk-pay-concern">{T.concernLabel}</h2>
                </div>
                <p className="bk-prose">{booking.concern}</p>
              </section>
            ) : null}

            {records.length > 0 ? (
              <section className="bk-card" aria-labelledby="bk-pay-records">
                <div className="bk-card__head">
                  <h2 id="bk-pay-records">{T.attachedRecords}</h2>
                </div>
                <ul className="bk-record-list">
                  {records.map((item) => {
                    const title = item.description || item.title || item.file_name || "Record";
                    const fileUrl = item.file_url || item.thumbnail_url || "";
                    return (
                      <li key={item.id} className="bk-record">
                        <span className="bk-record__copy">
                          <strong title={title}>{title}</strong>
                          <small>{formatRecordType(item.medical_record_type)}</small>
                        </span>
                        {fileUrl ? (
                          <button
                            type="button"
                            className="bk-record__view"
                            onClick={() => {
                              if (isImageRecord(item)) setRecordPreview(item);
                              else window.open(fileUrl, "_blank", "noopener,noreferrer");
                            }}
                          >
                            View
                          </button>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </section>
            ) : null}

            {activePlans.length > 0 ? (
              selectedPlan ? (
                <div className="cp-banner cp-banner--on">
                  <Star size={16} aria-hidden="true" />
                  <span className="cp-banner__copy">
                    <small>Booking with your plan</small>
                    <strong>{selectedPlan.name}</strong>
                    <small>
                      {planQuoteLoading
                        ? "Checking plan benefit..."
                        : [planIsFree ? "No payment needed" : null, selectedPlanRemaining]
                            .filter(Boolean)
                            .join(" · ")}
                    </small>
                  </span>
                  <span className="cp-banner__actions">
                    <Button size="sm" variant="secondary" disabled={paying} onClick={() => setPlanSheetOpen(true)}>
                      Change
                    </Button>
                    <Button size="sm" variant="ghost" disabled={paying} onClick={clearSelectedPlan}>
                      Remove
                    </Button>
                  </span>
                </div>
              ) : (
                <div className="cp-banner cp-banner--offer">
                  <Star size={16} aria-hidden="true" />
                  <span className="cp-banner__copy">
                    <strong>
                      You have {activePlans.length} active plan{activePlans.length > 1 ? "s" : ""}
                    </strong>
                    <small>
                      {usablePlans.length > 0
                        ? "Book this consultation without paying"
                        : "Consultations in your plans are used up"}
                    </small>
                  </span>
                  <Button
                    variant={usablePlans.length > 0 ? "primary" : "secondary"}
                    className="cp-banner__cta"
                    disabled={paying}
                    aria-haspopup="dialog"
                    onClick={() => setPlanSheetOpen(true)}
                  >
                    {usablePlans.length > 0 ? "Use Plan" : "View"}
                  </Button>
                </div>
              )
            ) : null}

            {usingPlan ? null : (
              <div className="bk-card">
                <CouponApplyCard
                  coupons={coupons}
                  eligibleCoupons={eligibleCoupons}
                  cartAmount={consultationFee}
                  loading={couponsLoading}
                  applied={appliedCoupon}
                  discount={feeBreakdown.discount || couponDiscount}
                  payable={totalAmount}
                  error={couponError}
                  checkoutScope="consultation"
                  onApply={applyCode}
                  onRemove={removeCoupon}
                />
              </div>
            )}

            {!noPaymentNeeded && gateways.length > 0 ? (
              <div className="bk-card">
                <PaymentGatewaySelector
                  gateways={gateways}
                  selected={gateway}
                  onSelect={setGateway}
                  disabled={paying}
                />
              </div>
            ) : null}
          </div>

          <aside className="bk-aside">
            <div className="bk-card bk-payment-hero">
              <div className="bk-payment-hero__head">
                <span className="bk-payment-tag">Total payable</span>
                <strong>{priceLoading ? T.calculating : totalLabel}</strong>
              </div>
              <p>
                {planIsFree
                  ? `Paid via ${selectedPlan?.name || "plan"}`
                  : couponIsFree
                    ? "No payment needed"
                    : "Secure payment at checkout"}
              </p>
            </div>

            <section className="bk-card" aria-labelledby="bk-bill-title">
              <div className="bk-card__head">
                <h2 id="bk-bill-title">{T.billTitle}</h2>
              </div>
              {priceLoading ? (
                <p className="bk-card__hint">{T.calculating}</p>
              ) : usingPlan ? (
                <dl className="bk-bill">
                  <div className="bk-bill__row">
                    <dt>Consultation total</dt>
                    <dd>{money(feeBreakdown.total)}</dd>
                  </div>
                  {planCoveredAmount > 0 ? (
                    <div className="bk-bill__row is-discount">
                      <dt>Covered by plan</dt>
                      <dd>- {money(planCoveredAmount)}</dd>
                    </div>
                  ) : null}
                  <div className="bk-bill__row is-total">
                    <dt>{T.toPay}</dt>
                    <dd>{money(totalAmount)}</dd>
                  </div>
                </dl>
              ) : (
              <dl className="bk-bill">
                <div className="bk-bill__row">
                  <dt>{T.consultation}</dt>
                  <dd>{money(feeBreakdown.consultationFee)}</dd>
                </div>
                {feeBreakdown.discount > 0 ? (
                  <div className="bk-bill__row is-discount">
                    <dt>{T.discount}</dt>
                    <dd>− {money(feeBreakdown.discount)}</dd>
                  </div>
                ) : null}
                {feeBreakdown.discount > 0 ? (
                  <div className="bk-bill__row">
                    <dt>{T.subTotal}</dt>
                    <dd>{money(feeBreakdown.afterDiscount)}</dd>
                  </div>
                ) : null}
                {feeBreakdown.platformFee > 0 ? (
                  <div className="bk-bill__row">
                    <dt>{feeBreakdown.platformLabel}</dt>
                    <dd>{money(feeBreakdown.platformFee)}</dd>
                  </div>
                ) : null}
                {feeBreakdown.gst > 0 ? (
                  <div className="bk-bill__row">
                    <dt>{feeBreakdown.gstLabel}</dt>
                    <dd>{money(feeBreakdown.gst)}</dd>
                  </div>
                ) : null}
                <div className="bk-bill__row is-total">
                  <dt>{T.toPay}</dt>
                  <dd>{couponIsFree ? T.freeTotal : money(feeBreakdown.total)}</dd>
                </div>
              </dl>
              )}
            </section>

            <div className="bk-aside__cta">
              <Button
                variant="accent"
                size="lg"
                block
                disabled={payDisabled}
                loading={paying}
                onClick={pay}
              >
                {paying ? T.starting : payLabel}
              </Button>
            </div>
          </aside>
        </div>
      </div>

      <div
        className="bk-sticky bk-pay-sticky"
        role="region"
        aria-label={T.payNow}
      >
        <div className="bk-sticky__meta">
          <strong>{priceLoading ? T.calculating : totalLabel}</strong>
          <small>{T.toPay}</small>
        </div>
        <Button
          variant="accent"
          disabled={payDisabled}
          loading={paying}
          onClick={pay}
        >
          {paying ? T.starting : payLabel}
        </Button>
      </div>

      <ConsultPlanPicker
        open={planSheetOpen}
        plans={activePlans}
        eligibility={planEligibility}
        selectedId={selectedPlan?.id}
        benefitKind={planBenefitKind}
        onSelect={handleSelectPlan}
        onPayNormally={() => {
          setPlanSheetOpen(false);
          clearSelectedPlan();
        }}
        onClose={() => setPlanSheetOpen(false)}
      />

      {recordPreview ? (
        <div className="web-modal" role="dialog" onClick={() => setRecordPreview(null)}>
          <div className="web-modal-card record-preview" onClick={(event) => event.stopPropagation()}>
            <h3>{recordPreview.description || recordPreview.title || "Record"}</h3>
            <img src={recordPreview.file_url || recordPreview.thumbnail_url} alt="" />
            <button type="button" className="ghost" onClick={() => setRecordPreview(null)}>
              Close
            </button>
          </div>
        </div>
      ) : null}

      {verifying ? (
        <div
          className="bk-verify"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="bk-verify-title"
        >
          <div className="bk-verify__panel">
            <Loader2 className="bk-verify__spinner" size={32} aria-hidden />
            <h2 id="bk-verify-title">{T.verifyingTitle}</h2>
            <p>{T.verifyingText}</p>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
