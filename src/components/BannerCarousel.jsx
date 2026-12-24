import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { cx } from './ui/cx';

const DEFAULT_COPY = {
  label: 'Offers',
  open: 'Offer',
  of: 'of',
  show: 'Show offer',
  pause: 'Pause offers',
  play: 'Play offers',
  prev: 'Previous offer',
  next: 'Next offer',
};

const SWIPE_MIN = 40;
const HOVER_INTENT_MS = 180;
const TRANSITION_MS = 600;

const frameSources = (items) =>
  (items || []).map((item) => item?.image).filter(Boolean);

/** True when a banner image is already decoded, so the coverflow never flashes empty cards. */
const framesCached = (items) => {
  if (typeof window === 'undefined') return false;
  const urls = frameSources(items);
  if (!urls.length) return (items || []).some((item) => typeof item?.render === 'function');
  const src = urls[0];
  const img = new Image();
  img.src = src;
  return img.complete && img.naturalWidth > 0;
};

const canHoverPointer = () =>
  typeof window !== 'undefined' && Boolean(window.matchMedia?.('(hover: hover) and (pointer: fine)').matches);

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

/** Desktop-only hover pause. Tablet widths skip it — Chrome device mode still reports hover:hover. */
const canHoverPause = () =>
  typeof window !== 'undefined' &&
  canHoverPointer() &&
  Boolean(window.matchMedia?.('(min-width: 1024px)').matches);

/**
 * Items: image banners `{ id, image, title }` or coded slides
 * `{ id, title, render: ({ active }) => node }`. Coded slides ignore onSelect.
 */
