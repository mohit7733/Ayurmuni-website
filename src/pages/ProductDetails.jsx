import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Banknote,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleCheck,
  FileText,
  Flame,
  Leaf,
  Minus,
  Package,
  Plus,
  RotateCcw,
  Shield,
  ShoppingBag,
  ShoppingCart,
  Star,
  Truck,
  X,
  Zap,
} from 'lucide-react';
import AppShell from '../components/AppShell';
import { setBreadcrumbLabel } from '../site/breadcrumbLabel.js';
import { setMetaDescription } from '../site/pageDescriptions.js';
import ComingSoonLayer from '../components/ComingSoonSection';
import ImageMagnifier from '../components/ui/ImageMagnifier';
import AutoScrollRail from '../components/AutoScrollRail';
import ProductDiscoveryRails from '../components/ProductDiscoveryRails';
import ReviewSubmitModal from '../components/ReviewSubmitModal';
import ShareButton from '../components/ShareButton';
import { formatRupee, resolveImageUrl } from '../home/catalog';
import { useCart } from '../hooks/useCart';
import { isFeatureComingSoon } from '../launch/comingSoonMode';
import { trackMetaViewContent } from '../services/metaPixel';
import {
  getAddQtyBlockMessage,
  getProductStockDisplay,
  getProductStockQty,
  isPrescriptionRequired,
  isProductLowStock,
  isProductOutOfStock,
  LOW_STOCK_THRESHOLD,
} from '../product/stock';
import { extractAPlusBlocks, splitHighlightLines } from '../product/detailContent';
import { productDeliveryMessage } from '../product/deliveryExpectation';
import {
  getProductByVariant,
  getReviews,
} from '../services/productService';
import { isItemWishlisted, subscribeWishlist, toggleWishlistItem } from '../product/wishlistSync';
import { requireAuth } from '../services/guestAuth';
import { PENDING_ACTION } from '../services/pendingAction';
import useResumePendingCartAction from '../hooks/useResumePendingCartAction';
import useNotFoundMeta from '../hooks/useNotFoundMeta';
import { catalogPackSize, catalogPageTitle } from '../site/pageTitles';
import {
  catalogPathForProduct,
  prefetchCatalogSlugs,
  resolveCatalogVariantId,
} from '../site/catalogLinks';
import { findReviewableProductOrder } from '../services/reviewService';
import { showPrescriptionRequired } from '../services/prescriptionGate';
import { showSuccessToast } from '../config/key';
import {
  extractReviewsList,
  isReviewVideoUrl,
  normalizeReviewsForDisplay,
} from '../utils/reviewUtils';
import {
  Button,
  EmptyState,
  FavButton,
  Modal,
  ReviewCard,
  SectionHeader,
  SectionHold,
} from '../components/ui';
import { PRODUCT_DETAIL_COPY as T } from '../content/productDetail';
import '../design/pages/product-detail.css';
import '../design/brand.css';
import '../design/product-card-home.css';
import '../design/pages/product-detail-brand.css';

const galleryFromProduct = (product, variant) => {
  const urls = [];
  const push = (value) => {
    const uri = typeof value === 'string' ? value.trim() : value?.media_url || value?.url || '';
    if (uri && !/example\.com|placeholder/i.test(uri) && !urls.includes(uri)) urls.push(uri);
  };
  push(variant?.cover_image);
  push(variant?.image_url);
  (Array.isArray(variant?.media) ? variant.media : []).forEach(push);
  push(product?.cover_image);
  push(product?.image_url);
  (Array.isArray(product?.media) ? product.media : []).forEach(push);
  const fallback = resolveImageUrl(variant) || resolveImageUrl(product);
  if (fallback) push(fallback);
  return urls;
};

const ABOUT_PREVIEW_LINES = 4;

const formatReviewDate = (value) => {
  if (!value) return '';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

/** Use the calendar day from the API value so IST midnight does not shift back a day. */
const parseExpiryDate = (value) => {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) return null;
  const isoDay = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const date = isoDay
    ? new Date(Date.UTC(Number(isoDay[1]), Number(isoDay[2]) - 1, Number(isoDay[3])))
    : new Date(raw);
  return Number.isNaN(date.getTime()) ? null : { date, utc: Boolean(isoDay) };
};

const formatExpiryDate = (value, month = 'long') => {
  const parsed = parseExpiryDate(value);
  if (!parsed) return '';
  return parsed.date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month,
    year: 'numeric',
    ...(parsed.utc ? { timeZone: 'UTC' } : {}),
  });
};

