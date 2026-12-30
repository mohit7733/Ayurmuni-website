import { contentHref } from '../site/contentLinks';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import AppShell from '../components/AppShell';
import { Button, EmptyState } from '../components/ui';
import '../design/pages/checkout.css';
import { CHECKOUT_KEY, ORDER_RESULT_KEY } from '../cart/mapCart';
import { isConsultationPaymentSettled } from '../consult/consultPayment';
import { readPaidConsultationRupees } from '../consult/consultationConversion';
import { CONSULT_BOOKING_KEY, CONSULT_PAY_KEY, CONSULT_PENDING_PAYMENT_KEY } from '../consult/doctors';
import {
  buildCashfreeVerifyPayload,
  clearCashfreePending,
  isCashfreePaymentVerified,
  isCashfreeVerifyPending,
  readCashfreePending,
  verifyCashfreeUntilSettled,
} from '../payment/cashfree';
import { verifyConsultationPayment } from '../services/consultService';
import { verifyOrderPayment } from '../services/orderService';
import { verifyPendingPackage } from '../payment/packageCheckout';
import { verifyPendingDietPlan } from '../payment/dietCheckout';
import { showSuccessToast } from '../config/key';
import { useCart } from '../hooks/useCart';

const CONFIRM_LOCK_KEY = 'ayurmuni_cashfree_confirm_lock';

/** One in-flight verify across Strict Mode remounts / duplicate Cashfree returns. */
let paymentReturnInFlight = null;

const readConfirmLock = () => {
  try {
    return JSON.parse(sessionStorage.getItem(CONFIRM_LOCK_KEY) || 'null');
  } catch {
    return null;
  }
};

const writeConfirmLock = (paymentId, href) => {
  try {
    sessionStorage.setItem(
      CONFIRM_LOCK_KEY,
      JSON.stringify({ paymentId: String(paymentId || ''), href, at: Date.now() }),
    );
  } catch {
    /* ignore */
  }
};

