import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * True when the footer app-download block (or fallback footer) is on screen.
 */
export default function useSiteFooterInView(
  selector = '.site-footer-app-store, .site-footer',
) {
  const { pathname } = useLocation();
  const [inView, setInView] = useState(false);

  useEffect(() => {
    setInView(false);
    const pickTarget = () => {
      const appRow = document.querySelector('.site-footer-app-store');
      if (appRow) return appRow;
      return document.querySelector('.site-footer');
    };
    const node = pickTarget();
    if (!node || typeof IntersectionObserver === 'undefined') {
      return undefined;
    }
    const io = new IntersectionObserver(
      ([entry]) => setInView(Boolean(entry?.isIntersecting)),
      { threshold: 0.12, rootMargin: '0px 0px -48px 0px' },
    );
    io.observe(node);
    return () => io.disconnect();
  }, [pathname]);

  return inView;
}