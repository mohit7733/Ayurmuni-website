import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { ChevronRight, Leaf, Loader2, MapPin, Plus } from 'lucide-react';
import AppShell from '../components/AppShell';
import CouponApplyCard from '../components/CouponApplyCard';
import PageHeader from '../components/PageHeader';
import { formatRupee } from '../home/catalog';
import { catalogHref, prefetchCatalogSlugs } from '../site/catalogLinks';
import { useCart } from '../hooks/useCart';
import { useCheckoutCoupons } from '../hooks/useCheckoutCoupons';
import usePaymentGateways from '../hooks/usePaymentGateways';
import PaymentGatewaySelector from '../components/PaymentGatewaySelector';
import { findRemovedVariantIds, inspectCartVariants, withoutBlockedCheckoutItems } from '../cart/availability';
import {
  CHECKOUT_KEY,
  ORDER_RESULT_KEY,
  formatAddress,
  isCodAvailableForItems,
  isOrderSuccessful,
} from '../cart/mapCart';
import { calculateOrderFees, feeRateLabel, parseFeeQuoteConfig } from '../cart/feeQuote';
import {
  buildCartItemIds,
  buildOrderPayload,
  getOrderFeeQuote,
  placeOrder,
  verifyOrderPayment,
} from '../services/orderService';
import { getAddresses, listAddresses, user_profile } from '../services/profileService';
import { cartLineExceedsStock, formatOrderStockError, getAddQtyBlockMessage } from '../product/stock';
import { showSuccessToast } from '../config/key';
import { requireAuth } from '../services/guestAuth';
import { Badge, Button, EmptyState } from '../components/ui';
import { CHECKOUT_COPY as T } from '../content/checkout';
import '../design/pages/checkout.css';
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
} from '../payment/cashfree';
import { pickPaymentData, pickRazorpayKey, pickRazorpayOrderId, preloadRazorpay } from '../payment/razorpay';
import { openRazorpayCheckout, toRazorpayPaise } from '../payment/razorpayCheckout';
import { buildRazorpayOrderVerifyPayload, isPrepaidVerifyAcceptable } from '../payment/orderVerify';
import { placePrepaidOrderWithRetry } from '../payment/orderRetry';
import { trackMetaInitiateCheckout, trackMetaPurchase } from '../services/metaPixel';

const enrichNotFoundMessage = (message, cartItems) => {
  const lower = String(message || '').toLowerCase();
  if (!lower.includes('not found') && !lower.includes('does not exist') && !lower.includes('no product')) {
    return message;
  }
  const names = (cartItems || [])
    .map((item) => item.name || item.variant_title || item.product_name)
    .filter(Boolean);
  if (!names.length) return message;
  return `${message} (${names.join(', ')})`;
};

const isCouponOrderError = (message) => {
  const msg = String(message || '').toLowerCase();
  return msg.includes('coupon') || msg.includes('matching product') || msg.includes('does not apply');
};

const money = (value) => formatRupee(value, { decimals: 2 });

/** POST order/ confirmed a ₹0 order (100% coupon) server-side: no gateway to open. */
const isFreeOrderResponse = (result) => {
  const data = result?.data && typeof result.data === 'object' ? result.data : {};
  return data.payment_required === false || data.confirmed === true || /^free_/i.test(String(data.gateway_order_id || ''));
};

