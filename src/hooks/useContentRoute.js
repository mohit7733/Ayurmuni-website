import { createContext, useContext, useSyncExternalStore } from 'react';
import { useParams } from 'react-router-dom';
import { contentSlugsVersion, subscribeContentSlugs } from '../site/contentLinks';

export const ContentRouteContext = createContext(null);

/** Route params with readable slugs swapped back to record IDs. */
export default function useContentParams() {
  const params = useParams();
  const resolved = useContext(ContentRouteContext);
  return resolved ? { ...params, [resolved.param]: resolved.id } : params;
}

export const useContentEntry = () => useContext(ContentRouteContext)?.entry || null;

/** Re-render link owners once readable slugs are available. */
export const useContentSlugsReady = () => useSyncExternalStore(subscribeContentSlugs, contentSlugsVersion, () => 0);
