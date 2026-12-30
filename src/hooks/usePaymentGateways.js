import { useCallback, useEffect, useState } from 'react';
import { isAuthenticated } from '../services/guestAuth';
import { getCustomerPaymentGateways } from '../services/orderService';
import { activeCustomerGateways, FALLBACK_GATEWAYS, resolveDefaultGateway } from '../payment/gateways';

/**
 * Live gateway list from `payments/customer/payment-gateways/`, same as the app.
 * Falls back to every web-runnable gateway when the list is empty or fails to load.
 */
export default function usePaymentGateways() {
  const [enabled, setEnabled] = useState(['cashfree']);
  const [loaded, setLoaded] = useState(false);
  const [picked, setPicked] = useState(null);

  const refresh = useCallback(async () => {
    // isAuthenticated() is async: it must be awaited, a bare call is always truthy.
    if (!(await isAuthenticated())) return ['cashfree'];
    let rows = [];
    try {
      const res = await getCustomerPaymentGateways();
      if (Array.isArray(res?.data)) rows = res.data;
      else if (Array.isArray(res?.data?.results)) rows = res.data.results;
    } catch {
      rows = [];
    }
    const next = activeCustomerGateways(rows) || FALLBACK_GATEWAYS;
    setEnabled(next);
    setLoaded(true);
    return next;
  }, []);

  useEffect(() => {
    refresh().catch(() => {});
  }, [refresh]);

  const gateway = picked && enabled.includes(picked) ? picked : resolveDefaultGateway(null, enabled);

  return { gateways: enabled, gateway, setGateway: setPicked, loaded, refresh };
}