export default function PaymentReturn() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [phase, setPhase] = useState('working');
  const [message, setMessage] = useState('');
  const [recovery, setRecovery] = useState(null);
  const { clearOrderedItems } = useCart();
  const clearRef = useRef(clearOrderedItems);
  clearRef.current = clearOrderedItems;

  useEffect(() => {
    let cancelled = false;

    (async () => {
      const pending = readCashfreePending();
      const orderId = String(params.get('order_id') || pending?.orderId || '').trim();
      const lock = readConfirmLock();
      if (
        lock?.href &&
        pending?.paymentId &&
        String(lock.paymentId) === String(pending.paymentId) &&
        Date.now() - Number(lock.at || 0) < 15 * 60 * 1000
      ) {
        navigate(lock.href, { replace: true });
        return;
      }

      const flightKey = `${pending?.kind || ''}:${pending?.paymentId || pending?.purchaseId || orderId}`;
      const applyOutcome = (outcome) => {
        if (cancelled) return;
        if (outcome?.navigateTo) {
          navigate(outcome.navigateTo, { replace: true });
          return;
        }
        if (outcome?.phase) {
          setPhase(outcome.phase);
          setMessage(outcome.message || '');
          setRecovery(outcome.recovery || null);
        }
      };

      if (paymentReturnInFlight?.key === flightKey) {
        // The effect that started this verify was cleaned up, so this one shows its result.
        applyOutcome(await paymentReturnInFlight.promise);
        return;
      }

      if (!pending?.kind) {
        if (!cancelled) {
          setPhase('failed');
          setMessage('We could not match this payment. Check My Orders, or start checkout again.');
        }
        return;
      }

      const work = (async () => {
        if (pending.kind === 'diet') {
          const planHref = pending.dietPlanId ? contentHref('diet', pending.dietPlanId) : '/diet';
          const result = await verifyPendingDietPlan(pending, Object.fromEntries(params.entries()));
          if (!result.ok) {
            return {
              phase: 'failed',
              message: result.message || 'Payment was not completed. You can try again.',
              recovery: { href: planHref, label: 'Back to diet plan' },
            };
          }
          clearCashfreePending();
          writeConfirmLock(pending.purchaseId || pending.paymentId, planHref);
          if (result.started) {
            showSuccessToast(result.verify?.message || 'Payment confirmed. Your diet plan has started.', 'success');
          } else {
            showSuccessToast(
              result.message || 'Payment confirmed. Tap Start on the plan — you will not be charged again.',
              'error',
            );
          }
          return { navigateTo: planHref };
        }

        if (pending.kind === 'package') {
          const { ok, verify } = await verifyPendingPackage(pending, Object.fromEntries(params.entries()));
          if (!ok) {
            return {
              phase: 'failed',
              message: verify?.message || 'Payment was not completed. You can try again.',
            };
          }
          clearCashfreePending();
          writeConfirmLock(pending.purchaseId || pending.paymentId, '/profile/plans');
          showSuccessToast(verify?.message || 'Package activated successfully.', 'success');
          return { navigateTo: '/profile/plans' };
        }

        const checkout = {
          paymentId: pending.paymentId,
          orderId: pending.orderId || orderId || pending.gateway?.gateway_order_id,
          gatewayPaymentId: pending.gatewayPaymentId || pending.gateway?.gateway_payment_id,
          signature: pending.signature || pending.gateway?.gateway_signature,
          sessionId: pending.sessionId,
        };

        const payload = buildCashfreeVerifyPayload(checkout, {
          gateway: pending.gateway,
          searchParams: Object.fromEntries(params.entries()),
          rawMessage: pending.placed,
        });
        if (!payload.payment_id || !payload.gateway_order_id) {
          return { phase: 'failed', message: 'Payment details missing. Start checkout again.' };
        }

        const verifyFn =
          pending.kind === 'consultation' ? verifyConsultationPayment : verifyOrderPayment;
        const verify = await verifyCashfreeUntilSettled(verifyFn, payload);

        const confirmed =
          pending.kind === 'consultation'
            ? isConsultationPaymentSettled(verify)
            : isCashfreePaymentVerified(verify);

        if (!confirmed) {
          if (isCashfreeVerifyPending(verify)) {
            return {
              phase: 'pending',
              message:
                verify?.message ||
                'Payment is still processing. This can take a moment after UPI or net banking.',
              recovery:
                pending.kind === 'consultation'
                  ? { href: '/consult', label: 'Back to consult' }
                  : { href: '/profile/orders', label: 'My orders' },
            };
          }
          return {
            phase: 'failed',
            message: verify?.message || 'Payment was not completed. You can try again.',
          };
        }

        clearCashfreePending();
        showSuccessToast('Payment Successful', 'success');

        if (pending.kind === 'consultation') {
          sessionStorage.removeItem(CONSULT_PAY_KEY);
          sessionStorage.removeItem(CONSULT_PENDING_PAYMENT_KEY);
          const paid = verify?.data && typeof verify.data === 'object' ? verify.data : {};
          const paidStatus = String(paid.appointment_status || paid.booking?.status || '').toLowerCase();
          const confirmBase = pending.confirmBase || {};
          const paidRupees = readPaidConsultationRupees(
            { ...confirmBase, ...paid },
            confirmBase.amount,
          );
          sessionStorage.setItem(
            CONSULT_BOOKING_KEY,
            JSON.stringify({
              ...confirmBase,
              ...paid,
              appointment_status: paidStatus === 'completed' ? 'completed' : 'confirmed',
              ...(paidRupees != null ? { paid_amount: paidRupees, amount: paidRupees } : {}),
            }),
          );
          writeConfirmLock(pending.paymentId, '/consult/booking-confirm');
          return { navigateTo: '/consult/booking-confirm' };
        }

        sessionStorage.removeItem(CHECKOUT_KEY);
        const order = verify?.data?.order ?? verify?.data ?? pending.placed?.data ?? pending.placed ?? {};
        sessionStorage.setItem(
          ORDER_RESULT_KEY,
          JSON.stringify({
            order,
            items: Array.isArray(pending.items) ? pending.items : [],
          }),
        );
        await clearRef.current(Array.isArray(pending.items) ? pending.items : []);
        writeConfirmLock(pending.paymentId, '/order-confirmation');
        return { navigateTo: '/order-confirmation' };
      })()
        .catch((error) => ({
          phase: 'failed',
          message: error?.message || 'Unable to verify payment',
          recovery:
            pending.kind === 'diet'
              ? {
                  href: pending.dietPlanId ? contentHref('diet', pending.dietPlanId) : '/diet',
                  label: 'Back to diet plan',
                }
              : null,
        }))
        .finally(() => {
          if (paymentReturnInFlight?.key === flightKey) paymentReturnInFlight = null;
        });

      paymentReturnInFlight = { key: flightKey, promise: work };
      applyOutcome(await work);
    })();

    return () => {
      cancelled = true;
    };
  }, [navigate, params]);

  const retryVerify = () => {
    paymentReturnInFlight = null;
    setPhase('working');
    setMessage('');
    window.location.assign('/payment/return');
  };

  if (phase === 'failed' || phase === 'pending') {
    return (
      <AppShell tab="cart">
        <section className="co-page">
          <EmptyState
            title={phase === 'pending' ? 'Payment processing' : 'Payment not confirmed'}
            description={message}
            action={
              <>
                {phase === 'pending' ? (
                  <Button variant="primary" onClick={retryVerify}>
                    Check again
                  </Button>
                ) : null}
                {recovery ? (
                  <Button variant={phase === 'pending' ? 'secondary' : 'primary'} onClick={() => navigate(recovery.href)}>
                    {recovery.label}
                  </Button>
                ) : (
                  <>
                    <Button variant="secondary" onClick={() => navigate('/profile/orders')}>
                      My orders
                    </Button>
                    <Button variant="primary" onClick={() => navigate('/cart')}>
                      Back to cart
                    </Button>
                  </>
                )}
              </>
            }
          />
        </section>
      </AppShell>
    );
  }

  return (
    <AppShell tab="cart">
      <div className="co-verify" role="alertdialog" aria-live="assertive" aria-busy="true">
        <div className="co-verify__panel">
          <Loader2 className="co-verify__spinner" size={32} aria-hidden />
          <p>Verifying payment</p>
          <h2>Please do not close this page</h2>
          <p>
            Your payment is being confirmed with the bank. This can take a few seconds after UPI or
            net banking — do not pay again.
          </p>
        </div>
      </div>
    </AppShell>
  );
}