export default function BannerCarousel({
  items,
  onSelect,
  loading = false,
  interval = 6000,
  initialIndex = 0,
  copy,
  className,
}) {
  const isInnerBanner = typeof className === 'string' && className.includes('am-banner--inner');
  const T = { ...DEFAULT_COPY, ...copy };
  const [index, setIndex] = useState(initialIndex);
  const [sidesReady, setSidesReady] = useState(false);
  const [hoverPaused, setHoverPaused] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [ratio, setRatio] = useState(null);
  const [reduced] = useState(prefersReducedMotion);
  const [hoverPointer, setHoverPointer] = useState(canHoverPointer);
  const [hoverPauseOk, setHoverPauseOk] = useState(canHoverPause);
  const touchX = useRef(null);
  const ratios = useRef({});
  const hoverTimer = useRef(null);
  const movingUntil = useRef(0);
  const pointerX = useRef(0);
  const hoverAnchorX = useRef(null);
  const remaining = useRef(interval);
  const startedAt = useRef(0);
  const shownIndex = useRef(index);
  const count = items?.length || 0;
  const frameKey = frameSources(items).join('|');
  const [frameReady, setFrameReady] = useState(() => framesCached(items));
  const active = count ? Math.min(index, count - 1) : 0;
  const paused = hoverPaused || userPaused;
  const auto = count > 1 && !reduced;

  useEffect(() => {
    if (count && index >= count) setIndex(0);
  }, [count, index]);

  // Mark a slide change as in progress so hover-intent can't fire mid-transition.
  useEffect(() => {
    movingUntil.current = Date.now() + (reduced ? 0 : TRANSITION_MS);
  }, [active, reduced]);

  useEffect(() => () => clearTimeout(hoverTimer.current), []);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const hoverMq = window.matchMedia('(hover: hover) and (pointer: fine)');
    const widthMq = window.matchMedia('(min-width: 1024px)');
    const sync = () => {
      setHoverPointer(hoverMq.matches);
      setHoverPauseOk(hoverMq.matches && widthMq.matches);
      if (!(hoverMq.matches && widthMq.matches)) setHoverPaused(false);
    };
    sync();
    hoverMq.addEventListener('change', sync);
    widthMq.addEventListener('change', sync);
    return () => {
      hoverMq.removeEventListener('change', sync);
      widthMq.removeEventListener('change', sync);
    };
  }, []);

  // Autoplay: one timeout per slide; pausing banks the elapsed time and
  // resuming waits only for the remainder, matching the CSS progress bar.
  useEffect(() => {
    if (shownIndex.current !== active) {
      shownIndex.current = active;
      remaining.current = interval;
    }
    if (!auto || paused) return undefined;
    startedAt.current = Date.now();
    const timer = setTimeout(() => {
      remaining.current = interval;
      setIndex((prev) => (prev + 1) % count);
    }, remaining.current);
    return () => {
      clearTimeout(timer);
      remaining.current = Math.max(0, remaining.current - (Date.now() - startedAt.current));
    };
  }, [active, auto, paused, count, interval]);

  useEffect(() => {
    if (!count) {
      setFrameReady(false);
      return undefined;
    }
    if (framesCached(items)) {
      setFrameReady(true);
      return undefined;
    }
    const urls = frameSources(items);
    if (!urls.length) {
      setFrameReady(items.some((item) => typeof item.render === 'function'));
      return undefined;
    }
    let alive = true;
    setFrameReady(false);
    const mark = () => {
      if (alive) setFrameReady(true);
    };
    // Only the centre slide starts now. The peek and the later slides wait until it has
    // loaded, so they do not share bandwidth with the Largest Contentful Paint image.
    const eager = urls.slice(0, 1);
    const preloaders = eager.map((src, index) => {
      const img = new Image();
      if (index === 0) img.fetchPriority = 'high';
      img.onload = mark;
      img.onerror = mark;
      img.src = src;
      if (img.complete) mark();
      return img;
    });
    let idleId = 0;
    let timerId = 0;
    const loadRest = () => {
      urls.slice(eager.length).forEach((src) => {
        const img = new Image();
        img.decoding = 'async';
        img.src = src;
      });
    };
    if (urls.length > eager.length) {
      if (typeof window.requestIdleCallback === 'function') {
        idleId = window.requestIdleCallback(loadRest, { timeout: 1500 });
      } else {
        timerId = window.setTimeout(loadRest, 400);
      }
    }
    return () => {
      alive = false;
      preloaders.forEach((img) => {
        img.onload = null;
        img.onerror = null;
      });
      if (idleId && typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idleId);
      if (timerId) window.clearTimeout(timerId);
    };
  }, [count, frameKey, items]);

  useEffect(() => {
    if (!isInnerBanner || !items?.length) return;
    const slide = items[Math.min(active, items.length - 1)];
    const w = Number(slide?.imageWidth);
    const h = Number(slide?.imageHeight);
    if (w > 0 && h > 0) {
      const next = Math.round((w / h) * 100) / 100;
      setRatio((prev) => (prev === next ? prev : next));
      return;
    }
    const fromMeta = items
      .map((item) => {
        const iw = Number(item?.imageWidth);
        const ih = Number(item?.imageHeight);
        return iw > 0 && ih > 0 ? iw / ih : null;
      })
      .filter((value) => value != null);
    if (!fromMeta.length) return;
    const sorted = [...fromMeta].sort((a, b) => a - b);
    const mid = sorted.length >> 1;
    const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    const next = Math.round(median * 100) / 100;
    setRatio((prev) => (prev === next ? prev : next));
  }, [isInnerBanner, items, active]);

  const waiting = loading || (count > 0 && !frameReady);
  if (!count && !waiting) return null;
  if (waiting) {
    return (
      <section
        className={cx('am-banner', 'am-banner--multi', 'am-banner--skel', className)}
        aria-busy="true"
        aria-label={`Loading ${T.label}`}
      >
        <span className="am-sr-only">{`Loading ${T.label}`}</span>
        <div className="am-banner__stage" aria-hidden>
          <div className="am-banner__slide is-prev am-banner__skeleton" style={{ '--am-banner-offset': -1 }} />
          <div className="am-banner__slide is-on am-banner__skeleton" />
          <div className="am-banner__slide is-next am-banner__skeleton" style={{ '--am-banner-offset': 1 }} />
        </div>
        <div className="am-banner__controls" aria-hidden>
          <span className="am-banner__dot is-on"><span /></span>
          <span className="am-banner__dot"><span /></span>
          <span className="am-banner__dot"><span /></span>
        </div>
      </section>
    );
  }

  const go = (step) => setIndex((prev) => (Math.min(prev, count - 1) + step + count) % count);

  const offsetOf = (i) => {
    if (count === 2) {
      if (i === active) return 0;
      const prevIndex = (active - 1 + count) % count;
      return i === prevIndex ? -1 : 1;
    }
    let d = (i - active + count) % count;
    if (d > count / 2) d -= count;
    return d;
  };

  /** Two banners: mirror the inactive slide on both sides so the ring never looks empty. */
  const slideDeck =
    count === 2
      ? [
          {
            item: items[(active + 1) % 2],
            i: (active + 1) % 2,
            d: -1,
            key: `peek-l-${active}`,
          },
          { item: items[active], i: active, d: 0, key: `on-${active}` },
          {
            item: items[(active + 1) % 2],
            i: (active + 1) % 2,
            d: 1,
            key: `peek-r-${active}`,
          },
        ]
      : items.map((item, i) => ({ item, i, d: offsetOf(i), key: item.id || item.image || i }));

  // One card ratio for every slide: the median of all loaded banner ratios (images then cover it),
  // so mixed-ratio banners never letterbox and the carousel height never jumps between slides.
  // Clamp so ultra-wide assets don't flatten the stage into a thin strip.
  const onImageLoad = (event) => {
    const img = event.currentTarget;
    const { naturalWidth: w, naturalHeight: h } = img;
    if (!w || !h) return;
    ratios.current[img.currentSrc || img.src] = w / h;
    const list = Object.values(ratios.current).sort((a, b) => a - b);
    const mid = list.length >> 1;
    const median = list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
    const next = Math.round(
      (isInnerBanner ? median : Math.min(2.35, Math.max(1.9, median))) * 100,
    ) / 100;
    if (next !== ratio) setRatio(next);
  };

  const cancelHoverIntent = () => {
    clearTimeout(hoverTimer.current);
    hoverTimer.current = null;
  };
  const startHoverIntent = (i) => {
    if (!hoverPointer || hoverAnchorX.current != null) return;
    cancelHoverIntent();
    const wait = Math.max(HOVER_INTENT_MS, movingUntil.current - Date.now());
    hoverTimer.current = setTimeout(() => {
      hoverTimer.current = null;
      // Require real pointer travel before another hover can activate, so the
      // peek that slides under a resting cursor doesn't chain-advance.
      hoverAnchorX.current = pointerX.current;
      setIndex(i);
    }, wait);
  };

  const onKeyDown = (event) => {
    if (count < 2) return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      go(-1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      go(1);
    }
  };

  const onTouchStart = (event) => {
    touchX.current = event.touches[0]?.clientX ?? null;
  };
  const onTouchEnd = (event) => {
    if (touchX.current == null || count < 2) return;
    const dx = (event.changedTouches[0]?.clientX ?? touchX.current) - touchX.current;
    touchX.current = null;
    if (Math.abs(dx) >= SWIPE_MIN) go(dx < 0 ? 1 : -1);
  };

  return (
    <section
      className={cx('am-banner', count > 1 && 'am-banner--multi', paused && 'is-paused', !auto && 'is-static', className)}
      style={{
        '--am-banner-interval': `${interval}ms`,
        ...(isInnerBanner
          ? { '--am-banner-ratio': ratio || 2.5 }
          : ratio
            ? { '--am-banner-ratio': ratio }
            : null),
      }}
      aria-roledescription="carousel"
      aria-label={T.label}
      onMouseEnter={() => {
        if (hoverPauseOk) setHoverPaused(true);
      }}
      onMouseLeave={() => {
        if (hoverPauseOk) setHoverPaused(false);
        cancelHoverIntent();
        hoverAnchorX.current = null;
      }}
      onMouseMove={(event) => {
        pointerX.current = event.clientX;
        if (hoverAnchorX.current != null && Math.abs(event.clientX - hoverAnchorX.current) > 80) {
          hoverAnchorX.current = null;
        }
      }}
      onFocus={(event) => {
        // Pause only for keyboard focus; a tap must not freeze the carousel on iPad/tablet.
        if (hoverPauseOk && event.target?.matches?.(':focus-visible')) setHoverPaused(true);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setHoverPaused(false);
      }}
      onKeyDown={onKeyDown}
      onPointerDown={(event) => {
        if (event.pointerType === 'touch' || event.pointerType === 'pen') setHoverPaused(false);
      }}
      onTouchStart={(event) => {
        setHoverPaused(false);
        onTouchStart(event);
      }}
      onTouchEnd={onTouchEnd}
    >
      <div className="am-banner__stage" aria-live={auto && !paused ? 'off' : 'polite'}>
        {slideDeck.map(({ item, i, d, key }) => {
          const on = d === 0;
          const pos = on ? 'is-on' : d === -1 ? 'is-prev' : d === 1 ? 'is-next' : 'is-off';
          const label = `${T.open} ${i + 1} ${T.of} ${count}${item.title ? `: ${item.title}` : ''}`;
          const coded = typeof item.render === 'function';
          return (
            <div
              key={key}
              className={cx('am-banner__slide', coded && 'am-banner__slide--coded', pos)}
              style={{ '--am-banner-offset': Math.max(-2, Math.min(2, d)) }}
              role="group"
              aria-roledescription="slide"
              aria-label={label}
              aria-hidden={on ? undefined : true}
              onClick={on ? undefined : () => {
                cancelHoverIntent();
                setIndex(i);
              }}
              onMouseEnter={on ? undefined : () => startHoverIntent(i)}
              onMouseLeave={on ? undefined : cancelHoverIntent}
            >
              {coded ? (
                item.render({ active: on })
              ) : (
                <button
                  type="button"
                  className="am-banner__hit"
                  onClick={on ? () => onSelect?.(item) : undefined}
                  aria-label={label}
                  tabIndex={on ? 0 : -1}
                >
                  {on || sidesReady ? (
                    <>
                      {isInnerBanner ? (
                        <img
                          className="am-banner__blur-fill"
                          src={item.image}
                          alt=""
                          aria-hidden
                          width={item.imageWidth || 1000}
                          height={item.imageHeight || 400}
                          decoding="async"
                          loading={on ? 'eager' : 'lazy'}
                        />
                      ) : null}
                      <img
                      src={item.image}
                      alt=""
                      width={item.imageWidth || 1000}
                      height={item.imageHeight || 400}
                      decoding={on ? 'auto' : 'async'}
                      loading={on ? 'eager' : 'lazy'}
                      fetchPriority={on ? 'high' : 'low'}
                      ref={on ? (node) => {
                        if (node?.complete && node.naturalWidth > 0) setSidesReady(true);
                      } : undefined}
                      onLoad={(event) => {
                        onImageLoad(event);
                        if (on) setSidesReady(true);
                      }}
                      onError={(event) => {
                        const img = event.currentTarget;
                        if (item.fallback && img.getAttribute('src') !== item.fallback) {
                          img.src = item.fallback;
                          return;
                        }
                        if (on) setSidesReady(true);
                      }}
                    />
                    </>
                  ) : null}
                </button>
              )}
            </div>
          );
        })}
      </div>
      {count > 1 ? (
        <>
          <button
            type="button"
            className="am-banner__nav am-banner__nav--prev"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              setHoverPaused(false);
              go(-1);
            }}
            aria-label={T.prev}
          >
            <ChevronLeft size={20} aria-hidden />
          </button>
          <button
            type="button"
            className="am-banner__nav am-banner__nav--next"
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              setHoverPaused(false);
              go(1);
            }}
            aria-label={T.next}
          >
            <ChevronRight size={20} aria-hidden />
          </button>
          <div className="am-banner__controls">
            {auto ? (
              <button
                type="button"
                className="am-banner__pause"
                onClick={() => setUserPaused((prev) => !prev)}
                aria-label={userPaused ? T.play : T.pause}
              >
                {userPaused ? <Play size={12} aria-hidden /> : <Pause size={12} aria-hidden />}
              </button>
            ) : null}
            {items.map((item, i) => (
              <button
                key={item.id || item.image || i}
                type="button"
                className={cx('am-banner__dot', i === active && 'is-on')}
                onClick={() => {
                  setHoverPaused(false);
                  setIndex(i);
                }}
                aria-label={`${T.show} ${i + 1}`}
                aria-current={i === active ? 'true' : undefined}
              >
                <span key={i === active ? `on-${active}` : 'off'} />
              </button>
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}
