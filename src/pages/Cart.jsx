import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  FileText,
  Leaf,
  Minus,
  Plus,
  RefreshCw,
  Search,
  ShoppingBag,
  Stethoscope,
  Trash2,
} from "lucide-react";
import AppShell from "../components/AppShell";
import { formatRupee } from "../home/catalog";
import { catalogHref, prefetchCatalogSlugs } from "../site/catalogLinks";
import { useCart } from "../hooks/useCart";
import { inspectCartVariants } from "../cart/availability";
import { buildCartSections, CHECKOUT_KEY } from "../cart/mapCart";
import {
  buildDoctorDetailRoute,
  buildUploadVerifyRoute,
  groupRxLines,
  isApprovedUploadLine,
  isCartQtyLocked,
  groupSubtotal,
  toggleGroupSelection,
} from "../cart/rxGroups";
import {
  cartLineExceedsStock,
  getAddQtyBlockMessage,
  getCartInventoryQty,
  isPrescriptionRequired,
} from "../product/stock";
import { showPrescriptionRequired } from "../services/prescriptionGate";
import { calculateLiveCartFees, calculateOrderFees, parseFeeQuoteConfig } from "../cart/feeQuote";
import { CartDeliveryProgress, CartTrust } from "../components/CartDeliveryInfo";
import { getOrderFeeQuote } from "../services/orderService";
import { invalidateApiCache } from "../services/apiClient";
import {
  getStatusLabel,
  isPrescriptionApproved,
  isPrescriptionRejected,
} from "../services/prescriptionService";
import { requireAuth } from "../services/guestAuth";
import { showSuccessToast } from "../config/key";
import {
  Badge,
  Button,
  Modal,
  SectionHold,
  Tabs,
} from "../components/ui";
import { CART_COPY as T } from "../content/cart";
import "../design/pages/cart.css";
import "../design/pages/cart-premium.css";

const rxTone = (item) => {
  if (isPrescriptionApproved(item))
    return { label: T.rxApproved, tone: "success" };
  if (isPrescriptionRejected(item))
    return { label: T.rxRejected, tone: "danger" };
  return { label: getStatusLabel(item) || T.rxWaiting, tone: "warning" };
};

const formatRxDate = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

