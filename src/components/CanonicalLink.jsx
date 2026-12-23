import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { buildCanonicalUrl } from '../site/canonical';

/** Keep a single self-referencing canonical tag in sync with the current route. */
export default function CanonicalLink() {
  const { pathname, search } = useLocation();

  useEffect(() => {
    const href = buildCanonicalUrl({
      origin: window.location.origin,
      pathname,
    });
    const existing = [...document.querySelectorAll('link[rel="canonical"]')];
    let link = existing[0];
    existing.slice(1).forEach((node) => node.remove());
    if (!link) {
      link = document.createElement('link');
      link.setAttribute('rel', 'canonical');
      document.head.appendChild(link);
    }
    link.setAttribute('href', href);
  }, [pathname, search]);

  return null;
}
