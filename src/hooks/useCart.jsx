import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  addUpdateCart,
  cartMetrics,
  findCartItemIdByVariant,
  getAllCart,
  getCartLineId,
  getVariantIdFromItem,
} from '../services/cartService';
import { isAuthenticated, requireAuth } from '../services/guestAuth';
import { showSuccessToast } from '../config/key';
import { invalidateApiCache, subscribeApiSession } from '../services/apiClient';
import { pickOrderedCartLines } from '../cart/clearOrdered';
import { trackMetaAddToCart } from '../services/metaPixel';

const CartContext = createContext(null);
const apiFreshCart = () => getAllCart({ cache: false });

const countQuantities = (quantities) =>
  Object.values(quantities || {}).reduce((sum, qty) => sum + (Number(qty) || 0), 0);

const patchLineList = (items, matches, nextQty) => {
  if (!Array.isArray(items)) return items;
  return items.flatMap((line) => {
    if (!matches(line)) return [line];
    if (nextQty <= 0) return [];
    return [{ ...line, quantity: nextQty }];
  });
};

/** Keep cart lines in step with the quantity shown before the server answers. */
const patchCartLineQty = (cartData, variantId, cartItemId, nextQty) => {
  if (!cartData || typeof cartData !== 'object') return cartData;
  const matches = (line) => {
    const lineId = getCartLineId(line);
    if (cartItemId) return lineId === cartItemId;
    return getVariantIdFromItem(line) === variantId;
  };
  const next = { ...cartData };
  if (next.my_cart) {
    next.my_cart = { ...next.my_cart, items: patchLineList(next.my_cart.items, matches, nextQty) };
  }
  if (Array.isArray(next.prescription_cart?.items)) {
    next.prescription_cart = {
      ...next.prescription_cart,
      items: next.prescription_cart.items.map((group) => {
        if (Array.isArray(group?.items)) {
          return { ...group, items: patchLineList(group.items, matches, nextQty) };
        }
        if (!matches(group)) return group;
        return nextQty <= 0 ? null : { ...group, quantity: nextQty };
      }).filter(Boolean),
    };
  }
  if (Array.isArray(next.items)) next.items = patchLineList(next.items, matches, nextQty);
  return next;
};

