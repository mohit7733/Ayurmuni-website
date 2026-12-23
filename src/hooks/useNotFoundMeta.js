import { useEffect } from 'react';

/** Keep missing pages out of search results after client-side navigation. */
export default function useNotFoundMeta(title) {
  useEffect(() => {
    if (!title) return undefined;
    const previousTitle = document.title;
    document.title = title;

    let robots = document.querySelector('meta[name="robots"]');
    const created = !robots;
    const previousRobots = robots?.getAttribute('content') ?? null;
    if (!robots) {
      robots = document.createElement('meta');
      robots.setAttribute('name', 'robots');
      document.head.appendChild(robots);
    }
    robots.setAttribute('content', 'noindex');

    return () => {
      document.title = previousTitle;
      if (created) robots.remove();
      else if (previousRobots == null) robots.removeAttribute('content');
      else robots.setAttribute('content', previousRobots);
    };
  }, [title]);
}
