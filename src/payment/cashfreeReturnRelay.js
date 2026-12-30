// Hands a Cashfree return that landed inside the checkout modal or bank popup
// back to the page that opened checkout, so only that page verifies the payment.

export const CASHFREE_RETURN_MESSAGE = 'ayurmuni:cashfree-return';

const checkoutHost = (candidate) => {
  try {
    if (!candidate || candidate === window || candidate.closed) return null;
    if (candidate.location.origin !== window.location.origin) return null;
    return candidate.document.getElementById('cashfree-modal-container') ? candidate : null;
  } catch {
    return null;
  }
};

/** True when this /payment/return load was relayed to the checkout page. */
export const relayEmbeddedPaymentReturn = () => {
  if (typeof window === 'undefined') return false;
  if (!/^\/payment\/return\/?$/.test(window.location.pathname)) return false;
  let host = null;
  try {
    host = checkoutHost(window.top) || checkoutHost(window.opener) || checkoutHost(window.opener?.top);
  } catch {
    host = null;
  }
  if (!host) return false;
  host.postMessage(
    { type: CASHFREE_RETURN_MESSAGE, search: window.location.search },
    window.location.origin,
  );
  return true;
};
