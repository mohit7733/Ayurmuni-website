import { useState } from "react";
import { Link } from "react-router-dom";
import { Bell, BellRing, FileText, Leaf, Minus, Plus, Star } from "lucide-react";
import { formatRupee, resolveImageUrl } from "../home/catalog";
import { useCart } from "../hooks/useCart";
import { isCatalogItemComingSoon } from "../launch/comingSoonMode";
import {
  getAddQtyBlockMessage,
  getProductStockQty,
  isPrescriptionRequired,
  isProductOutOfStock,
} from "../product/stock";
import { requireAuth } from "../services/guestAuth";
import { PENDING_ACTION } from "../services/pendingAction";
import useResumePendingCartAction from "../hooks/useResumePendingCartAction";
import { showPrescriptionRequired } from "../services/prescriptionGate";
import { showSuccessToast } from "../config/key";
import { toggleWishlistItem, useWishlistFlag } from "../product/wishlistSync";
import { toggleNotifyItem, useNotifyFlag } from "../product/notifySync";
import { catalogHref } from "../site/catalogLinks";
import ComingSoonLayer from "./ComingSoonSection";
import Badge from "./ui/Badge";
import FavButton from "./ui/FavButton";
import CartAddButton from "./CartAddButton";

export default function ProductCard({
  item,
  onWishlistChange,
  cartButton = false,
  layout = "default",
  detailBase = "/products",
}) {
  const app = layout === "app";
  const { variantQuantities, addingVariantId, syncCartQuantity } = useCart();
  const variantId = String(item?.variant_id || "");
  const detailHref = catalogHref(item, detailBase);
  const canOpenDetail = Boolean(detailHref && detailHref !== detailBase);
  const cartQty = variantQuantities[variantId] ?? 0;
  const adding = addingVariantId === variantId;
  const image = resolveImageUrl(item);
  const price = formatRupee(item.selling_price ?? item.price);
  const mrp =
    item.mrp && Number(item.mrp) > Number(item.selling_price || 0)
      ? formatRupee(item.mrp)
      : "";
  const sellingNumber = Number(item?.selling_price ?? item?.price) || 0;
  const mrpNumber = Number(item?.mrp) || 0;
  const rawDiscount =
    mrpNumber > sellingNumber
      ? Math.round(((mrpNumber - sellingNumber) / mrpNumber) * 100)
      : 0;
  const discount = sellingNumber > 0 ? Math.min(99, rawDiscount) : rawDiscount;
  const out = isProductOutOfStock(item);
  const rx = isPrescriptionRequired(item);
  const stockQty = getProductStockQty(item);
  // Same cutoff and copy as the app listing card.
  const lowStockNote =
    !out && stockQty != null && stockQty > 0 && stockQty <= 5
      ? stockQty === 1
        ? "Hurry! Only 1 item left in stock."
        : `Selling fast! Only ${stockQty} items left.`
      : "";
  const subtitle = lowStockNote || item?.brand_name || item?.variant_title || "";
  const rating = item?.avg_rating || item?.average_rating || item?.rating || "0";
  const wish = useWishlistFlag(item);
  const [wishBusy, setWishBusy] = useState(false);
  const notified = useNotifyFlag(item);
  const [notifyBusy, setNotifyBusy] = useState(false);

  const updateQty = async (nextQty) => {
    if (
      !(await requireAuth("Please login to add items to cart", {
        pendingAction: {
          type: PENDING_ACTION.ADD_TO_CART,
          variantId,
          quantity: Math.max(1, Number(nextQty) || 1),
        },
      }))
    ) {
      return;
    }
    const next = Math.max(0, Number(nextQty) || 0);
    // Rx qty can only go down on the cart page — block decreases everywhere else.
    if (rx && next < cartQty) return;
    // Rx/stock gates only apply when adding.
    if (next > cartQty) {
      if (rx) {
        showPrescriptionRequired({ variantId, productName: item.name });
        return;
      }
      const block = getAddQtyBlockMessage(item, next);
      if (block) {
        showSuccessToast(block, "error");
        return;
      }
    }
    await syncCartQuantity(item, next);
  };

  // The nested CartAddButton resumes its own pending add; avoid running it twice.
  useResumePendingCartAction({
    variantId,
    ready: !(cartButton || app) && !out,
    resume: (pending) => updateQty(Math.max(1, Number(pending.quantity) || 1)),
  });

  const stopCardNav = (event) => {
    event.preventDefault();
    event.stopPropagation();
  };

  const toggleWish = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (wishBusy) return;
    if (!(await requireAuth("Please login to save wishlist items"))) return;
    if (!variantId) return;
    const prev = wish;
    setWishBusy(true);
    try {
      const result = await toggleWishlistItem(item);
      if (result === "error") {
        showSuccessToast("Unable to update wishlist", "error");
        return;
      }
      onWishlistChange?.(item, !prev);
    } finally {
      setWishBusy(false);
    }
  };

  const handleNotify = async (e) => {
    stopCardNav(e);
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

  const soon = isCatalogItemComingSoon(item, detailBase);

  return (
    <ComingSoonLayer active={soon} className="hm-soon-layer--card">
      <article className={`am-product-card ${app ? "am-product-card--app" : ""} ${out ? "is-out" : ""}`}>
        <div className="am-product-card__media">
          {image ? (
            <img
              src={image}
              alt={item.name || ""}
              loading="lazy"
              decoding="async"
            />
          ) : (
            <span className="am-product-card__placeholder" aria-hidden>
              <Leaf size={32} />
            </span>
          )}
          {app && out ? (
            <span className="am-product-card__corner is-oos">Out of Stock</span>
          ) : app && discount > 0 ? (
            <span className="am-product-card__corner">{discount}% OFF</span>
          ) : (
            <div className="am-product-card__badges">
              {discount > 0 ? <Badge tone="accent">{discount}% off</Badge> : null}
              {rx ? (
                <Badge tone="info" icon={<FileText size={12} aria-hidden />}>
                  Rx
                  <span className="am-sr-only"> — prescription required</span>
                </Badge>
              ) : null}
            </div>
          )}
          {!app && out ? (
            <span className="am-product-card__oos">Out of stock</span>
          ) : null}
          <FavButton
            corner
            on={wish}
            onClick={toggleWish}
            label={
              wish
                ? `Remove ${item.name || "item"} from wishlist`
                : `Add ${item.name || "item"} to wishlist`
            }
          />
        </div>

        <div className="am-product-card__body">
          <h3 className="am-product-card__name">
            {canOpenDetail ? (
              <Link className="am-stretched" to={detailHref}>
                {item.name}
              </Link>
            ) : (
              item.name
            )}
          </h3>
          {app ? (
            <>
              <p className={`am-product-card__sub ${lowStockNote ? "is-low" : ""}`}>
                {lowStockNote || subtitle || "\u00a0"}
              </p>
              <p className="am-product-card__price">
                <strong>{price}</strong>
                <span className="am-product-card__rate">
                  <Star size={11} aria-hidden />
                  {rating}
                </span>
              </p>
              <p className="am-product-card__mrp">
                {mrp ? (
                  <>
                    <span>MRP</span>
                    <s>{mrp}</s>
                  </>
                ) : (
                  "\u00a0"
                )}
              </p>
            </>
          ) : (
            <>
              {lowStockNote ? (
                <p className="am-product-card__sub is-low">{lowStockNote}</p>
              ) : null}
              <p className="am-product-card__price">
                <strong>{price}</strong>
                {mrp ? (
                  <s>
                    <span className="am-sr-only">MRP </span>
                    {mrp}
                  </s>
                ) : null}
                {discount > 0 ? <span className="am-product-card__off">{discount}% off</span> : null}
                <span className="am-product-card__rate">
                  <Star size={11} aria-hidden />
                  {rating}
                </span>
              </p>
            </>
          )}
        </div>

        <div className={`am-product-card__action ${app ? "is-overlay" : ""}`}>
          {cartButton || app ? (
            <CartAddButton item={item} compact={app} className={app ? "am-cart-btn--sm" : ""} />
          ) : out ? (
            <button
              type="button"
              className={`am-product-card__add am-product-card__notify${notified ? " is-notified" : ""}`}
              disabled={notifyBusy}
              aria-pressed={notified}
              onClick={handleNotify}
            >
              {notified ? <BellRing size={15} aria-hidden /> : <Bell size={15} aria-hidden />}
              {notifyBusy ? "Saving…" : notified ? "Notified" : "Notify Me"}
            </button>
          ) : cartQty > 0 ? (
            <div
              className="am-stepper"
              role="group"
              aria-label={`Quantity of ${item.name || "item"}`}
              onClick={stopCardNav}
            >
              <button
                type="button"
                onClick={(e) => {
                  stopCardNav(e);
                  if (rx) return;
                  updateQty(Math.max(0, cartQty - 1));
                }}
                disabled={rx}
                aria-label="Decrease quantity"
              >
                <Minus size={16} aria-hidden />
              </button>
              <span aria-live="polite">{cartQty}</span>
              <button
                type="button"
                onClick={(e) => {
                  stopCardNav(e);
                  updateQty(cartQty + 1);
                }}
                aria-label="Increase quantity"
              >
                <Plus size={16} aria-hidden />
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="am-product-card__add"
              disabled={adding}
              onClick={(e) => {
                stopCardNav(e);
                updateQty(1);
              }}
            >
              {adding ? "Adding…" : rx ? "Add (Rx)" : "Add to cart"}
            </button>
          )}
        </div>
      </article>
    </ComingSoonLayer>
  );
}
