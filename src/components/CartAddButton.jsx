import { useEffect, useRef, useState } from "react";
import { Bell, BellRing, Check, Loader2, Minus, Plus, ShoppingBag } from "lucide-react";
import { useCart } from "../hooks/useCart";
import {
  getAddQtyBlockMessage,
  isPrescriptionRequired,
  isProductOutOfStock,
} from "../product/stock";
import { requireAuth } from "../services/guestAuth";
import { PENDING_ACTION } from "../services/pendingAction";
import useResumePendingCartAction from "../hooks/useResumePendingCartAction";
import { showPrescriptionRequired } from "../services/prescriptionGate";
import { showSuccessToast } from "../config/key";
import { toggleNotifyItem, useNotifyFlag } from "../product/notifySync";
import "../design/cart-button.css";

/**
 * Premium in-card cart control: Add → Adding… → Added ✓ → quantity stepper.
 * Uses the same cart context + stock/Rx rules as the product detail page.
 * Every click stops propagation so the parent card never navigates.
 */
export default function CartAddButton({ item, className = "", compact = false }) {
  const { variantQuantities, addingVariantId, syncCartQuantity } = useCart();
  const variantId = String(item?.variant_id ?? item?.variantId ?? "");
  const cartQty = variantQuantities[variantId] ?? 0;
  const [busy, setBusy] = useState(false);
  // Own busy flag: the cart context tracks only one in-flight variant at a time.
  const adding = busy || (Boolean(variantId) && addingVariantId === variantId);
  const out = isProductOutOfStock(item);
  const rx = isPrescriptionRequired(item);
  const name = item?.name || "item";
  const [justAdded, setJustAdded] = useState(false);
  const timer = useRef(0);
  const [firstAdd, setFirstAdd] = useState(false);
  const notified = useNotifyFlag(item);
  const [notifyBusy, setNotifyBusy] = useState(false);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const stop = (event) => {
    event.preventDefault();
    event.stopPropagation();
  };

  const updateQty = async (nextQty) => {
    if (!variantId) return false;
    if (
      !(await requireAuth("Please login to add items to cart", {
        pendingAction: {
          type: PENDING_ACTION.ADD_TO_CART,
          variantId,
          quantity: Math.max(1, Number(nextQty) || 1),
        },
      }))
    ) {
      return false;
    }
    const next = Math.max(0, Number(nextQty) || 0);
    // Rx qty can only go down on the cart page — block decreases everywhere else.
    if (rx && next < cartQty) return false;
    // Rx/stock gates only on increase.
    if (next > cartQty) {
      if (rx) {
        showPrescriptionRequired({ variantId, productName: item?.name });
        return false;
      }
      const block = getAddQtyBlockMessage(item, next);
      if (block) {
        showSuccessToast(block, "error");
        return false;
      }
    }
    setBusy(true);
    let ok = false;
    try {
      ok = await syncCartQuantity({ ...item, variant_id: variantId }, next);
    } finally {
      setBusy(false);
    }
    if (ok === false) showSuccessToast("Try again to add into cart", "error");
    return ok !== false;
  };

  const onAdd = async (event) => {
    stop(event);
    setFirstAdd(true);
    const ok = await updateQty(1);
    setFirstAdd(false);
    if (!ok) return;
    setJustAdded(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setJustAdded(false), 1100);
  };

  useResumePendingCartAction({
    variantId,
    ready: !out,
    resume: (pending) => updateQty(Math.max(1, Number(pending.quantity) || 1)),
  });

  const base = `am-cart-btn ${className}`.trim();

  const onNotify = async (event) => {
    stop(event);
    if (notifyBusy || !variantId) return;
    if (!(await requireAuth("Please login to request restock notifications"))) return;
    setNotifyBusy(true);
    try {
      const result = await toggleNotifyItem(item);
      showSuccessToast(result.message, result.ok ? "success" : "error");
    } finally {
      setNotifyBusy(false);
    }
  };

  if (out) {
    return (
      <button
        type="button"
        className={`${base} is-notify${notified ? " is-notified" : ""}${notifyBusy ? " is-loading" : ""}`}
        disabled={notifyBusy}
        aria-busy={notifyBusy || undefined}
        aria-pressed={notified}
        aria-label={notified ? `Cancel restock notification for ${name}` : `Notify me when ${name} is back in stock`}
        onClick={onNotify}
      >
        {notifyBusy ? (
          <Loader2 size={14} aria-hidden className="am-cart-btn__spin" />
        ) : notified ? (
          <BellRing size={14} aria-hidden />
        ) : (
          <Bell size={14} aria-hidden />
        )}
        {notified ? "Notified" : "Notify Me"}
      </button>
    );
  }

  if (justAdded) {
    return (
      <span className={`${base} is-added`} role="status">
        <Check size={16} aria-hidden strokeWidth={2.6} />
        Added
      </span>
    );
  }

  if (cartQty > 0 && !(firstAdd && !justAdded)) {
    return (
      <div
        className={`${base} is-qty`}
        role="group"
        aria-label={`Quantity of ${name}`}
        onClick={stop}
      >
        <button
          type="button"
          disabled={rx}
          aria-label={`Decrease quantity of ${name}`}
          onClick={(e) => {
            stop(e);
            if (rx) return;
            updateQty(Math.max(0, cartQty - 1));
          }}
        >
          <Minus size={15} aria-hidden />
        </button>
        <span aria-live="polite">{cartQty}</span>
        <button
          type="button"
          aria-label={`Increase quantity of ${name}`}
          onClick={(e) => {
            stop(e);
            updateQty(cartQty + 1);
          }}
        >
          <Plus size={15} aria-hidden />
        </button>
      </div>
    );
  }

  return (
    <button
      type="button"
      className={`${base}${adding ? " is-loading" : ""}`}
      disabled={adding}
      aria-busy={adding || undefined}
      aria-label={`${rx ? "Add with prescription" : "Add to cart"}: ${name}`}
      onClick={onAdd}
    >
      {adding ? (
        <Loader2 size={16} className="am-cart-btn__spin" aria-hidden />
      ) : compact ? null : (
        <ShoppingBag size={15} aria-hidden />
      )}
      {adding ? (compact ? "…" : "Adding…") : compact ? "ADD" : rx ? "Add (Rx)" : "Add to cart"}
    </button>
  );
}