export default function ProductDetails({ medicine = false } = {}) {
  const { variantId: routeKey } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [resolvedId, setResolvedId] = useState('');
  const [routeReady, setRouteReady] = useState(false);
  const basePath = medicine ? '/medicines' : '/products';
  const shellTab = medicine ? 'medicines' : 'products';
  const { variantQuantities, addingVariantId, syncCartQuantity, itemCount } = useCart();
  const [loading, setLoading] = useState(true);
  const [product, setProduct] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [selected, setSelected] = useState(null);
  const [qty, setQty] = useState(1);
  const [wish, setWish] = useState(false);
  const [imageIndex, setImageIndex] = useState(0);
  const [galleryHold, setGalleryHold] = useState(false);
  const [reviewTarget, setReviewTarget] = useState(null);
  const [reviewLookupBusy, setReviewLookupBusy] = useState(false);
  const [zoomOpen, setZoomOpen] = useState(false);
  const galleryMainRef = useRef(null);
  const productRef = useRef(null);
  productRef.current = product;
  const [descExpanded, setDescExpanded] = useState(false);
  const [aboutOverflows, setAboutOverflows] = useState(false);
  const [pairHeight, setPairHeight] = useState(0);
  const aboutRef = useRef(null);
  const pairRef = useRef(null);
  const [expandedDetail, setExpandedDetail] = useState('');
  const [wishBusy, setWishBusy] = useState(false);
  const [pendingCta, setPendingCta] = useState(null);

  useEffect(() => {
    let alive = true;
    setRouteReady(false);
    (async () => {
      if (!routeKey) {
        if (alive) setRouteReady(true);
        return;
      }
      const id = await resolveCatalogVariantId(routeKey, medicine ? '/medicines' : '/products');
      if (!alive) return;
      setResolvedId(id);
      setRouteReady(true);
    })();
    return () => {
      alive = false;
    };
  }, [routeKey, medicine]);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!routeKey) {
        setLoading(false);
        return;
      }
      if (!routeReady) {
        if (!productRef.current) setLoading(true);
        return;
      }
      if (!resolvedId) {
        setProduct(null);
        setLoading(false);
        return;
      }
      const loadedVariants = Array.isArray(productRef.current?.variants) ? productRef.current.variants : [];
      const sameProduct = loadedVariants.some(
        (variant) =>
          String(variant?.id ?? '') === String(resolvedId) ||
          String(variant?.variant_id ?? '') === String(resolvedId),
      );
      if (sameProduct) {
        setLoading(false);
        return;
      }
      // Opening another product (related / trending rails): clear the old one and reset the UI
      // so the skeleton shows instead of stale content (same as the app's useProductData).
      setProduct(null);
      setReviews([]);
      setSelected(null);
      setPendingCta(null);
      setDescExpanded(false);
      setExpandedDetail('');
      setWish(false);
      setWishBusy(false);
      setLoading(true);
      try {
        const [productRes, reviewRes] = await Promise.all([
          getProductByVariant(resolvedId),
          getReviews({ entity_type: 'product', variant_id: resolvedId }),
        ]);
        if (!alive) return;
        const raw = productRes?.data ?? productRes;
        const data = Array.isArray(raw)
          ? raw[0]
          : Array.isArray(raw?.results)
            ? raw.results[0]
            : raw;
        setProduct(data && data.success === false ? null : data);
        setReviews(normalizeReviewsForDisplay(extractReviewsList(reviewRes)));
      } catch {
        if (alive) setProduct(null);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [resolvedId, routeKey, routeReady]);

  const variants = useMemo(
    () => (Array.isArray(product?.variants) ? product.variants : []),
    [product],
  );
  const defaultVariant = variants.find((v) => v?.is_default) || variants[0] || product;

  useEffect(() => {
    if (!variants.length && !product) {
      setSelected(null);
      return;
    }
    if (!resolvedId) return;
    const match = variants.find(
      (v) => String(v?.id) === String(resolvedId) || String(v?.variant_id) === String(resolvedId),
    );
    setSelected(match || defaultVariant || product);
  }, [product, resolvedId, variants, defaultVariant]);

  const active = selected || defaultVariant || product;
  const deliveryMessage = useMemo(() => productDeliveryMessage(product, T), [product]);
  const cartVariantId = String(active?.id ?? active?.variant_id ?? resolvedId ?? '').trim();

  useEffect(() => {
    if (!routeReady || !product || !resolvedId || !cartVariantId) return;
    if (String(active?.id ?? active?.variant_id ?? '') !== String(resolvedId)) return;
    let alive = true;
    (async () => {
      await prefetchCatalogSlugs();
      if (!alive) return;
      const path = catalogPathForProduct(product, active, basePath);
      if (path && location.pathname !== path) {
        navigate(`${path}${location.search || ''}`, { replace: true });
      }
    })();
    return () => {
      alive = false;
    };
  }, [routeReady, resolvedId, product, active, cartVariantId, basePath, location.pathname, location.search, navigate]);
  useNotFoundMeta(!loading && !product && !active ? `${T.notFoundTitle} | Ayurmuni` : '');

  useEffect(() => {
    if (!product || !cartVariantId) return;
    const value = Number(active?.selling_price ?? active?.price ?? product?.selling_price) || undefined;
    trackMetaViewContent({
      contentIds: [cartVariantId],
      contentType: 'product',
      contentName: product?.name || active?.name,
      value,
      currency: 'INR',
    });
  }, [product, cartVariantId]); // eslint-disable-line react-hooks/exhaustive-deps -- fire once per loaded product/variant
  const cartQty = variantQuantities[cartVariantId] ?? 0;
  const adding = addingVariantId === cartVariantId;
  const images = galleryFromProduct(product, active);
  const galleryPaused = galleryHold || zoomOpen;

  useEffect(() => {
    if (images.length < 2 || galleryPaused) return undefined;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const timer = window.setTimeout(() => {
      setImageIndex((current) => (current + 1) % images.length);
    }, 4500);
    return () => window.clearTimeout(timer);
  }, [imageIndex, images.length, galleryPaused]);

  useEffect(() => {
    const thumb = galleryMainRef.current?.parentElement?.querySelector('.pd-thumb.is-on');
    const strip = thumb?.parentElement;
    if (!thumb || !strip) return;
    const left = thumb.offsetLeft - (strip.clientWidth - thumb.offsetWidth) / 2;
    strip.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
  }, [imageIndex]);

  const stepGallery = (direction) => {
    if (images.length < 2) return;
    setImageIndex((current) => (current + direction + images.length) % images.length);
  };
  const needsRx = isPrescriptionRequired(active) || isPrescriptionRequired(product);
  const out = isProductOutOfStock(active);
  const lowStock = isProductLowStock(active);
  const stockDisplay = getProductStockDisplay(active);
  const stockQty = getProductStockQty(active);
  const maxQty = stockQty == null || stockQty <= 0 ? null : stockQty;
  const displayName = product?.name || active?.name || 'Product';
  const titleBrand = typeof product?.brand_name === 'string' ? product.brand_name.trim() : '';
  const titlePack = catalogPackSize(active);
  useEffect(() => {
    if (!product?.name && !active?.name) return undefined;
    setBreadcrumbLabel(displayName);
    document.title = catalogPageTitle({
      name: displayName,
      pack: titlePack,
      brand: titleBrand,
    });
    return () => setBreadcrumbLabel('');
  }, [active?.name, displayName, product?.name, titleBrand, titlePack]);
  const packParts = [active?.title, active?.size].filter(Boolean);
  const weightLabel = [active?.weightage, active?.physical_state].filter(Boolean).join(' ');
  const sizeText = packParts.join(' · ');
  const packLabel =
    weightLabel && sizeText && !sizeText.toLowerCase().includes(String(active?.weightage).toLowerCase())
      ? `${sizeText} ${weightLabel}`
      : sizeText || weightLabel;
  const price = formatRupee(active?.selling_price ?? active?.price ?? product?.selling_price);
  const selling = Number(active?.selling_price ?? active?.price ?? product?.selling_price) || 0;
  const mrpNumber = Number(active?.mrp) || 0;
  const mrp = mrpNumber > selling ? formatRupee(active?.mrp) : '';
  const saveAmount = Math.max(0, mrpNumber - selling);
  const rawDiscount =
    mrpNumber > selling ? Math.round(((mrpNumber - selling) / mrpNumber) * 100) : 0;
  const discount = selling > 0 ? Math.min(99, rawDiscount) : rawDiscount;
  const totalPrice = selling * Math.max(1, Number(qty) || 1);
  const textOf = (value) => (typeof value === 'string' ? value.trim() : '');
  const shortDescription = textOf(product?.short_description);
  const fullDescription = textOf(product?.full_description || product?.description);
  useEffect(() => {
    if (shortDescription) setMetaDescription(shortDescription);
  }, [shortDescription]);
  const highlightLines = splitHighlightLines(
    product?.benifits || product?.benefits || product?.highlights,
  );
  useEffect(() => {
    setDescExpanded(false);
  }, [fullDescription]);
  useLayoutEffect(() => {
    if (loading || !fullDescription) return undefined;
    const node = aboutRef.current;
    if (!node) return undefined;

    const measure = () => {
      const el = aboutRef.current;
      if (!el) return;
      const clamped = el.classList.contains('is-clamped');
      if (clamped) el.classList.remove('is-clamped');
      const lineHeight = Number.parseFloat(getComputedStyle(el).lineHeight) || 0;
      const overflows = lineHeight > 0 && el.scrollHeight > lineHeight * ABOUT_PREVIEW_LINES + 1;
      if (clamped) el.classList.add('is-clamped');
      setAboutOverflows(overflows);
      if (!overflows) setDescExpanded(false);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [loading, fullDescription, descExpanded]);
  useLayoutEffect(() => {
    if (loading || descExpanded) return undefined;
    const root = pairRef.current;
    if (!root) return undefined;

    const measure = () => {
      const highlights = root.querySelector('.pd-highlights--grid');
      const about = root.querySelector('.pd-about-card');
      const next = Math.max(highlights?.offsetHeight || 0, about?.offsetHeight || 0);
      setPairHeight((current) => (current === next ? current : next));
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, [loading, descExpanded, fullDescription, aboutOverflows]);
  const aPlusBlocks = extractAPlusBlocks(product);
  const brandName = textOf(product?.brand_name);
  const ratingValue = Number(
    active?.avg_rating ?? active?.rating ?? product?.avg_rating ?? product?.rating ?? product?.average_rating,
  );
  const ratingCount = Number(product?.review_count ?? product?.reviews_count ?? reviews.length);
  const categoryLabel = textOf(product?.category_name || product?.category?.name);
  const bestDealVariantId = useMemo(() => {
    if (variants.length < 2) return null;
    let bestId = null;
    let bestDisc = 0;
    variants.forEach((item) => {
      const mrpValue = Number(item?.mrp) || 0;
      const sell = Number(item?.selling_price ?? item?.price) || 0;
      const disc =
        Number(item?.discount) ||
        (mrpValue > sell ? Math.round(((mrpValue - sell) / mrpValue) * 100) : 0);
      if (disc > bestDisc) {
        bestDisc = disc;
        bestId = String(item?.id ?? item?.variant_id);
      }
    });
    return bestDisc > 0 ? bestId : null;
  }, [variants]);
  const compositionText = textOf(product?.compositions);
  const compositionLabel = medicine ? T.ingredients : T.composition;
  const expiryRaw = typeof active?.expire_at === 'string' ? active.expire_at : '';
  const expiryLabel = formatExpiryDate(expiryRaw);
  const expiryCompact = formatExpiryDate(expiryRaw, 'short');
  const specItems = [
    { label: 'Brand', value: brandName },
    { label: 'Pack size', value: [active?.size || active?.title, active?.weightage].filter(Boolean).join(' ') },
    { label: 'Manufacturer', value: textOf(product?.manufacturer) },
    { label: T.expiryDate, value: expiryLabel },
    { label: 'Origin', value: textOf(product?.origin) },
    { label: 'Treatment', value: textOf(product?.treatment_type) },
    { label: 'Dosage', value: textOf(product?.dosages) },
  ].filter((item) => item.value);
  const detailLinks = [
    { key: 'description', label: T.productDescription, preview: fullDescription, text: fullDescription },
    {
      key: 'benefits',
      label: T.benefits,
      preview: textOf(product?.benifits || product?.benefits),
      text: textOf(product?.benifits || product?.benefits),
    },
    {
      key: 'howToUse',
      label: T.howToUse,
      preview: textOf(product?.how_to_use || product?.usage),
      text: textOf(product?.how_to_use || product?.usage),
    },
    {
      key: 'safety',
      label: T.safety,
      preview: textOf(product?.safety_information),
      text: textOf(product?.safety_information),
    },
  ].filter((item) => item.text);
  const returnDays = Number(active?.returnable_days) || 0;
  const isReturnable = Boolean(active?.is_returnable || returnDays > 0);
  const codAvailable = Boolean(active?.pay_on_delivery);
  const policyItems = [
    {
      key: 'cod',
      icon: Banknote,
      title: codAvailable ? T.policyCodTitle : T.policyOnlineTitle,
      text: codAvailable ? T.policyCodText : T.policyOnlineText,
    },
    {
      key: 'returns',
      icon: isReturnable ? RotateCcw : Shield,
      title: isReturnable
        ? T.policyReturnTitle(returnDays > 0 ? returnDays : 7)
        : T.policyNoReturnTitle,
      text: isReturnable ? T.policyReturnText : T.policyNoReturnText,
    },
    {
      key: 'expiry',
      icon: CalendarDays,
      title: T.policyExpiryTitle(expiryLabel),
      text: expiryLabel ? T.policyExpiryText : T.policyExpiryMissingText,
    },
    {
      key: 'price',
      icon: FileText,
      title: T.policyPriceTitle,
      text: T.policyPriceText,
    },
  ];
  const compactItems = [
    {
      key: 'delivery',
      icon: Truck,
      tone: 'sky',
      label: active?.is_free_shipping ? T.freeDelivery : T.fastDelivery,
    },
    {
      key: 'cod',
      icon: Banknote,
      tone: 'amber',
      label: codAvailable ? T.cod : T.onlinePay,
    },
    {
      key: 'returns',
      icon: isReturnable ? RotateCcw : X,
      tone: 'mint',
      label: isReturnable
        ? returnDays > 0
          ? T.compactReturnDays(returnDays)
          : T.easyReturns
        : T.nonReturnable,
    },
    {
      key: 'expiry',
      icon: CalendarDays,
      tone: 'rose',
      label: T.compactExpireAt(expiryCompact),
    },
  ];
  const goBack = () => {
    if (medicine) navigate('/medicines');
    else if (window.history.length > 1) navigate(-1);
    else navigate('/products');
  };
  const discoveryProductId = String(
    product?.product_id ?? product?.id ?? active?.product_id ?? '',
  ).trim();

  const openReviewModal = async () => {
    if (!(await requireAuth('Please login to write a review'))) return;
    setReviewLookupBusy(true);
    try {
      const match = await findReviewableProductOrder([cartVariantId, resolvedId]);
      if (!match) {
        showSuccessToast('You can review this product once your order for it is delivered', 'error');
        return;
      }
      if (match.alreadyReviewed) {
        showSuccessToast('You have already reviewed this product', 'error');
        return;
      }
      setReviewTarget(match);
    } catch {
      showSuccessToast('Could not check your orders. Please try again.', 'error');
    } finally {
      setReviewLookupBusy(false);
    }
  };

  useEffect(() => {
    // Shared heart cache: a toggle made on a card / list shows here too (same as the app).
    setWish(
      isItemWishlisted({
        variant_id: cartVariantId,
        is_wishlist_item: active?.is_wishlist_item ?? product?.is_wishlist_item,
      }),
    );
    setQty(cartQty > 0 ? cartQty : 1);
    setImageIndex(0);
  }, [cartVariantId, product, cartQty, active?.is_wishlist_item]);

  useEffect(() => {
    if (!cartVariantId) return undefined;
    return subscribeWishlist((payload) => {
      if (String(payload?.variantId) === cartVariantId) setWish(Boolean(payload.isWishlisted));
    });
  }, [cartVariantId]);

  const increaseQty = () => {
    setQty((current) => {
      const next = current + 1;
      const block = getAddQtyBlockMessage(active, next);
      if (block) {
        showSuccessToast(block, 'error');
        return current;
      }
      if (maxQty == null) return next;
      return Math.min(next, maxQty);
    });
  };

  /** When the variant is already in cart, +/- syncs immediately (same as medicine cards). */
  const changeCartQty = async (nextQty) => {
    if (!(await requireAuth('Please login to add items to cart'))) return;
    if (!cartVariantId) return;
    const next = Math.max(0, Number(nextQty) || 0);
    // Rx qty can only go down on the cart page — block decreases on detail.
    if (needsRx && next < cartQty) return;
    if (next > cartQty) {
      if (needsRx) {
        showPrescriptionRequired({
          variantId: cartVariantId,
          productName: product?.name || active?.name,
        });
        return;
      }
      const block = getAddQtyBlockMessage(active, next);
      if (block) {
        showSuccessToast(block, 'error');
        return;
      }
    }
    setPendingCta('add');
    const ok = await syncCartQuantity({ ...active, variant_id: cartVariantId }, next);
    setPendingCta(null);
    if (!ok) {
      showSuccessToast('Try again to add into cart', 'error');
      return;
    }
    setQty(next > 0 ? next : 1);
  };

  const addToCart = async (goToCart = false, quantityOverride) => {
    const addQty = Math.max(1, Number(quantityOverride ?? qty) || 1);
    if (
      !(await requireAuth('Please login to add items to cart', {
        pendingAction: {
          type: goToCart ? PENDING_ACTION.BUY_NOW : PENDING_ACTION.ADD_TO_CART,
          variantId: cartVariantId,
          quantity: addQty,
        },
      }))
    ) {
      return false;
    }
    if (!cartVariantId) return false;
    // Same order as View Cart: Rx gate before stock on add/increase.
    if (isPrescriptionRequired(active) || isPrescriptionRequired(product)) {
      showPrescriptionRequired({
        variantId: cartVariantId,
        productName: product?.name || active?.name,
      });
      return false;
    }
    const block = getAddQtyBlockMessage(active, addQty);
    if (block) {
      showSuccessToast(block, 'error');
      return false;
    }
    setPendingCta(goToCart ? 'buy' : 'add');
    const ok = await syncCartQuantity({ ...active, variant_id: cartVariantId }, addQty);
    setPendingCta(null);
    if (!ok) {
      showSuccessToast('Try again to add into cart', 'error');
      return false;
    }
    if (goToCart) navigate('/cart');
    return true;
  };

  // Back from login after Add to cart / Buy now on this product: finish that action once.
  useResumePendingCartAction({
    variantId: cartVariantId,
    ready: Boolean(product) && !loading,
    resume: async (pending) => {
      const quantity = Math.max(1, Number(pending.quantity) || 1);
      setQty(quantity);
      return addToCart(false, quantity);
    },
  });

  const toggleWish = async () => {
    if (wishBusy) return;
    if (!(await requireAuth('Please login to save wishlist items'))) return;
    if (!cartVariantId) {
      showSuccessToast('Product variant unavailable', 'error');
      return;
    }
    const previous = wish;
    setWishBusy(true);
    try {
      const result = await toggleWishlistItem({ variant_id: cartVariantId, is_wishlist_item: previous });
      const next = isItemWishlisted({ variant_id: cartVariantId });
      setWish(next);
      setSelected((prev) => (prev ? { ...prev, is_wishlist_item: next } : prev));
      if (result === 'ok') {
        showSuccessToast(next ? 'Added to wishlist' : 'Removed from wishlist', 'success');
      } else {
        showSuccessToast('Unable to update wishlist', 'error');
      }
    } finally {
      setWishBusy(false);
    }
  };

  const ctaBusy = adding || pendingCta != null;
  const addBusy = pendingCta === 'add' || (adding && pendingCta !== 'buy');
  const buyBusy = pendingCta === 'buy';
  const atMax = maxQty != null && qty >= maxQty;

  const cartAction = (
    <Button
      variant="soft"
      size="sm"
      onClick={() => navigate('/cart')}
      leadingIcon={<ShoppingBag size={18} aria-hidden />}
    >
      {T.cart}
      {itemCount ? ` (${itemCount})` : ''}
    </Button>
  );

  const renderBuyActions = () => {
    if (needsRx) {
      return (
        <div className="pd-buy">
          <Button
            variant="primary"
            disabled={out || ctaBusy}
            loading={addBusy}
            onClick={() => addToCart(false)}
            leadingIcon={<FileText size={16} aria-hidden />}
          >
            {T.uploadRx}
          </Button>
        </div>
      );
    }
    return (
      <div className="pd-buy">
        <Button
          variant="secondary"
          disabled={out || ctaBusy}
          loading={addBusy}
          onClick={() => addToCart(false)}
          leadingIcon={<ShoppingCart size={16} aria-hidden />}
        >
          {out ? T.soldOut : T.addToCart}
        </Button>
        <Button
          variant="primary"
          disabled={(out && cartQty <= 0) || ctaBusy}
          loading={buyBusy}
          onClick={() => addToCart(true)}
        >
          {out && cartQty <= 0
            ? T.soldOut
            : cartQty > 0
              ? T.goToCart
              : T.buyNow}
        </Button>
      </div>
    );
  };

  if (loading) {
    return (
      <AppShell tab={shellTab}>
        <section className="pd-page pd-page--brand" aria-busy="true" aria-label={T.loading}>
          <div className="pd-topbar">
            <span />
            {cartAction}
          </div>
          <SectionHold label={T.loading} minHeight={420} />
        </section>
      </AppShell>
    );
  }

  if (!product && !active) {
    return (
      <AppShell tab={shellTab}>
        <section className="pd-page pd-page--brand">
          <div className="pd-topbar">
            <button type="button" className="am-back" onClick={() => navigate(basePath)}>
              <ArrowLeft size={16} aria-hidden />
              {medicine ? 'Back to medicines' : T.backToStore}
            </button>
            {cartAction}
          </div>
          <EmptyState
            title={T.notFoundTitle}
            description={T.notFoundText}
            action={
              <Button variant="primary" to={basePath}>
                {medicine ? 'Back to medicines' : T.backToStore}
              </Button>
            }
          />
        </section>
      </AppShell>
    );
  }

  const shopSoon = medicine
    ? isFeatureComingSoon('medicines')
    : isFeatureComingSoon('products');

  return (
    <AppShell tab={shellTab}>
      <ComingSoonLayer active={shopSoon} className="hm-soon-layer--page">
      <section className="pd-page pd-page--brand">
        <div className="pd-topbar">
          <button type="button" className="am-back" onClick={goBack}>
            <ArrowLeft size={16} aria-hidden />
            {medicine ? 'Medicines' : 'Back'}
          </button>
          <div className="pd-topbar__actions">
            <ShareButton
              title={`${displayName} - Ayurmuni`}
              text={`${displayName}${packLabel ? ` (${packLabel})` : ''} — ${price} on Ayurmuni`}
              url={window.location.href}
              variant="soft"
              showModal={true}
            />
            {cartAction}
          </div>
        </div>

        <div className="pd-layout">
          <div className="pd-gallery">
            <div
              className={`pd-gallery__main${images.length > 1 ? ' is-carousel' : ''}${galleryPaused ? ' is-paused' : ''}`}
              ref={galleryMainRef}
              onMouseEnter={() => setGalleryHold(true)}
              onMouseLeave={() => setGalleryHold(false)}
              onFocus={() => setGalleryHold(true)}
              onBlur={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget)) setGalleryHold(false);
              }}
            >
              {images[imageIndex] ? (
                <button
                  type="button"
                  key={images[imageIndex]}
                  className="pd-gallery__zoom"
                  onClick={() => setZoomOpen(true)}
                  aria-label="Zoom product image"
                >
                  <ImageMagnifier src={images[imageIndex]} anchorRef={galleryMainRef}>
                    <img src={images[imageIndex]} alt={displayName} decoding="async" />
                  </ImageMagnifier>
                </button>
              ) : (
                <span className="pd-gallery__placeholder" aria-hidden>
                  <Leaf size={48} />
                </span>
              )}
              {images.length > 1 ? (
                <>
                  <button
                    type="button"
                    className="pd-gallery__nav pd-gallery__nav--prev"
                    aria-label="Previous image"
                    onClick={() => stepGallery(-1)}
                  >
                    <ChevronLeft size={18} aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="pd-gallery__nav pd-gallery__nav--next"
                    aria-label="Next image"
                    onClick={() => stepGallery(1)}
                  >
                    <ChevronRight size={18} aria-hidden />
                  </button>
                  <span className={`pd-gallery__progress${galleryPaused ? ' is-paused' : ''}`} key={imageIndex} />
                </>
              ) : null}
              <div className="pd-gallery__badges">
                {discount > 0 ? <span className="pd-badge">{discount}% off</span> : null}
                {needsRx ? (
                  <span className="pd-badge pd-badge--rx">
                    <FileText size={12} aria-hidden /> Rx
                  </span>
                ) : null}
              </div>
              <FavButton
                corner
                on={wish}
                label={wish ? T.savedWishlist : T.saveWishlist}
                disabled={wishBusy}
                onClick={toggleWish}
              />
            </div>
            {images.length > 1 ? (
              <div className="pd-thumbs" role="tablist" aria-label="Product images">
                {images.map((src, index) => (
                  <button
                    key={src}
                    type="button"
                    role="tab"
                    aria-selected={index === imageIndex}
                    aria-label={`${T.showImage} ${index + 1}`}
                    className={`pd-thumb${index === imageIndex ? ' is-on' : ''}`}
                    onClick={() => setImageIndex(index)}
                  >
                    <img src={src} alt="" loading="lazy" decoding="async" />
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="pd-aside pd-info">
            <div className="pd-info__top">
              <p className="pd-info__eyebrow">{brandName || categoryLabel || 'Ayurmuni'}</p>
            </div>

            <h1 className="pd-title">{displayName}</h1>
            {ratingValue > 0 || packLabel || (brandName && categoryLabel) ? (
              <p className="pd-meta">
                {ratingValue > 0 ? (
                  <span className="pd-meta__rating">
                    <Star size={14} aria-hidden fill="currentColor" />
                    {ratingValue.toFixed(1)}
                    {ratingCount > 0 ? (
                      <span className="pd-meta__count">
                        ({ratingCount} {ratingCount === 1 ? 'rating' : 'ratings'})
                      </span>
                    ) : null}
                  </span>
                ) : null}
                {packLabel ? <span className="pd-meta__pack">{packLabel}</span> : null}
                {brandName && categoryLabel ? <span className="pd-meta__pack">{categoryLabel}</span> : null}
              </p>
            ) : null}
            {shortDescription ? <p className="pd-short">{shortDescription}</p> : null}

            <div>
              <p className="pd-price">
                <strong>{price}</strong>
                {mrp ? (
                  <s>
                    <span>MRP </span>
                    {mrp}
                  </s>
                ) : null}
                {discount > 0 ? <em>{discount}% off</em> : null}
              </p>
              <p className="pd-price__note">{T.perUnit}</p>
              {lowStock && stockDisplay.qty ? (
                <p className="pd-hurry">
                  <Flame size={14} aria-hidden />
                  Hurry! Only {stockDisplay.qty} left at this price
                </p>
              ) : (
                <p className={`pd-stock pd-stock--${stockDisplay.tone}`}>
                  <span className="pd-stock__dot" aria-hidden />
                  {stockDisplay.label}
                </p>
              )}
            </div>

            {saveAmount > 0 ? (
              <p className="pd-save">
                <span className="pd-save__icon">
                  <Zap size={13} aria-hidden />
                </span>
                {T.youSave} {formatRupee(saveAmount)} {T.onThisPack}
              </p>
            ) : null}

            {deliveryMessage.lead ? (
              <p className="pd-delivery">
                <span className="pd-delivery__icon">
                  <Truck size={14} aria-hidden />
                </span>
                <span>
                  {deliveryMessage.lead}
                  {deliveryMessage.strong ? (
                    <>
                      {' '}
                      <strong>{deliveryMessage.strong}</strong>
                    </>
                  ) : null}
                </span>
              </p>
            ) : null}

            <div className="pd-pack-buy">
            {variants.length > 0 ? (
              <div className="pd-field">
                <div className="pd-field__row">
                  <span className="pd-field__label">{variants.length > 1 ? T.selectPack : T.pack}</span>
                  {cartQty > 0 ? (
                    <span className="pd-incart">
                      {cartQty} {T.inCart}
                    </span>
                  ) : null}
                </div>
                <div className="pd-packs" role="listbox" aria-label={T.selectPack}>
                  {variants.map((item) => {
                    const id = String(item.id ?? item.variant_id);
                    const on = id === cartVariantId;
                    const isBest = bestDealVariantId === id;
                    const image = resolveImageUrl(item) || images[0];
                    const itemWeight = [item?.weightage, item?.physical_state].filter(Boolean).join(' ');
                    const itemSize = String(item?.size || item?.title || T.pack).trim();
                    const showWeight =
                      itemWeight && !itemSize.toLowerCase().includes(String(item?.weightage || '').toLowerCase());
                    return (
                      <button
                        key={id}
                        type="button"
                        role="option"
                        aria-selected={on}
                        className={`pd-pack${on ? ' is-on' : ''}`}
                        onClick={() => {
                          setSelected(item);
                          const path = catalogPathForProduct(product, item, basePath);
                          if (path) navigate(path, { replace: true });
                        }}
                      >
                        {isBest ? <span className="pd-pack__best">{T.bestDeal}</span> : null}
                        {on ? (
                          <span className="pd-pack__check" aria-hidden>
                            <Check size={12} />
                          </span>
                        ) : null}
                        <span className="pd-pack__img">
                          {image ? <img src={image} alt="" /> : <Package size={22} aria-hidden />}
                        </span>
                        <span className="pd-pack__size">
                          {itemSize}
                          {showWeight ? ` ${itemWeight}` : ''}
                        </span>
                        <span className="pd-pack__price">
                          {formatRupee(item?.selling_price ?? item?.price)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div className="pd-purchase">
              <div className={`am-stepper${out ? ' is-off' : ''}`} role="group" aria-label={T.quantity}>
                <button
                  type="button"
                  aria-label={T.decreaseQty}
                  disabled={out || needsRx || (cartQty === 0 && (ctaBusy || qty <= 1))}
                  onClick={() => {
                    if (needsRx) return;
                    if (cartQty > 0) {
                      changeCartQty(Math.max(0, cartQty - 1));
                      return;
                    }
                    setQty((current) => (current > 1 ? current - 1 : 1));
                  }}
                >
                  <Minus size={14} aria-hidden />
                </button>
                <span aria-live="polite">{cartQty > 0 ? cartQty : qty}</span>
                <button
                  type="button"
                  aria-label={T.increaseQty}
                  disabled={out || atMax || (cartQty === 0 && ctaBusy)}
                  onClick={() => {
                    if (cartQty > 0) {
                      changeCartQty(cartQty + 1);
                      return;
                    }
                    increaseQty();
                  }}
                >
                  <Plus size={14} aria-hidden />
                </button>
              </div>
              {renderBuyActions()}
            </div>
            </div>
            {maxQty != null && maxQty > 0 && maxQty <= LOW_STOCK_THRESHOLD && qty >= maxQty ? (
              <p className="pd-qty-note">
                {maxQty === 1 ? T.onlyOne : `Only ${maxQty} items available.`}
              </p>
            ) : null}
          </div>
        </div>

        <ul className="pd-compact" aria-label={T.trustLabel}>
          {compactItems.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.key} className={`pd-compact__item pd-compact__item--${item.tone}`}>
                <span className="pd-compact__icon" aria-hidden>
                  <Icon size={22} strokeWidth={1.75} />
                </span>
                <span className="pd-compact__label">{item.label}</span>
              </li>
            );
          })}
        </ul>

        <section className="pd-policy" aria-labelledby="pd-policy-title">
          <h2 id="pd-policy-title" className="pd-policy__title">
            {T.policyTitle}
          </h2>
          <ul className="pd-policy__grid">
            {policyItems.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.key} className="pd-policy__item">
                  <span className="pd-policy__icon" aria-hidden>
                    <Icon size={22} strokeWidth={1.75} />
                  </span>
                  <strong>{item.title}</strong>
                  <p>{item.text}</p>
                </li>
              );
            })}
          </ul>
        </section>

        {highlightLines.length || fullDescription ? (
          <section
            ref={pairRef}
            className={`pd-details${descExpanded ? ' is-about-expanded' : ''}`}
            aria-label={T.about}
          >
            {highlightLines.length ? (
              <div>
                <h2 className="pd-details__title">{T.highlights}</h2>
                <ul
                  className="pd-highlights pd-highlights--grid"
                  style={descExpanded && pairHeight ? { minHeight: pairHeight } : undefined}
                >
                  {highlightLines.map((line) => (
                    <li key={line}>
                      <CircleCheck size={16} aria-hidden />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            {fullDescription ? (
              <div>
                <h2 className="pd-details__title">{T.about}</h2>
                <div className="pd-about-card">
                  <p
                    ref={aboutRef}
                    className={`pd-about${aboutOverflows && !descExpanded ? ' is-clamped' : ''}`}
                  >
                    {fullDescription}
                  </p>
                  {aboutOverflows ? (
                    <button type="button" className="pd-more" onClick={() => setDescExpanded((open) => !open)}>
                      {descExpanded ? T.showLess : T.readMore}
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}
          </section>
        ) : null}

        {aPlusBlocks.length ? (
          <section className="pd-details" aria-label={T.fromBrand}>
            <h2 className="pd-details__title">{T.fromBrand}</h2>
            <div className="pd-aplus">
              {aPlusBlocks.map((block) => (
                <article key={block.id} className="pd-aplus__block">
                  {block.imageUri ? <img src={block.imageUri} alt={block.title || ''} /> : null}
                  {block.title ? <h3>{block.title}</h3> : null}
                  {block.body ? <p>{block.body}</p> : null}
                </article>
              ))}
            </div>
          </section>
        ) : null}

        {specItems.length || detailLinks.length || compositionText ? (
          <section className="pd-details" aria-label={T.details}>
            <h2 className="pd-details__title">{T.details}</h2>
            <p className="pd-details__sub">
              {specItems.length
                ? `${specItems.length} ${T.specifications}`
                : T.detailsFallback}
            </p>
            {specItems.length || compositionText ? (
              <dl className="pd-specs">
                {specItems.map((item) => (
                  <div key={item.label}>
                    <dt>{item.label}</dt>
                    <dd>{item.value}</dd>
                  </div>
                ))}
                {compositionText ? (
                  <div className="pd-specs__composition">
                    <dt>{compositionLabel}</dt>
                    <dd>{compositionText}</dd>
                  </div>
                ) : null}
              </dl>
            ) : null}
            {detailLinks.length ? (
              <div className="pd-accordion">
                {[0, 1].map((column) => (
                  <div key={column} className="pd-accordion__col">
                    {detailLinks.map((link, index) => {
                      if (index % 2 !== column) return null;
                      const open = expandedDetail === link.key;
                      return (
                        <div
                          key={link.key}
                          className={`pd-accordion__item${open ? ' is-open' : ''}`}
                          style={{ '--pd-acc-order': index }}
                        >
                          <button
                            type="button"
                            className="pd-accordion__btn"
                            aria-expanded={open}
                            onClick={() => setExpandedDetail(open ? '' : link.key)}
                          >
                            <span>
                              <strong>{link.label}</strong>
                            </span>
                            <ChevronDown size={16} aria-hidden />
                          </button>
                          {open ? <p>{link.text}</p> : null}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            ) : null}
          </section>
        ) : null}

        <section className="pd-reviews" aria-labelledby="pd-reviews-title">
          <SectionHeader
            id="pd-reviews-title"
            title={T.reviews}
            action={
              <div className="pd-review-actions">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={openReviewModal}
                  loading={reviewLookupBusy}
                  leadingIcon={<Star size={16} />}
                >
                  Write Review
                </Button>
              </div>
            }
          />
          {reviews.length > 0 ? (
            <AutoScrollRail
              label="Product reviews"
              className="pd-auto-rail"
              trackClassName={reviews.length <= 3 ? 'pd-review-list pd-review-list--few' : 'pd-review-list'}
              itemClassName="pd-review-item"
            >
              {reviews.slice(0, 5).map((item, index) => {
                const media = (item.image_urls || []).map((url) => ({
                  url,
                  type: isReviewVideoUrl(url) ? 'video' : 'image',
                }));
                return (
                  <ReviewCard
                    key={item.id || index}
                    name={item.patient_name || 'Patient'}
                    rating={item.rating}
                    date={formatReviewDate(item.created_at || item.updated_at || item.date)}
                    text={item.comment || item.review || item.message || ''}
                    media={media}
                    maxMedia={4}
                    onMediaClick={(mediaIndex) =>
                      navigate('/reviews/gallery', {
                        state: { images: item.image_urls, selectedIndex: mediaIndex },
                      })
                    }
                  />
                );
              })}
            </AutoScrollRail>
          ) : (
            <EmptyState compact title={T.noReviews} description={T.noReviewsText} />
          )}
          {reviews.length > 0 ? (
            <div className="am-view-all-row">
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  navigate('/reviews', {
                    state: {
                      entityType: 'product',
                      cartVariantId,
                      reviews,
                    },
                  })
                }
              >
                {T.viewAllReviews}
              </Button>
            </div>
          ) : null}
        </section>

        <ProductDiscoveryRails productId={discoveryProductId} excludeVariantId={cartVariantId} detailBase={basePath} />

        <div className="pd-sticky">
          <div className="pd-sticky__price">
            <strong>{formatRupee(totalPrice)}</strong>
            <span>
              {cartQty > 0
                ? `${cartQty} ${T.inCart}`
                : saveAmount > 0
                  ? `Save ${formatRupee(saveAmount * Math.max(1, qty))}`
                  : T.total}
            </span>
          </div>
          {renderBuyActions()}
        </div>
      </section>
      </ComingSoonLayer>

      <Modal
        open={zoomOpen}
        onClose={() => setZoomOpen(false)}
        title={displayName}
        size="lg"
        className="pd-zoom-modal"
      >
        {images[imageIndex] ? (
          <div
            className={`pd-zoom${images.length > 1 ? ' pd-zoom--multi' : ''}`}
            onKeyDown={(event) => {
              if (images.length < 2) return;
              if (event.key === 'ArrowLeft') setImageIndex((i) => (i - 1 + images.length) % images.length);
              if (event.key === 'ArrowRight') setImageIndex((i) => (i + 1) % images.length);
            }}
          >
            <div className="pd-zoom__stage">
              <img className="pd-zoom-img" src={images[imageIndex]} alt={displayName} />
              {images.length > 1 ? (
                <>
                  <button
                    type="button"
                    className="pd-zoom__nav pd-zoom__nav--prev"
                    aria-label="Previous image"
                    onClick={() => setImageIndex((i) => (i - 1 + images.length) % images.length)}
                  >
                    <ChevronLeft size={20} aria-hidden />
                  </button>
                  <button
                    type="button"
                    className="pd-zoom__nav pd-zoom__nav--next"
                    aria-label="Next image"
                    onClick={() => setImageIndex((i) => (i + 1) % images.length)}
                  >
                    <ChevronRight size={20} aria-hidden />
                  </button>
                </>
              ) : null}
            </div>
            {images.length > 1 ? (
              <div className="pd-zoom__thumbs" role="tablist" aria-label="Product images">
                {images.map((src, index) => (
                  <button
                    key={`${src}-${index}`}
                    type="button"
                    role="tab"
                    aria-selected={index === imageIndex}
                    aria-label={`Image ${index + 1} of ${images.length}`}
                    className={`pd-zoom__thumb${index === imageIndex ? ' is-on' : ''}`}
                    onClick={() => setImageIndex(index)}
                  >
                    <img src={src} alt="" loading="lazy" />
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>

      {/* Review Submit Modal */}
      <ReviewSubmitModal
        open={Boolean(reviewTarget)}
        onClose={() => setReviewTarget(null)}
        product={{
          variant_id: reviewTarget?.variantId,
          order_id: reviewTarget?.orderId,
          name: product?.name,
          image: selected?.cover_image || selected?.image_url || product?.cover_image,
          size: selected?.size,
        }}
        onSuccess={async () => {
          // Refresh reviews after successful submission
          try {
            const reviewRes = await getReviews({ entity_type: 'product', variant_id: resolvedId });
            setReviews(normalizeReviewsForDisplay(extractReviewsList(reviewRes)));
          } catch {
            /* keep the existing list */
          }
        }}
      />
    </AppShell>
  );
}
