import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { pageDescription, setMetaDescription } from '../site/pageDescriptions';
import { pageTitle } from '../site/pageTitles';

/** Keep the browser title and meta description in sync on the main pages. */
export default function MetaDescription() {
  const { pathname } = useLocation();

  useEffect(() => {
    const title = pageTitle(pathname);
    if (title) document.title = title;
    const description = pageDescription(pathname);
    if (description) setMetaDescription(description);
  }, [pathname]);

  return null;
}