export default function Checkout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { clearOrderedItems } = useCart();
  const [items, setItems] = useState([]);
  const [addresses, setAddresses] = useState([]);
  const [addressId, setAddressId] = useState('');
  const [method, setMethod] = useState('cod');
  const [feeConfig, setFeeConfig] = useState(null);
  const [feeLoading, setFeeLoading] = useState(false);
  const [feeError, setFeeError] = useState(null);
  const [billExpanded, setBillExpanded] = useState(true);
  const [placing, setPlacing] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [orderError, setOrderError] = useState('');
  const { gateways, gateway, setGateway } = usePaymentGateways();

  useEffect(() => {
    preloadCashfree();
  }, []);

  useEffect(() => {
    if (gateway === 'razorpay') preloadRazorpay();
  }, [gateway]);

  const saveCheckoutItems = (next) => {
    setItems(next);
    sessionStorage.setItem(CHECKOUT_KEY, JSON.stringify(next));
  };

  useEffect(() => {
    const fromState = location.state?.selectedProducts;
    const raw = Array.isArray(fromState) && fromState.length
      ? fromState
      : (() => {
          try {
            const cached = JSON.parse(sessionStorage.getItem(CHECKOUT_KEY) || '[]');
            return Array.isArray(cached) ? cached : [];
          } catch {
            return [];
          }
        })();
    saveCheckoutItems(withoutBlockedCheckoutItems(raw));
  }, [location.state]);

  useEffect(() => {
    const ids = items.map((item) => item.variant_id).filter(Boolean);
    if (!ids.length) return undefined;
    let alive = true;
    inspectCartVariants(ids).then(({ removedIds: gone, stockById }) => {
      if (!alive) return;
      const stocked = items.map((item) => {
        const stock = stockById[String(item.variant_id)];
        return stock == null ? item : { ...item, available_quantity: stock, stock };
      });
      const over = stocked.find((item) => cartLineExceedsStock(item));
      if (over) {
        showSuccessToast(
          getAddQtyBlockMessage(over, Number(over.quantity) || 0, { cartLine: true }) || T.overStock,
          'error',
        );
        navigate('/cart', { state: { tab: over.source === 'prescribed' ? 'prescribed' : 'cart' } });
        return;
      }
      const next = withoutBlockedCheckoutItems(stocked, gone);
      if (next.length === items.length) return;
      saveCheckoutItems(next);
      showSuccessToast(next.length ? T.removedMany : T.removedOne, 'error');
    });
    return () => {
      alive = false;
    };
  }, [items]);

  useEffect(() => {
    const picked = location.state?.selectedAddress;
    if (!picked?.id) return;
    setAddressId(String(picked.id));
    setAddresses((prev) => {
      const exists = prev.some((item) => String(item.id) === String(picked.id));
      return exists
        ? prev.map((item) => (String(item.id) === String(picked.id) ? { ...item, ...picked } : item))
        : [picked, ...prev];
    });
  }, [location.state?.selectedAddress]);

  useEffect(() => {
    (async () => {
      if (!(await requireAuth('Please login to checkout'))) return;
      const profileRes = await user_profile();
      const profile =
        profileRes?.data && !Array.isArray(profileRes.data) ? profileRes.data : profileRes;
      const fromProfile = Array.isArray(profile?.addresses) ? profile.addresses : [];
      const addressRes = await getAddresses();
      const list = listAddresses(addressRes);
      const merged = list.length ? list : fromProfile;
      setAddresses((_prev) => {
        if (!location.state?.selectedAddress?.id) return merged;
        const picked = location.state.selectedAddress;
        const exists = merged.some((item) => String(item.id) === String(picked.id));
        return exists
          ? merged.map((item) => (String(item.id) === String(picked.id) ? { ...item, ...picked } : item))
          : [picked, ...merged];
      });
      if (!location.state?.selectedAddress?.id) {
        const def = merged.find((item) => item?.is_default) || merged[0];
        if (def?.id) setAddressId(String(def.id));
      }
    })();
  }, [location.state?.selectedAddress]);

  const cartItemIds = useMemo(
    () => buildCartItemIds(items),
    [items],
  );
  const subtotal = useMemo(
    () => items.reduce((sum, item) => sum + Number(item.price) * Number(item.quantity), 0),
    [items],
  );
  const itemUnits = useMemo(
    () => items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0),
    [items],
  );
  const codAvailable = isCodAvailableForItems(items);

  const {
    coupons,
    eligibleCoupons,
    loading: couponsLoading,
    applied: appliedCoupon,
    error: couponError,
    discount: couponDiscount,
    applyCode,
    remove: removeCoupon,
  } = useCheckoutCoupons('product', subtotal);

  useEffect(() => {
    if (!codAvailable && method === 'cod') setMethod('online');
  }, [codAvailable, method]);

  useEffect(() => {
    if (!cartItemIds.length) {
      setFeeConfig(null);
      setFeeError(null);
      return undefined;
    }
    let alive = true;
    setFeeLoading(true);
    (async () => {
      const parseQuote = (res) => {
        const quoteData = res?.data ?? res;
        const summary = quoteData?.summary ?? {};
        const hasRates = Boolean(
          quoteData?.configurations?.gst ||
            quoteData?.configurations?.platform_fee ||
            quoteData?.configurations?.delivery ||
            (Array.isArray(quoteData?.items) && quoteData.items.length) ||
            summary?.item_total ||
            summary?.gst ||
            summary?.platform_fee ||
            summary?.delivery_charge ||
            summary?.delivery_charges,
        );
        const parsed = hasRates
          ? parseFeeQuoteConfig(
              {
                ...quoteData,
                configurations: quoteData?.configurations || {
                  gst: { flat: Number(summary.gst ?? summary.product_gst) || 0 },
                  platform_fee: { flat: Number(summary.platform_fee) || 0 },
                  delivery: {
                    charges: Number(
                      summary.delivery_charge ?? summary.delivery_charges ?? summary.shipping_charges,
                    ) || 0,
                    free_delivery_minimum_order_value: summary.free_delivery_minimum_order_value,
                  },
                  cod: { flat: Number(summary.cod_charges ?? summary.cod) || 0 },
                },
              },
              subtotal,
              { ignoreConsultationFee: true },
            )
          : null;
        return parsed;
      };
      try {
        const couponCode = String(appliedCoupon?.code || '').trim();
        const res = await getOrderFeeQuote({
          cart_item_ids: cartItemIds,
          coupon_code: appliedCoupon?.code,
        });
        if (!alive) return;
        let parsed = parseQuote(res);
        let failMessage = res?.message || res?.data?.message;
        if (parsed && !parsed.quotedCouponCode) parsed.quotedCouponCode = couponCode;
        // Coupon / product mismatch: retry the base quote without the coupon (same as the app).
        if (!parsed && couponCode) {
          const baseRes = await getOrderFeeQuote({ cart_item_ids: cartItemIds });
          if (!alive) return;
          parsed = parseQuote(baseRes);
          if (!parsed) failMessage = baseRes?.message || baseRes?.data?.message || failMessage;
        }
        setFeeConfig(parsed);
        if (!parsed) {
          const rawMsg = failMessage || 'Unable to load order fees. Please try again.';
          const lower = String(rawMsg).toLowerCase();
          const missingProduct =
            lower.includes('not found') ||
            lower.includes('does not exist') ||
            lower.includes('not available') ||
            lower.includes('out of stock');
          if (missingProduct) {
            const gone = await findRemovedVariantIds(items.map((item) => item.variant_id));
            if (!alive) return;
            const next = withoutBlockedCheckoutItems(items, gone);
            if (next.length !== items.length) {
              saveCheckoutItems(next);
              showSuccessToast(next.length ? T.removedMany : T.removedOne, 'error');
              return;
            }
          }
          const enriched = enrichNotFoundMessage(rawMsg, items);
          setFeeError(enriched);
        } else {
          setFeeError(null);
        }
      } catch (error) {
        if (alive) {
          setFeeConfig(null);
          setFeeError(enrichNotFoundMessage(error?.message || 'Unable to load order fees. Please try again.', items));
        }
      } finally {
        if (alive) setFeeLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [cartItemIds, appliedCoupon?.code, subtotal]);

  const feeBreakdown = useMemo(
    () =>
      calculateOrderFees({
        quote: feeConfig,
        fallbackSubtotal: subtotal,
        localDiscount: couponDiscount,
        includeCod: method === 'cod',
        couponCode: appliedCoupon?.code,
      }),
    [feeConfig, subtotal, couponDiscount, method, appliedCoupon?.code],
  );

  const quotedLineTotal = (item) => {
    const id = String(item.cart_item_id || item.id || '');
    const quoted = (feeConfig?.items || []).find((row) => row.id && row.id === id);
    if (quoted?.sellingPrice > 0) {
      return quoted.sellingPrice * (quoted.quantity || Number(item.quantity) || 1);
    }
    return Number(item.price) * Number(item.quantity);
  };

  const shipping = feeBreakdown.shipping;
  const gst = feeBreakdown.gst;
  const platform = feeBreakdown.platformFee;
  const codFee = feeBreakdown.cod;
  const total = feeBreakdown.total;
  const selectedAddress = addresses.find((item) => String(item.id) === String(addressId));
  const busy = placing || verifying;
  // Online (prepaid) total without COD charges; ₹0 means the coupon covers everything.
  const prepaidTotal = Math.round((Number(total) - (method === 'cod' ? Number(codFee) || 0 : 0)) * 100) / 100;
  const isFreeOrder =
    Boolean(feeConfig) && !feeLoading && !feeError && Boolean(appliedCoupon?.code) && prepaidTotal <= 0;

  useEffect(() => {
    // A ₹0 order is placed as prepaid; the server confirms it without a gateway.
    if (isFreeOrder && method === 'cod') setMethod('online');
  }, [isFreeOrder, method]);

  const failMessage = (result, fallback) =>
    formatOrderStockError(result?.message) ||
    formatOrderStockError(result?.data?.message) ||
    result?.message ||
    result?.data?.message ||
    fallback;

  const finishOrder = async (result, orderedItems = items) => {
    sessionStorage.removeItem(CHECKOUT_KEY);
    const order = result?.data?.order ?? result?.data ?? result;
    sessionStorage.setItem(
      ORDER_RESULT_KEY,
      JSON.stringify({
        order,
        items: orderedItems,
      }),
    );
    const orderCode = order?.order_code || order?.id || '';
    trackMetaPurchase({
      eventId: `order_${orderCode || Date.now()}`,
      contentIds: (orderedItems || []).map((line) => line?.variant_id || line?.id).filter(Boolean),
      contentType: 'product',
      value: Number(order?.total_amount ?? total) || undefined,
      currency: 'INR',
      numItems: itemUnits || orderedItems?.length,
      orderId: String(orderCode || ''),
    });
    // Order is confirmed (COD placed / payment verified): empty the ordered lines everywhere.
    await clearOrderedItems(orderedItems);
    navigate('/order-confirmation', { replace: true });
  };

  const handleCouponFailure = (message) => {
    if (isCouponOrderError(message) && appliedCoupon) {
      removeCoupon();
      showSuccessToast(
        'This coupon does not apply to items in your cart. Coupon removed — try placing the order again.',
        'error',
      );
      return true;
    }
    return false;
  };

  const handleCod = async () => {
    if (!codAvailable) {
      showSuccessToast('COD is disabled for this order', 'error');
      return;
    }
    if (!addressId) {
      showSuccessToast('Please select a delivery address', 'error');
      return;
    }
    trackMetaInitiateCheckout({
      contentIds: (items || []).map((line) => line?.variant_id || line?.id).filter(Boolean),
      contentType: 'product',
      value: total,
      currency: 'INR',
      numItems: itemUnits || items?.length,
    });
    setPlacing(true);
    setOrderError('');
    try {
      const result = await placeOrder(
        buildOrderPayload({
          mode: 'cod',
          delivery_address_id: addressId,
          cartItems: items,
          shipping_charges: shipping,
          cod_charges: codFee,
          shipping_method: 'STD',
          prepaid_amount: total,
          coupon_code: appliedCoupon?.code,
        }),
      );
      if (isOrderSuccessful(result)) {
        await finishOrder(result);
        return;
      }
      const failMsg = enrichNotFoundMessage(failMessage(result, 'Order failed'), items);
      if (handleCouponFailure(failMsg)) return;
      setOrderError(failMsg);
      showSuccessToast(failMsg, 'error');
    } catch (error) {
      const failMsg = enrichNotFoundMessage(formatOrderStockError(error?.message) || error?.message || 'Order failed', items);
      if (handleCouponFailure(failMsg)) return;
      setOrderError(failMsg);
      showSuccessToast(failMsg, 'error');
    } finally {
      setPlacing(false);
    }
  };

  // Razorpay prepaid: order already created by POST order/ -> modal -> order/verify-payment/.
  const payWithRazorpay = async (result, orderedItems, payable) => {
    const rzPayment = pickPaymentData(result) || {};
    const key = pickRazorpayKey(rzPayment);
    const orderId = pickRazorpayOrderId(rzPayment);
    if (payable <= 0 && !orderId && isOrderSuccessful(result)) {
      await finishOrder(result, orderedItems);
      return;
    }
    if (!key || !orderId) {
      const failMsg = !key ? 'Payment key missing from order response' : 'Razorpay order was not created';
      setOrderError(failMsg);
      showSuccessToast(failMsg, 'error');
      return;
    }
    let profile = {};
    try {
      profile = (await user_profile())?.data || {};
    } catch {
      profile = {};
    }
    const outcome = await openRazorpayCheckout({
      key,
      orderId,
      amountPaise: toRazorpayPaise(rzPayment.amount, payable),
      description: 'Order payment',
      customerName: [profile.first_name, profile.last_name].filter(Boolean).join(' ').trim() || profile.full_name,
      customerEmail: profile.email,
      customerPhone: profile.phone_number || profile.mobile || profile.phone,
    });
    if (outcome.status === 'cancelled') {
      showSuccessToast('Payment cancelled. You can try again anytime.', 'error');
      return;
    }
    if (outcome.status === 'failed') {
      setOrderError(outcome.message);
      showSuccessToast(outcome.message, 'error');
      return;
    }
    setVerifying(true);
    try {
      const rz = outcome.response || {};
      const verify = await verifyOrderPayment(
        buildRazorpayOrderVerifyPayload({ paymentId: rzPayment.payment_id, orderId, result: rz }),
      );
      if (isPrepaidVerifyAcceptable(verify, rz)) {
        showSuccessToast('Payment Successful', 'success');
        await finishOrder(verify?.data?.order ? verify : result, orderedItems);
      } else {
        const failMsg = failMessage(verify, 'Payment verification failed. Some items may be out of stock.');
        setOrderError(failMsg);
        showSuccessToast(failMsg, 'error');
      }
    } finally {
      setVerifying(false);
    }
  };

  const handleOnline = async () => {
    if (!addressId) {
      showSuccessToast('Please add a delivery address before checkout', 'error');
      return;
    }
    if (!items.length) {
      showSuccessToast('Cart is empty', 'error');
      return;
    }
    if (items.some((item) => !(item.cart_item_id ?? item.id))) {
      showSuccessToast('Cart item id missing. Please refresh cart.', 'error');
      return;
    }
    setPlacing(true);
    setOrderError('');
    try {
      const { result, items: orderedItems, amount: payable } = await placePrepaidOrderWithRetry({
        items,
        amount: total,
        couponCode: appliedCoupon?.code || '',
        send: ({ items: cartItems, amount, couponCode }) =>
          placeOrder(
            buildOrderPayload({
              mode: 'prepaid',
              payment_gateway: gateway,
              delivery_address_id: addressId,
              cartItems,
              shipping_charges: shipping,
              cod_charges: 0,
              shipping_method: 'STD',
              prepaid_amount: amount,
              coupon_code: couponCode,
            }),
          ),
        onItemsDropped: (kept) => {
          saveCheckoutItems(kept);
          showSuccessToast('Out of stock items were removed from this order.', 'error');
        },
        onCouponRejected: () => {
          removeCoupon();
          showSuccessToast('This coupon does not apply to items in your cart. Continuing without it.', 'error');
        },
      });
      // success: true with "Complete payment to confirm order" is a created gateway order.
      if (!result?.success) {
        const failMsg = enrichNotFoundMessage(failMessage(result, 'Order failed'), orderedItems);
        setOrderError(failMsg);
        showSuccessToast(failMsg, 'error');
        return;
      }
      const payment = pickPaymentData(result);
      if (isFreeOrderResponse(result)) {
        showSuccessToast(T.freeOrderPlaced, 'success');
        await finishOrder(result, orderedItems);
        return;
      }
      if (gateway === 'razorpay') {
        await payWithRazorpay(result, orderedItems, payable);
        return;
      }
      const checkout = extractCashfreeCheckout(result);
      if (!checkout.sessionId) {
        if (payable <= 0 && isOrderSuccessful(result)) {
          await finishOrder(result, orderedItems);
          return;
        }
        if (import.meta.env.DEV) {
          console.warn('[checkout] prepaid order response has no Cashfree payment session', {
            hasSession: Boolean(checkout.sessionId),
            hasOrderId: Boolean(checkout.orderId),
            keys: Object.keys(payment || {}),
          });
        }
        const failMsg =
          'Online payment is not configured right now. Please choose Cash on Delivery or contact support.';
        setOrderError(failMsg);
        showSuccessToast(failMsg, 'error');
        return;
      }
      if (!checkout.paymentId && payment?.payment_id) checkout.paymentId = String(payment.payment_id);
      saveCashfreePending({
        kind: 'order',
        paymentId: checkout.paymentId,
        orderId: checkout.orderId,
        recordId: String(result?.data?.id || result?.data?.order?.id || result?.data?.order_id || '').trim(),
        gatewayPaymentId: checkout.gatewayPaymentId,
        signature: checkout.signature,
        sessionId: checkout.sessionId,
        items: orderedItems,
        placed: result,
      });
      const cfResult = await openCashfreeCheckout({
        sessionId: checkout.sessionId,
        mode: checkout.mode,
        paymentId: checkout.paymentId,
      });
      // Cashfree finished through a redirect: verify on /payment/return.
      if (cfResult?.redirect) {
        setVerifying(true);
        goToCashfreePaymentReturn();
        return;
      }
      if (!shouldVerifyCashfreePayment(cfResult)) {
        clearCashfreePending();
        showSuccessToast('Payment cancelled. You can try again anytime.', 'error');
        return;
      }
      setVerifying(true);
      try {
        const payload = buildCashfreeVerifyPayload(checkout, cfResult);
        if (!payload.payment_id || !payload.gateway_order_id) {
          const failMsg = 'Payment details missing. Please try again.';
          setOrderError(failMsg);
          showSuccessToast(failMsg, 'error');
          return;
        }
        const verify = await verifyCashfreeUntilSettled(verifyOrderPayment, {
          ...payload,
          cashfree_order_id: payload.gateway_order_id,
        });
        const completed = Boolean(cfResult?.paymentDetails);
        if (isCashfreePaymentVerified(verify)) {
          clearCashfreePending();
          showSuccessToast('Payment Successful', 'success');
          await finishOrder(verify?.data ? verify : result, orderedItems);
        } else if (completed) {
          const failMsg = failMessage(verify, 'Payment verification failed');
          setOrderError(failMsg);
          showSuccessToast(failMsg, 'error');
        } else {
          clearCashfreePending();
          const failMsg = cfResult?.error?.message
            ? String(cfResult.error.message)
            : 'Payment cancelled. You can try again anytime.';
          showSuccessToast(failMsg, 'error');
        }
      } finally {
        setVerifying(false);
      }
    } catch (error) {
      setVerifying(false);
      const failMsg = enrichNotFoundMessage(formatOrderStockError(error?.message) || error?.message || 'Something went wrong. Please try again.', items);
      if (handleCouponFailure(failMsg)) return;
      setOrderError(failMsg);
      showSuccessToast(failMsg, 'error');
    } finally {
      setPlacing(false);
    }
  };

  const place = async () => {
    const { stockById } = await inspectCartVariants(items.map((item) => item.variant_id));
    const over = items
      .map((item) => {
        const stock = stockById[String(item.variant_id)];
        return stock == null ? item : { ...item, available_quantity: stock, stock };
      })
      .find((item) => cartLineExceedsStock(item));
    if (over) {
      showSuccessToast(
        getAddQtyBlockMessage(over, Number(over.quantity) || 0, { cartLine: true }) || T.overStock,
        'error',
      );
      navigate('/cart', { state: { tab: over.source === 'prescribed' ? 'prescribed' : 'cart' } });
      return;
    }
    if (!feeConfig) {
      showSuccessToast(feeError || 'Unable to load order fees. Please try again.', 'error');
      return;
    }
    if (!selectedAddress?.id) {
      showSuccessToast('Please add a delivery address before checkout', 'error');
      return;
    }
    if (isFreeOrder) {
      handleOnline();
      return;
    }
    if (method === 'cod') {
      if (!codAvailable) {
        showSuccessToast('COD is disabled for this order', 'error');
        return;
      }
      handleCod();
      return;
    }
    handleOnline();
  };

  if (!items.length) {
    return (
      <AppShell tab="cart">
        <section className="co-page">
          <PageHeader
            title={T.title}
            subtitle={T.emptyTitle}
            onBack={() => navigate('/cart', { replace: true })}
          />
          <EmptyState
            title={T.emptyTitle}
            description={T.emptyText}
            action={
              <Button variant="primary" onClick={() => navigate('/cart')}>
                {T.backToCart}
              </Button>
            }
          />
        </section>
      </AppShell>
    );
  }

  return (
    <AppShell tab="cart">
      <section className="co-page">
        <PageHeader
          title={T.title}
          subtitle={T.itemsInOrder(itemUnits)}
          onBack={() => navigate('/cart', { replace: true })}
        />

        <div className="co-layout">
          <div className="co-main">
            <button
              type="button"
              className="co-card co-address"
              onClick={() =>
                navigate('/profile/addresses', {
                  state: { returnTo: '/checkout', selectedAddress },
                })
              }
            >
              {selectedAddress ? (
                <>
                  <div className="co-address__copy">
                    <p className="co-kicker">
                      <MapPin size={14} aria-hidden />
                      {T.deliverTo}
                      <Badge tone="neutral" size="sm">
                        {selectedAddress.address_type_name || selectedAddress.address_type || 'Home'}
                      </Badge>
                    </p>
                    <p className="co-address__line">{formatAddress(selectedAddress)}</p>
                  </div>
                  <span className="am-btn am-btn--ghost am-btn--sm" aria-hidden>
                    <span className="am-btn__label">{T.changeAddress}</span>
                    <ChevronRight size={16} aria-hidden />
                  </span>
                </>
              ) : (
                <>
                  <div className="co-address__copy">
                    <strong>{T.addAddress}</strong>
                    <p className="co-address__hint">{T.addAddressHint}</p>
                  </div>
                  <span className="am-btn am-btn--primary am-btn--sm" aria-hidden>
                    <Plus size={16} aria-hidden />
                    <span className="am-btn__label">{T.add}</span>
                  </span>
                </>
              )}
            </button>

            <div className="co-card co-items-card">
              <h2>{T.itemsInOrder(itemUnits)}</h2>
              {items.map((item) => (
                <button
                  key={item.id || item.variant_id}
                  type="button"
                  className="co-item"
                  onClick={async () => {
                    if (!item.variant_id) return;
                    await prefetchCatalogSlugs();
                    navigate(catalogHref(item, "/products"));
                  }}
                >
                  <span className="co-item__thumb">
                    {item.image ? (
                      <img src={item.image} alt="" loading="lazy" decoding="async" />
                    ) : (
                      <Leaf size={20} aria-hidden />
                    )}
                  </span>
                  <p className="co-item__name">
                    {item.name}
                    <small>{T.qty(item.quantity)}</small>
                  </p>
                  <strong className="co-item__price">
                    {money(quotedLineTotal(item))}
                  </strong>
                </button>
              ))}
            </div>

            <div className="co-card">
              <h2>{T.paymentTitle}</h2>
              {isFreeOrder ? <p className="co-online-hint">{T.freeOrderHint}</p> : null}
              {isFreeOrder ? null : (
              <div className="co-pay" role="radiogroup" aria-label={T.paymentTitle}>
                <button
                  type="button"
                  role="radio"
                  aria-checked={method === 'online'}
                  className={`co-pay__option${method === 'online' ? ' is-on' : ''}`}
                  onClick={() => setMethod('online')}
                >
                  <strong>{T.payOnline}</strong>
                  <small>{T.payOnlineHint}</small>
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={method === 'cod'}
                  className={`co-pay__option${method === 'cod' ? ' is-on' : ''}${codAvailable ? '' : ' is-off'}`}
                  onClick={() => {
                    if (!codAvailable) return;
                    setMethod('cod');
                  }}
                  disabled={!codAvailable}
                >
                  <strong>{T.cod}</strong>
                  <small>{codAvailable ? T.codHint : T.codUnavailable}</small>
                </button>
              </div>
              )}
              {method === 'online' && !isFreeOrder ? <p className="co-online-hint">{T.onlineHint}</p> : null}
              {method === 'online' && !isFreeOrder ? (
                <PaymentGatewaySelector gateways={gateways} selected={gateway} onSelect={setGateway} disabled={busy} />
              ) : null}
            </div>

            <div className="co-card">
              <CouponApplyCard
                coupons={coupons}
                eligibleCoupons={eligibleCoupons}
                cartAmount={subtotal}
                loading={couponsLoading}
                applied={appliedCoupon}
                discount={feeBreakdown.discount || couponDiscount}
                payable={total}
                error={couponError}
                checkoutScope="product"
                onApply={applyCode}
                onRemove={removeCoupon}
              />
            </div>
          </div>

          <aside className="co-summary" aria-label={T.billTitle}>
            <div className="co-card co-bill">
              <button
                type="button"
                className="co-bill-toggle"
                onClick={() => setBillExpanded((open) => !open)}
                aria-expanded={billExpanded}
              >
                <h2>{T.billTitle}</h2>
                <span>{billExpanded ? T.hide : T.show}</span>
              </button>
              {feeLoading ? <p className="co-online-hint">{T.calculating}</p> : null}
              {feeError ? <p className="co-error">{feeError}</p> : null}
              {billExpanded ? (
                <>
                  <p className="co-bill__row">
                    <span>{T.itemTotal}</span>
                    <span>{money(feeBreakdown.baseAmount)}</span>
                  </p>
                  {feeBreakdown.discount > 0 ? (
                    <p className="co-bill__row is-success">
                      <span>{T.discount}</span>
                      <span>− {money(feeBreakdown.discount)}</span>
                    </p>
                  ) : null}
                  {feeBreakdown.discount > 0 || feeBreakdown.itemsAfterDiscount !== feeBreakdown.baseAmount ? (
                    <p className="co-bill__row">
                      <span>{T.subTotal}</span>
                      <span>{money(feeBreakdown.itemsAfterDiscount)}</span>
                    </p>
                  ) : null}
                  <p className={`co-bill__row${feeBreakdown.freeDelivery && !shipping ? ' is-success' : ''}`}>
                    <span>
                      {feeBreakdown.freeDelivery
                        ? T.freeDelivery(formatRupee(feeBreakdown.freeDeliveryMinimum))
                        : T.delivery}
                    </span>
                    <span>
                      {!feeConfig
                        ? '—'
                        : shipping > 0
                          ? money(shipping)
                          : feeBreakdown.freeDelivery || !(feeBreakdown.freeDeliveryMinimum > 0)
                            ? T.free
                            : feeConfig.deliveryFeeKnown === false
                              ? 'Unavailable'
                              : money(0)}
                    </span>
                  </p>
                  {feeConfig && feeBreakdown.deliveryNotice ? (
                    <p className="co-online-hint">{feeBreakdown.deliveryNotice}</p>
                  ) : null}
                  {method === 'cod' ? (
                    <p className="co-bill__row">
                      <span>{T.codCharges}</span>
                      <span>{money(codFee)}</span>
                    </p>
                  ) : null}
                  {platform > 0 ? (
                    <p className="co-bill__row">
                      <span>{feeRateLabel(T.platformFee, feeBreakdown.platformRate)}</span>
                      <span>{money(platform)}</span>
                    </p>
                  ) : null}
                  {gst > 0 ? (
                    <p className="co-bill__row">
                      <span>{feeRateLabel(T.gst, feeBreakdown.gstRate)}</span>
                      <span>{money(gst)}</span>
                    </p>
                  ) : null}
                </>
              ) : null}
              <p className="co-bill__row is-total">
                <span>{T.grandTotal}</span>
                <span>{money(total)}</span>
              </p>
            </div>

            <ul className="co-trust">
              <li>{T.trustSecure}</li>
              <li>{T.trustDelivery}</li>
              <li>{T.trustGenuine}</li>
            </ul>

            {orderError ? <p className="co-error" role="alert">{orderError}</p> : null}

            <div className="co-sticky">
              <div className="co-sticky__meta">
                <strong>{money(total)}</strong>
                <small className="co-sticky__hint">
                  <span>{isFreeOrder ? T.nothingToPay : method === 'cod' ? T.payOnDelivery : T.payNow}</span>
                  <span className="co-sticky__sep" aria-hidden>
                    ·
                  </span>
                  <span>{T.itemsInOrder(itemUnits)}</span>
                </small>
              </div>
              <Button
                variant="primary"
                disabled={busy || feeLoading || Boolean(feeError) || !selectedAddress}
                loading={busy}
                onClick={place}
              >
                {busy ? T.placing : isFreeOrder || method === 'cod' ? T.placeOrder : T.payNow}
              </Button>
            </div>
          </aside>
        </div>

      </section>

      {verifying ? (
        <div className="co-verify" role="alertdialog" aria-live="assertive" aria-busy="true">
          <div className="co-verify__panel">
            <Loader2 className="co-verify__spinner" size={32} aria-hidden />
            <p>{T.verifyingLabel}</p>
            <h2>{T.verifyingTitle}</h2>
            <p>{T.verifyingText}</p>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
}
