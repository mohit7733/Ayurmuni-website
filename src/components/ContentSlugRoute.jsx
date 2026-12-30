import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ContentRouteContext, useContentSlugsReady } from '../hooks/useContentRoute';
import { contentEntry, ensureContentEntry, peekContentId, prefetchContentSlugs } from '../site/contentLinks';
import { CONTENT_ROUTES, contentPath, contentRequestParts, isContentId } from '../site/contentSlug';

/** Accepts a readable slug or an old ID and keeps the URL on the slug. */
export default function ContentSlugRoute({ kind, fallback = null, children }) {
  const { param } = CONTENT_ROUTES[kind];
  const params = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  useContentSlugsReady();
  const [searched, setSearched] = useState('');
  const key = params[param] || '';
  const peeked = peekContentId(kind, key);
  const entry = peeked ? contentEntry(kind, peeked) : null;
  const lookup = `${kind}:${key}`;
  const unknownSlug = peeked !== null && !entry && key && !isContentId(key) && searched !== lookup;
  const id = unknownSlug ? null : peeked;

  useEffect(() => {
    prefetchContentSlugs();
  }, []);

  useEffect(() => {
    if (!key || entry) return undefined;
    let alive = true;
    ensureContentEntry(kind, key)
      .catch(() => null)
      .finally(() => {
        if (alive) setSearched(lookup);
      });
    return () => {
      alive = false;
    };
  }, [kind, key, entry, lookup]);

  useEffect(() => {
    if (!entry) return;
    const parts = contentRequestParts(location.pathname);
    if (!parts || parts.kind !== kind) return;
    const pathname = contentPath(kind, entry.slug, parts.rest);
    let search = location.search || '';
    if (kind === 'concern' && search) {
      const query = new URLSearchParams(search);
      query.delete('name');
      query.delete('desc');
      const next = query.toString();
      search = next ? `?${next}` : '';
    }
    if (pathname === location.pathname && search === (location.search || '')) return;
    navigate({ pathname, search, hash: location.hash }, { replace: true, state: location.state });
  }, [entry, kind, location.pathname, location.search, location.hash, location.state, navigate]);

  const value = useMemo(() => ({ param, id, entry }), [param, id, entry]);

  if (id === null) return fallback;
  return <ContentRouteContext.Provider value={value}>{children}</ContentRouteContext.Provider>;
}