export function CartProvider({ children }) {
  const [variantQuantities, setVariantQuantities] = useState({});
  const [itemCount, setItemCount] = useState(0);
  const [cartData, setCartData] = useState(null);
  const [addingVariantId, setAddingVariantId] = useState('');
  const [loading, setLoading] = useState(false);
  // Only the newest cart read may write state: rapid qty changes each call fetchCart.
  const cartRequestRef = useRef(0);
  const quantitiesRef = useRef({});
  const cartDataRef = useRef(null);
  const qtySyncRef = useRef({});

  useEffect(() => {
    quantitiesRef.current = variantQuantities;
  }, [variantQuantities]);

  useEffect(() => {
    cartDataRef.current = cartData;
  }, [cartData]);

  const applyMetrics = useCallback((response) => {
    const metrics = cartMetrics(response);
    const quantities = { ...metrics.variantQuantities };
    let cartData = metrics.cartData;
    Object.entries(qtySyncRef.current).forEach(([variantId, state]) => {
      if (!state?.running) return;
      if (state.target <= 0) delete quantities[variantId];
      else quantities[variantId] = state.target;
      cartData = patchCartLineQty(cartData, variantId, state.cartItemId, state.target);
    });
    quantitiesRef.current = quantities;
    cartDataRef.current = cartData;
    setVariantQuantities(quantities);
    setItemCount(countQuantities(quantities));
    setCartData(cartData);
    return { ...metrics, variantQuantities: quantities, itemCount: countQuantities(quantities), cartData };
  }, []);

  const writeLocalQty = useCallback((variantId, nextQty, cartItemId) => {
    const quantities = { ...quantitiesRef.current };
    if (nextQty <= 0) delete quantities[variantId];
    else quantities[variantId] = nextQty;
    quantitiesRef.current = quantities;
    const cartData = patchCartLineQty(cartDataRef.current, variantId, cartItemId, nextQty);
    cartDataRef.current = cartData;
    setVariantQuantities(quantities);
    setItemCount(countQuantities(quantities));
    setCartData(cartData);
  }, []);

  const fetchCart = useCallback(async () => {
    const requestId = ++cartRequestRef.current;
    if (!(await isAuthenticated())) {
      if (requestId !== cartRequestRef.current) return null;
      qtySyncRef.current = {};
      quantitiesRef.current = {};
      cartDataRef.current = null;
      setVariantQuantities({});
      setItemCount(0);
      setCartData(null);
      return null;
    }
    setLoading(true);
    try {
      const res = await getAllCart();
      if (requestId !== cartRequestRef.current) return null;
      if (res?.success === false) return null;
      return applyMetrics(res);
    } catch {
      return null;
    } finally {
      if (requestId === cartRequestRef.current) setLoading(false);
    }
  }, [applyMetrics]);

  useEffect(() => {
    fetchCart();
  }, [fetchCart]);

  // The provider lives for the whole app: reload the badge/cart when the account changes
  // (login, logout, patient switch) instead of showing the previous account's cart.
  useEffect(() => subscribeApiSession(() => fetchCart()), [fetchCart]);

  const syncCartQuantity = useCallback(
    async (item, newQty) => {
      if (!(await requireAuth('Please login to add items to cart'))) return false;
      const variantId = String(item?.variant_id || item?.id || '').trim();
      if (!variantId) return false;
      const previousQty = Number(quantitiesRef.current[variantId]) || 0;
      const nextQty = Math.max(0, Number(newQty) || 0);
      const isPrescribed = item?.source === 'prescribed';
      // My-cart updates go by variant_id alone (backend adds, updates, removes, or restores the
      // soft-deleted MyCartItem). Only prescribed cart lines need cart_item_id so the backend
      // updates that specific prescription line instead of my_cart.
      let cartItemId = '';
      if (isPrescribed) {
        const fromItem = String(item?.cart_item_id ?? '').trim();
        cartItemId =
          (fromItem && fromItem !== variantId ? fromItem : '') ||
          findCartItemIdByVariant(cartDataRef.current, variantId);
        if (!cartItemId) {
          const lineId = String(item?.id ?? '').trim();
          if (lineId && lineId !== variantId) cartItemId = lineId;
        }
      }
      const state = qtySyncRef.current[variantId] || {
        confirmed: previousQty,
        target: nextQty,
        running: false,
        cartItemId,
        prescribed: isPrescribed,
        item,
        promise: null,
      };
      state.target = nextQty;
      state.item = item;
      state.prescribed = isPrescribed;
      if (isPrescribed) {
        if (cartItemId) state.cartItemId = cartItemId;
      } else {
        state.cartItemId = '';
      }
      qtySyncRef.current[variantId] = state;
      writeLocalQty(variantId, nextQty, state.cartItemId);

      const flushVariant = () => {
        if (state.running) return state.promise;
        state.running = true;
        setAddingVariantId(variantId);
        state.promise = (async () => {
          let ok = true;
          try {
            while (state.target !== state.confirmed) {
              const sendQty = state.target;
              let lineId = '';
              if (state.prescribed) {
                lineId =
                  (state.confirmed > 0 || sendQty === 0 ? state.cartItemId : '') ||
                  findCartItemIdByVariant(cartDataRef.current, variantId);
                if (!lineId && state.confirmed > 0) {
                  const fresh = await apiFreshCart();
                  if (fresh?.success !== false) applyMetrics(fresh);
                  lineId = findCartItemIdByVariant(cartDataRef.current, variantId);
                }
                if (lineId) state.cartItemId = lineId;
              }
              const response = await addUpdateCart({
                variant_id: variantId,
                quantity: sendQty,
                ...(lineId ? { cart_item_id: lineId } : {}),
                ...(state.prescribed ? { source: 'prescribed' } : {}),
              });
              if (response?.success === false) {
                showSuccessToast(response?.message || 'Failed to update cart', 'error');
                ok = false;
                break;
              }
              const confirmedBefore = state.confirmed;
              state.confirmed = sendQty;
              if (sendQty === 0) state.cartItemId = '';
              if (sendQty > confirmedBefore) {
                const added = sendQty - confirmedBefore;
                const unit = Number(state.item?.selling_price ?? state.item?.price) || 0;
                trackMetaAddToCart({
                  contentIds: [variantId],
                  contentType: 'product',
                  contentName: state.item?.name || state.item?.title || undefined,
                  value: unit > 0 ? unit * added : undefined,
                  currency: 'INR',
                  numItems: added,
                });
              }
            }
            if (!ok) {
              state.target = state.confirmed;
              writeLocalQty(variantId, state.confirmed, state.cartItemId);
            }
            await fetchCart();
            return ok;
          } catch (error) {
            state.target = state.confirmed;
            writeLocalQty(variantId, state.confirmed, state.cartItemId);
            showSuccessToast(error?.message || 'Failed to update cart', 'error');
            try {
              await fetchCart();
            } catch {
              /* local quantity already restored */
            }
            return false;
          } finally {
            state.running = false;
            setAddingVariantId((current) => (current === variantId ? '' : current));
            if (state.target !== state.confirmed) {
              flushVariant();
            } else if (qtySyncRef.current[variantId] === state) {
              delete qtySyncRef.current[variantId];
            }
          }
        })();
        return state.promise;
      };

      return flushVariant();
    },
    [applyMetrics, fetchCart, writeLocalQty],
  );

  /**
   * After a confirmed order: remove the ordered lines from the server cart (if the backend has not
   * already), then reload. Uses the existing cart endpoint with quantity 0; other lines are kept.
   */
  const clearOrderedItems = useCallback(
    async (orderedItems) => {
      if (!(await isAuthenticated())) return null;
      invalidateApiCache(['cart/']);
      try {
        const fresh = await apiFreshCart();
        const leftovers = pickOrderedCartLines(fresh, orderedItems);
        for (const line of leftovers) {
          const variantId = String(line?.variant_id ?? line?.variant?.variant_id ?? line?.variant?.id ?? '').trim();
          if (!variantId) continue;
          try {
            await addUpdateCart({ variant_id: variantId, quantity: 0, cart_item_id: line?.id ?? line?.cart_item_id });
          } catch {
            /* keep going: the reload below shows whatever is really left */
          }
        }
      } catch {
        /* fall through to a plain reload */
      }
      invalidateApiCache(['cart/']);
      return fetchCart();
    },
    [fetchCart],
  );

  const value = useMemo(
    () => ({
      variantQuantities,
      itemCount,
      cartData,
      addingVariantId,
      loading,
      fetchCart,
      syncCartQuantity,
      clearOrderedItems,
    }),
    [variantQuantities, itemCount, cartData, addingVariantId, loading, fetchCart, syncCartQuantity, clearOrderedItems],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) {
    return {
      variantQuantities: {},
      itemCount: 0,
      cartData: null,
      addingVariantId: '',
      loading: false,
      fetchCart: async () => null,
      syncCartQuantity: async () => false,
      clearOrderedItems: async () => null,
    };
  }
  return ctx;
}
