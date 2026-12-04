import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { readAuthenticated } from '../services/guestAuth';
import { PENDING_ACTION, takePendingAction } from '../services/pendingAction';

const CART_ACTIONS = [PENDING_ACTION.ADD_TO_CART, PENDING_ACTION.BUY_NOW];

/**
 * Resume "Add to cart" / "Buy now" after login.
 *
 * The cart controls record a pending action ({ type, variantId, quantity }) before sending a
 * guest to login. The login flow returns to the same page; the control for that variant takes
 * the pending action once (takePendingAction clears it) and runs `resume(pending)`.
 * Buy now continues to the cart, as the button does for signed-in users.
 */
export default function useResumePendingCartAction({ variantId, ready = true, resume }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const resumedRef = useRef(false);
  const resumeRef = useRef(resume);
  resumeRef.current = resume;

  useEffect(() => {
    const id = String(variantId || '');
    if (resumedRef.current || !ready || !id) return undefined;
    if (!readAuthenticated()) return undefined;
    const pending = takePendingAction({
      pathname,
      matcher: (record) =>
        CART_ACTIONS.includes(record.type) && String(record.variantId || '') === id,
    });
    if (!pending) return undefined;
    resumedRef.current = true;
    // The pending record is already cleared, so this runs once even under StrictMode remounts.
    (async () => {
      const ok = await resumeRef.current?.(pending);
      if (ok !== false && pending.type === PENDING_ACTION.BUY_NOW) {
        navigate('/cart');
      }
    })();
    return undefined;
  }, [variantId, ready, pathname, navigate]);
}