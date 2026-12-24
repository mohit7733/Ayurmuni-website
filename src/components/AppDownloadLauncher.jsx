import { useEffect, useRef, useState } from 'react';
import { Smartphone, Sparkles, X } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import useSiteFooterInView from '../hooks/useSiteFooterInView';
import {
  APP_STORE_BADGE,
  APP_STORE_URL,
  PLAY_STORE_BADGE,
  PLAY_STORE_URL,
} from '../site/support';
import '../design/components/app-download-launcher.css';

const HIDDEN_EXACT = ['/welcome', '/login', '/otp', '/access-mode', '/onboarding', '/network-error'];
const HIDDEN_PREFIXES = [
  '/profile/chat/',
  '/checkout',
  '/medicines/checkout',
  '/consult/booking-confirm',
  '/consult/add-calendar',
];

const STORES = [
  {
    id: 'play',
    href: PLAY_STORE_URL,
    badge: PLAY_STORE_BADGE,
    label: 'Get it on Google Play',
  },
  {
    id: 'appstore',
    href: APP_STORE_URL,
    badge: APP_STORE_BADGE,
    label: 'Get it on the App Store',
  },
];

const matchesPrefix = (pathname, prefixes) => prefixes.some((p) => pathname.startsWith(p));

export default function AppDownloadLauncher() {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const panelRef = useRef(null);
  const hideTimerRef = useRef(null);
  const footerInView = useSiteFooterInView();

  const prefersHoverOpen = () =>
    typeof window !== 'undefined' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  const hidden =
    HIDDEN_EXACT.includes(pathname) ||
    matchesPrefix(pathname, HIDDEN_PREFIXES) ||
    footerInView;

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (footerInView) setOpen(false);
  }, [footerInView]);

  useEffect(
    () => () => {
      if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    },
    [],
  );

  const showPanel = () => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
    setOpen(true);
  };

  const scheduleHidePanel = () => {
    if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
    hideTimerRef.current = setTimeout(() => setOpen(false), 260);
  };

  const onLauncherEnter = () => {
    if (prefersHoverOpen()) showPanel();
  };

  const onLauncherLeave = () => {
    if (prefersHoverOpen()) scheduleHidePanel();
  };

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    panelRef.current?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  if (hidden) return null;

  return (
    <div
      className={`ad-launch${open ? ' is-open' : ''}`}
      onMouseEnter={onLauncherEnter}
      onMouseLeave={onLauncherLeave}
    >
      {open ? (
        <section
          ref={panelRef}
          className="ad-pop"
          role="dialog"
          aria-label="Download Ayurmuni app"
          tabIndex={-1}
          onMouseEnter={onLauncherEnter}
        >
          <header className="ad-pop__head">
            <div className="ad-pop__head-copy">
              <span className="ad-pop__eyebrow">
                <Sparkles size={13} aria-hidden />
                Ayurmuni app
              </span>
              <p className="ad-pop__title">Care in your pocket</p>
              <p className="ad-pop__subtitle">Consult, shop, and track orders in one place.</p>
            </div>
            <button
              type="button"
              className="ad-pop__close"
              aria-label="Close download options"
              onClick={() => setOpen(false)}
            >
              <X size={18} aria-hidden />
            </button>
          </header>
          <div className="ad-pop__body">
            <p className="ad-pop__stores-label">Choose your store</p>
            <div className="ad-pop__badges" role="group" aria-label="Choose app store">
              {STORES.map((store, index) => (
                <a
                  key={store.id}
                  className="ad-pop__badge"
                  href={store.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ '--ad-badge-i': index }}
                >
                  <img src={store.badge} alt={store.label} width={148} height={44} loading="lazy" />
                </a>
              ))}
            </div>
          </div>
        </section>
      ) : null}

      <button
        type="button"
        className={`ad-launch__btn${open ? ' is-open' : ''}`}
        aria-expanded={open}
        aria-label={open ? 'Close app download' : 'Download Ayurmuni app'}
        onClick={() => {
          if (hideTimerRef.current) clearTimeout(hideTimerRef.current);
          setOpen((value) => !value);
        }}
        onFocus={showPanel}
      >
        {open ? <X size={22} aria-hidden /> : <Smartphone size={22} aria-hidden />}
        <span className="ad-launch__label" aria-hidden>
          {open ? 'Close' : 'Get app'}
        </span>
      </button>
    </div>
  );
}