export default function Cart() {
  const navigate = useNavigate();
  const location = useLocation();
  const { cartData, loading, fetchCart, syncCartQuantity, addingVariantId } =
    useCart();
  const [tab, setTab] = useState(location.state?.tab === "prescribed" ? "prescribed" : "cart");
  const [selected, setSelected] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const [fees, setFees] = useState(null);
  const [feeLoading, setFeeLoading] = useState(false);
  const [settledFeeKey, setSettledFeeKey] = useState(null);
  const [qtyConfirm, setQtyConfirm] = useState(null);
  const [collapsedRx, setCollapsedRx] = useState({});
  const [removedIds, setRemovedIds] = useState(() => new Set());
  const [stockByVariant, setStockByVariant] = useState({});
  const doctorQtyRef = useRef({});

  useEffect(() => {
    (async () => {
      if (!(await requireAuth("Please login to view your cart"))) return;
      fetchCart();
    })();
  }, [fetchCart]);

  const sections = useMemo(() => buildCartSections(cartData), [cartData]);
  const cartSection = sections.find((s) => s.type === "cart");
  const prescribedSection = sections.find((s) => s.type === "prescribed");
  const cartCount = cartSection?.items.length ?? 0;
  const prescribedCount = prescribedSection?.items.length ?? 0;
  const rawVisible =
    (tab === "prescribed" ? prescribedSection : cartSection)?.items || [];
  const visible = useMemo(
    () =>
      rawVisible.map((item) => {
        const catalogStock = stockByVariant[String(item.variant_id)];
        const withStock =
          catalogStock == null
            ? item
            : { ...item, available_quantity: catalogStock, stock: catalogStock };
        if (removedIds.has(String(item.variant_id))) {
          return { ...withStock, _isRemoved: true, _isOutOfStock: true };
        }
        if (catalogStock === 0) return { ...withStock, _isOutOfStock: true };
        return withStock;
      }),
    [rawVisible, removedIds, stockByVariant],
  );
  const removedCount = visible.filter((item) => item._isRemoved).length;
  const outOfStockCount = visible.filter(
    (item) => item._isOutOfStock && !item._isRemoved,
  ).length;
  const overStockCount = visible.filter((item) => cartLineExceedsStock(item)).length;

  const variantKey = sections
    .flatMap((section) => section.items.map((item) => item.variant_id))
    .filter(Boolean)
    .join(",");

  useEffect(() => {
    const ids = variantKey ? variantKey.split(",") : [];
    if (!ids.length) {
      setRemovedIds(new Set());
      setStockByVariant({});
      return undefined;
    }
    let alive = true;
    inspectCartVariants(ids).then(({ removedIds: gone, stockById }) => {
      if (!alive) return;
      setRemovedIds(new Set(gone));
      setStockByVariant(stockById);
    });
    return () => {
      alive = false;
    };
  }, [variantKey]);

  const idKey = sections
    .flatMap((s) => s.items.map((item) => item.id))
    .join(",");

  useEffect(() => {
    if (!sections.length) {
      setSelected([]);
      return;
    }
    if (prescribedSection?.items?.length && !cartSection?.items?.length) {
      setTab("prescribed");
    }
    const selectable = sections
      .flatMap((s) => s.items)
      .filter((item) => !item._isOutOfStock)
      .map((item) => item.id);
    setSelected(selectable);
  }, [
    idKey,
    sections,
    cartSection?.items?.length,
    prescribedSection?.items?.length,
  ]);

  useEffect(() => {
    if (tab === "cart" && !cartCount && prescribedCount) setTab("prescribed");
  }, [tab, cartCount, prescribedCount]);

  const blockedIds = visible
    .filter((item) => item._isOutOfStock || item._isRemoved)
    .map((item) => item.id)
    .join(",");

  useEffect(() => {
    if (!blockedIds) return;
    const blocked = new Set(blockedIds.split(","));
    setSelected((prev) => {
      const next = prev.filter((id) => !blocked.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [blockedIds]);

  const selectedProducts = visible.filter(
    (item) => selected.includes(item.id) && !item._isOutOfStock,
  );
  const subtotal = selectedProducts.reduce(
    (sum, item) => sum + Number(item.price) * Number(item.quantity),
    0,
  );
  const cartItemIds = selectedProducts
    .map((item) => String(item.cart_item_id || item.id || "").trim())
    .filter(Boolean);
  const feeKey = JSON.stringify([cartItemIds, Math.round(subtotal * 100) / 100]);

  useEffect(() => {
    if (!cartItemIds.length) {
      setFees(null);
      setFeeLoading(false);
      return undefined;
    }
    // Wait for an in-flight cart quantity update to land on the server before quoting fees,
    // otherwise order/fee-quote returns the previous quantity and never re-runs after sync.
    if (addingVariantId) {
      setFeeLoading(true);
      return undefined;
    }
    let alive = true;
    setFeeLoading(true);
    (async () => {
      try {
        const res = await getOrderFeeQuote({ cart_item_ids: cartItemIds });
        if (!alive) return;
        const data = res?.data ?? res;
        const parsed = parseFeeQuoteConfig(data, subtotal, { ignoreConsultationFee: true });
        setFees(parsed ? { ...parsed, cartKey: feeKey } : null);
      } catch {
        if (alive) setFees(null);
      } finally {
        if (alive) {
          setFeeLoading(false);
          setSettledFeeKey(feeKey);
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [cartItemIds.join(","), subtotal, addingVariantId]);

  const quotePending =
    cartItemIds.length > 0 &&
    (Boolean(addingVariantId) ||
      feeLoading ||
      Boolean(fees && fees.cartKey !== feeKey) ||
      (!fees && settledFeeKey !== feeKey));
  const liveEstimate = Boolean(fees && quotePending);
  const liveSubtotal = fees
    ? selectedProducts.reduce((sum, item) => {
        const id = String(item.cart_item_id || item.id || "").trim();
        const quoted = (fees.items || []).find((row) => row.id && row.id === id);
        const price = quoted ? quoted.sellingPrice : Number(item.price);
        return sum + price * Number(item.quantity);
      }, 0)
    : subtotal;
  const feeBreakdown = !cartItemIds.length
    ? calculateOrderFees({ quote: null, fallbackSubtotal: 0, includeCod: false })
    : liveEstimate
      ? calculateLiveCartFees({ quote: fees, subtotal: liveSubtotal })
      : calculateOrderFees({
          quote: fees,
          fallbackSubtotal: subtotal,
          includeCod: false,
        });
  const shipping = feeBreakdown.shipping;
  const gst = feeBreakdown.gst;
  const platform = feeBreakdown.platformFee;
  const payable = feeBreakdown.total;
  const itemTotal = fees ? feeBreakdown.baseAmount : subtotal;

  // Doctor vs uploaded-prescription groups (uploads grouped by prescription_request_id).
  const rxGroups = useMemo(
    () => (tab === "prescribed" ? groupRxLines(visible) : []),
    [tab, visible],
  );

  const toggle = (id, disabled) => {
    if (disabled) return;
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const toggleAll = () => {
    const ids = visible
      .filter((item) => !item._isOutOfStock)
      .map((item) => item.id);
    const allOn = ids.length > 0 && ids.every((id) => selected.includes(id));
    setSelected(
      allOn
        ? selected.filter((id) => !ids.includes(id))
        : [...new Set([...selected, ...ids])],
    );
  };

  const onRefresh = async () => {
    setRefreshing(true);
    doctorQtyRef.current = {};
    invalidateApiCache("cart/"); // manual refresh must hit the network, not the 10s GET cache
    await fetchCart();
    setRefreshing(false);
  };

  const changeQty = async (item, action) => {
    const isPrescribed = item.source === "prescribed";
    const approvedUpload = isApprovedUploadLine(item);
    const rxRequired =
      isPrescriptionRequired(item) || item.prescription_required;
    const oldQty = Math.max(0, Number(item.quantity) || 0);
    const lockedQty = isCartQtyLocked(item);

    // Increase on Rx / approved-upload lines opens the same prescription modal as product pages.
    if (
      action === "plus" &&
      (approvedUpload || (rxRequired && !isPrescribed))
    ) {
      showPrescriptionRequired({
        variantId: item.variant_id,
        productName: item.name,
      });
      return;
    }

    let nextQty =
      action === "remove" ? 0 : action === "minus" ? Math.max(0, oldQty - 1) : oldQty + 1;
    // Backend rejects any quantity above stock, even a decrease (70 -> 69 when 22 are
    // available). Step straight down to the available stock instead.
    if (action === "minus" && nextQty > 0) {
      const stockNow = getCartInventoryQty(item);
      if (stockNow != null && stockNow > 0 && nextQty > stockNow) nextQty = stockNow;
    }
    // Stock caps how many can be added. It must not block a lower quantity.
    if (nextQty > oldQty) {
      const stockMsg = getAddQtyBlockMessage(item, nextQty, {
        cartLine: true,
        currentQty: oldQty,
      });
      if (stockMsg) {
        showSuccessToast(stockMsg, "error");
        return;
      }
    }

    if (lockedQty && action === "plus") {
      const doctorQty =
        doctorQtyRef.current[item.id] ??
        (Number(item.prescribed_quantity) || oldQty);
      doctorQtyRef.current[item.id] = doctorQty;
      setQtyConfirm({
        item,
        oldQty,
        nextQty,
        doctorQty,
      });
      return;
    }

    await syncCartQuantity(item, nextQty);
  };

  const confirmPrescribedBump = async () => {
    if (!qtyConfirm) return;
    const { item } = qtyConfirm;
    setQtyConfirm(null);
    // App confirmPrescribedQtyIncrease: never send a line without variant + cart item ids.
    const safeVariantId = String(item?.variant_id || "").trim();
    const safeCartItemId = String(item?.cart_item_id || item?.id || "").trim();
    if (!safeVariantId || !safeCartItemId) {
      showSuccessToast("Unable to update this item. Please refresh cart.", "error");
      return;
    }
    await syncCartQuantity(item, qtyConfirm.nextQty);
  };

  const goCheckout = async () => {
    const checkoutProducts = selectedProducts.filter(
      (item) => !item._isOutOfStock && !item._isRemoved,
    );
    if (!checkoutProducts.length) {
      showSuccessToast(
        "Unavailable items can’t be checked out. Remove them or select an available product.",
        "error",
      );
      return;
    }
    const { removedIds: gone, stockById } = await inspectCartVariants(
      checkoutProducts.map((item) => item.variant_id),
    );
    setStockByVariant((prev) => ({ ...prev, ...stockById }));
    if (gone.length) {
      setRemovedIds((prev) => new Set([...prev, ...gone]));
      showSuccessToast(
        gone.length === 1
          ? "This product is no longer available. Remove it from the cart to continue."
          : "Some products are no longer available. Remove them from the cart to continue.",
        "error",
      );
      return;
    }
    const stocked = checkoutProducts.map((item) => {
      const stock = stockById[String(item.variant_id)];
      return stock == null ? item : { ...item, available_quantity: stock, stock };
    });
    const overStock = stocked.find(
      (item) =>
        cartLineExceedsStock(item) ||
        Boolean(
          getAddQtyBlockMessage(item, Number(item.quantity) || 0, {
            cartLine: true,
          }),
        ),
    );
    if (overStock) {
      showSuccessToast(
        getAddQtyBlockMessage(overStock, Number(overStock.quantity) || 0, {
          cartLine: true,
        }) || "Some items are out of stock. Please update quantities.",
        "error",
      );
      return;
    }
    sessionStorage.setItem(CHECKOUT_KEY, JSON.stringify(checkoutProducts));
    navigate("/checkout", { state: { selectedProducts: checkoutProducts } });
  };

  const mrpOf = (item) => {
    const mrp = Number(item.mrp) || 0;
    const price = Number(item.price) || 0;
    return mrp > price ? mrp : 0;
  };
  const openCartProduct = async (item) => {
    if (!item?.variant_id) return;
    await prefetchCatalogSlugs();
    const href = catalogHref(item, "/products");
    if (!href || href === "/products" || href === "/medicines") return;
    navigate(href);
  };
  const renderLine = (item) => {
    const adding = addingVariantId === item.variant_id;
    const isPrescribed = item.source === "prescribed";
    const approvedUpload = isApprovedUploadLine(item);
    const lockedQty = isCartQtyLocked(item);
    const mrp = mrpOf(item);
    const qty = Number(item.quantity) || 0;
    const stockQty = getCartInventoryQty(item);
    const overStock = cartLineExceedsStock(item);
    const lineTotal = Number(item.price) * qty;
    const mrpTotal = mrp ? mrp * qty : 0;
    return (
      <article
        key={item.id}
        className={`cp-line${item._isOutOfStock ? " is-oos" : ""}`}
      >
        <input
          type="checkbox"
          className="cp-check"
          checked={selected.includes(item.id) && !item._isOutOfStock}
          disabled={item._isOutOfStock || item._isRemoved}
          aria-label={T.selectItem}
          onChange={() => toggle(item.id, item._isOutOfStock)}
        />
        <button
          type="button"
          className="cp-line__thumb"
          onClick={() => openCartProduct(item)}
          aria-label={item.name || "View product"}
        >
          {item.image ? (
            <img src={item.image} alt="" loading="lazy" decoding="async" />
          ) : (
            <Leaf size={22} aria-hidden />
          )}
        </button>
        <div className="cp-line__body">
          <button
            type="button"
            className="cp-line__name"
            onClick={() => openCartProduct(item)}
          >
            {item.name}
          </button>
          {item.size || item._isOutOfStock || overStock ? (
            <p className="cp-line__meta">
              {item.size ? <span>{item.size}</span> : null}
              {item._isOutOfStock ? (
                <span className="cp-line__oos">
                  {item._isRemoved ? T.notAvailable : T.outOfStock}
                </span>
              ) : overStock ? (
                <span className="cp-line__oos">{T.onlyAvailable(stockQty)}</span>
              ) : null}
            </p>
          ) : null}
          <p className="cp-line__price">
            <strong>{quoteMoney(lineTotal)}</strong>
            {qty > 1 ? (
              <span className="cp-line__math">
                {quoteMoney(Number(item.price))} × {qty}
              </span>
            ) : null}
            {mrpTotal ? <s>MRP {quoteMoney(mrpTotal)}</s> : null}
          </p>
          {isPrescribed && (item.appointment_id || item.consultation_id) ? (
            <button
              type="button"
              className="cp-line__rx"
              onClick={() =>
                navigate(
                  `/profile/prescriptions/${item.consultation_id || item.appointment_id}`,
                  {
                    state: {
                      appointment_id: item.appointment_id,
                      consultation_id: item.consultation_id,
                      prescription_id: item.prescription_id,
                      doctorData: {
                        doctor_name: item.doctorName,
                        id: item.doctor_id,
                        doctor_id: item.doctor_id,
                      },
                    },
                  },
                )
              }
            >
              <FileText size={13} aria-hidden /> {T.viewPrescription}
            </button>
          ) : null}
        </div>
        <div className="cp-line__side">
          <div
            className="cp-stepper"
            role="group"
            aria-label={`Quantity of ${item.name || "item"}`}
          >
            <button
              type="button"
              aria-label={T.decreaseQty}
              onClick={() => changeQty(item, "minus")}
            >
              <Minus size={14} aria-hidden />
            </button>
            <span aria-live="polite">{item.quantity}</span>
            <button
              type="button"
              aria-label={T.increaseQty}
              disabled={item._isOutOfStock || overStock}
              onClick={() => changeQty(item, "plus")}
            >
              <Plus size={14} aria-hidden />
            </button>
          </div>
          {overStock && stockQty > 0 ? (
            <button
              type="button"
              className="cp-stockfix"
              disabled={adding}
              onClick={() => syncCartQuantity(item, stockQty)}
            >
              {T.useAvailable(stockQty)}
            </button>
          ) : null}
          {!isPrescribed ? (
            <button
              type="button"
              className="cp-remove"
              disabled={adding}
              onClick={() => changeQty(item, "remove")}
            >
              <Trash2 size={13} aria-hidden />
              {T.remove}
            </button>
          ) : null}
        </div>
      </article>
    );
  };

  const unitCount = visible.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  const selectedUnits = selectedProducts.reduce(
    (sum, item) => sum + (Number(item.quantity) || 0),
    0,
  );
  const quoteMoney = (value) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return "";
    return `₹${n.toLocaleString("en-IN", {
      minimumFractionDigits: fees ? 2 : 0,
      maximumFractionDigits: fees ? 2 : 0,
    })}`;
  };
  const showTabs = cartCount + prescribedCount > 0;
  const isEmpty = !visible.length;
  const allSelected =
    visible.filter((i) => !i._isOutOfStock).every((i) => selected.includes(i.id)) &&
    visible.some((i) => !i._isOutOfStock);
  const checkoutBlocked = selectedProducts.some((item) => cartLineExceedsStock(item));
  const busy = refreshing || loading;
  const awaitingQuote = quotePending && !liveEstimate;
  const totalLabel = awaitingQuote ? "…" : quoteMoney(payable);
  const showDeliveryProgress = Boolean(fees) && selectedProducts.length > 0 && feeBreakdown.freeDeliveryMinimum > 0;
  const deliveryLabel = !selectedProducts.length ? (
    "—"
  ) : awaitingQuote ? (
    "…"
  ) : !fees ? (
    "Unavailable"
  ) : shipping > 0 ? (
    quoteMoney(shipping)
  ) : feeBreakdown.freeDelivery ? (
    <span className="cp-free">{T.free}</span>
  ) : feeBreakdown.freeDeliveryMinimum > 0 ? (
    feeBreakdown.deliveryNotice && fees.deliveryFeeKnown === false ? "Unavailable" : quoteMoney(0)
  ) : (
    <span className="cp-free">{T.free}</span>
  );

  return (
    <AppShell tab="cart">
      <section className="cp-page">
        <header className="cp-head">
          <button
            type="button"
            className="cp-iconbtn"
            onClick={() => navigate(-1)}
            aria-label="Back"
          >
            <ArrowLeft size={18} aria-hidden />
          </button>
          <div className="cp-head__copy">
            <h1 className="cp-head__title">{T.title}</h1>
            <p className="cp-head__desc">
              {unitCount ? T.itemsCount(unitCount) : T.subtitleEmpty}
            </p>
          </div>
          <div className="cp-head__actions">
            <button
              type="button"
              className="cp-iconbtn"
              onClick={() => navigate("/search")}
              aria-label={T.search}
              title={T.search}
            >
              <Search size={17} aria-hidden />
            </button>
            <button
              type="button"
              className="cp-iconbtn"
              onClick={onRefresh}
              disabled={busy}
              aria-label={busy ? T.refreshing : T.refresh}
              title={T.refresh}
            >
              <RefreshCw size={17} aria-hidden className={busy ? "ct-spin" : undefined} />
            </button>
          </div>
        </header>

        {loading && !sections.length ? (
          <SectionHold label={T.loading} minHeight={280} />
        ) : isEmpty && !showTabs ? (
          <div className="cp-empty">
            <span className="cp-empty__icon" aria-hidden>
              <ShoppingBag size={26} />
            </span>
            <h2>{tab === "prescribed" ? T.emptyRxTitle : T.emptyTitle}</h2>
            <p>{tab === "prescribed" ? T.emptyRxText : T.emptyText}</p>
            <div className="cp-empty__actions">
              <button type="button" className="cp-btn cp-btn--ghost" onClick={() => navigate("/search")}>
                {T.search}
              </button>
              <button
                type="button"
                className="cp-btn"
                onClick={() => navigate("/products/category?mode=both")}
              >
                {T.shopProducts}
              </button>
            </div>
          </div>
        ) : (
          <div className="cp-layout">
            <div className="cp-card cp-items">
              {showTabs ? (
                <div className="cp-tabs-wrap">
                  <Tabs
                    className="cp-tabs"
                    label={T.tabsLabel}
                    value={tab}
                    onChange={setTab}
                    items={[
                      { id: "cart", label: T.tabCart(cartCount) },
                      { id: "prescribed", label: T.tabPrescribed(prescribedCount) },
                    ]}
                  />
                </div>
              ) : null}
              {!isEmpty ? <CartTrust /> : null}
              {showDeliveryProgress && !isEmpty ? (
                <CartDeliveryProgress breakdown={feeBreakdown} formatMoney={quoteMoney} />
              ) : null}
              {!isEmpty ? (
                <div className="cp-items__bar">
                  <label className="cp-selectall">
                    <input type="checkbox" className="cp-check" checked={allSelected} onChange={toggleAll} />
                    {T.selectAll}
                  </label>
                </div>
              ) : null}

              {removedCount > 0 || outOfStockCount > 0 || overStockCount > 0 ? (
                <p className="cp-notice" role="status">
                  {[
                    T.unavailableBanner(removedCount, outOfStockCount),
                    overStockCount > 0 ? T.overStockBanner : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                </p>
              ) : null}

              {isEmpty ? (
                <div className="cp-empty cp-empty--inline">
                  <span className="cp-empty__mark" aria-hidden>
                    {tab === "prescribed" ? <Stethoscope size={28} /> : <ShoppingBag size={26} />}
                  </span>
                  <h2>{tab === "prescribed" ? T.emptyRxTitle : T.emptyTitle}</h2>
                  <p>{tab === "prescribed" ? T.emptyRxText : T.emptyText}</p>
                  {tab !== "prescribed" ? (
                    <div className="cp-empty__actions">
                      <button
                        type="button"
                        className="cp-btn"
                        onClick={() => navigate("/products/category?mode=both")}
                      >
                        {T.shopProducts}
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : tab === "prescribed" ? (
                rxGroups.map((group) => {
                  const meta = group.meta || {};
                  const tone = rxTone(meta);
                  const isUpload = group.kind === "upload";
                  const groupIds = group.items
                    .filter((line) => !line._isOutOfStock)
                    .map((line) => line.id);
                  const groupSelected =
                    groupIds.length > 0 && groupIds.every((id) => selected.includes(id));
                  const groupTotal = groupSubtotal(group);
                  const open = collapsedRx[group.key] !== true;
                  const detailsRoute = isUpload
                    ? buildUploadVerifyRoute(group)
                    : buildDoctorDetailRoute(group);
                  return (
                    <div
                      key={group.key}
                      className={`cp-rx${isUpload ? " cp-rx--upload" : ""}`}
                    >
                      <header className="cp-rx__head">
                        <label className="cp-rx__label">
                          <input
                            type="checkbox"
                            className="cp-check"
                            checked={groupSelected}
                            disabled={!groupIds.length}
                            onChange={() => setSelected((prev) => toggleGroupSelection(prev, group))}
                          />
                          <span className="cp-rx__copy">
                            <span className="cp-rx__kicker">
                              {isUpload ? T.uploadedRx : T.doctorRx}
                            </span>
                            <strong>
                              {isUpload
                                ? [
                                    T.itemsCount(group.items.length),
                                    groupTotal != null ? formatRupee(groupTotal, { decimals: 2 }) : "",
                                  ]
                                    .filter(Boolean)
                                    .join(" · ")
                                : meta.doctor_name || group.items[0]?.doctorName || "Doctor"}
                            </strong>
                            <span className="cp-rx__meta">
                              {[
                                meta.patient_name,
                                formatRxDate(meta.created_at || group.items[0]?.rx_created_at),
                                T.itemsCount(group.items.length),
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                          </span>
                        </label>
                        <Badge tone={tone.tone}>{tone.label}</Badge>
                      </header>
                      {open ? group.items.map(renderLine) : null}
                      <footer className="cp-rx__foot">
                        <button
                          type="button"
                          className="cp-rx__link"
                          aria-expanded={open}
                          onClick={() =>
                            setCollapsedRx((prev) => ({ ...prev, [group.key]: open }))
                          }
                        >
                          {open ? T.hideItems : T.showItems}
                          {open ? (
                            <ChevronUp size={14} aria-hidden />
                          ) : (
                            <ChevronDown size={14} aria-hidden />
                          )}
                        </button>
                        {detailsRoute ? (
                          <button
                            type="button"
                            className="cp-rx__link cp-rx__link--primary"
                            onClick={() => navigate(detailsRoute.path, { state: detailsRoute.state })}
                          >
                            {T.rxDetails}
                            <ChevronRight size={14} aria-hidden />
                          </button>
                        ) : null}
                      </footer>
                    </div>
                  );
                })
              ) : (
                <>
                  {visible.map(renderLine)}
                  <div className="cp-browse-more">
                    <button
                      type="button"
                      className="cp-btn cp-btn--ghost"
                      onClick={() => navigate("/products/category?mode=both")}
                    >
                      {T.shopProducts}
                    </button>
                  </div>
                </>
              )}
            </div>

            {!isEmpty ? (
              <aside className="cp-card cp-summary" aria-label="Order summary">
                <h2 className="cp-summary__title">
                  Order summary
                  <span>{T.itemsCount(selectedUnits)}</span>
                </h2>
                <dl className="cp-bill">
                  <div>
                    <dt>{T.itemTotal}</dt>
                    <dd>{awaitingQuote ? "…" : quoteMoney(itemTotal)}</dd>
                  </div>
                  <div>
                    <dt>
                      {feeBreakdown.freeDeliveryMinimum > 0
                        ? T.deliveryFreeAbove(quoteMoney(feeBreakdown.freeDeliveryMinimum))
                        : T.delivery}
                    </dt>
                    <dd>
                      {deliveryLabel}
                    </dd>
                  </div>
                  {showDeliveryProgress && !feeBreakdown.freeDelivery ? (
                    <div className="cp-bill__delivery">
                      <CartDeliveryProgress breakdown={feeBreakdown} formatMoney={quoteMoney} compact />
                    </div>
                  ) : null}
                  {fees && selectedProducts.length > 0 && feeBreakdown.deliveryNotice ? (
                    <p className="cp-bill__note cp-bill__delivery-note">{feeBreakdown.deliveryNotice}</p>
                  ) : null}
                  {!fees && !awaitingQuote && selectedProducts.length > 0 ? (
                    <p className="cp-bill__note cp-bill__delivery-note">
                      Delivery could not be loaded. Refresh the cart or check the final amount at checkout.
                    </p>
                  ) : null}
                  {gst > 0 ? (
                    <div>
                      <dt>{T.gst}</dt>
                      <dd>{quoteMoney(gst)}</dd>
                    </div>
                  ) : null}
                  {platform > 0 ? (
                    <div>
                      <dt>{T.platformFee}</dt>
                      <dd>{quoteMoney(platform)}</dd>
                    </div>
                  ) : null}
                  <div className="cp-bill__total">
                    <dt>{T.total}</dt>
                    <dd>{totalLabel}</dd>
                  </div>
                </dl>
                <button
                  type="button"
                  className="cp-btn cp-btn--checkout"
                  disabled={!selectedProducts.length || checkoutBlocked}
                  onClick={goCheckout}
                >
                  {T.checkout}
                  <ArrowRight size={16} aria-hidden />
                </button>
              </aside>
            ) : null}
          </div>
        )}

        {!isEmpty ? (
          <div className="cp-bar">
            <div className="cp-bar__meta">
              <strong>{totalLabel}</strong>
              <span>{T.itemsCount(selectedUnits)}</span>
            </div>
            <button
              type="button"
              className="cp-btn cp-btn--checkout"
              disabled={!selectedProducts.length || checkoutBlocked}
              onClick={goCheckout}
            >
              {T.checkout}
              <ArrowRight size={16} aria-hidden />
            </button>
          </div>
        ) : null}
      </section>

      <Modal
        open={Boolean(qtyConfirm)}
        onClose={() => setQtyConfirm(null)}
        title={T.qtyConfirmTitle}
        description={
          (qtyConfirm
            ? T.qtyConfirmBody(qtyConfirm.doctorQty, qtyConfirm.item.name)
            : undefined)
            +" And after you confirm, your changes will be shown in the cart page."
        }
        footer={
          <>
            <Button variant="secondary" onClick={() => setQtyConfirm(null)}>
              {T.qtyConfirmKeep}
            </Button>
            <Button variant="primary" onClick={confirmPrescribedBump}>
              {T.qtyConfirmAdd}
            </Button>
          </>
        }
      />
    </AppShell>
  );
}
