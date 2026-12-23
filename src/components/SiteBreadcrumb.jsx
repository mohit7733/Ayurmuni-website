import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { breadcrumbTrail, showsBreadcrumb } from '../site/structuredData.js';
import { getBreadcrumbLabel, subscribeBreadcrumbLabel } from '../site/breadcrumbLabel.js';
import '../design/site-breadcrumb.css';

export default function SiteBreadcrumb() {
  const { pathname } = useLocation();
  const [label, setLabel] = useState(getBreadcrumbLabel);

  useEffect(() => subscribeBreadcrumbLabel(setLabel), []);
  useEffect(() => {
    setLabel(getBreadcrumbLabel());
  }, [pathname]);

  if (!showsBreadcrumb(pathname)) {
    return null;
  }

  const crumbs = breadcrumbTrail(pathname, label);
  if (crumbs.length < 2) return null;

  return (
    <nav className="site-breadcrumb" aria-label="Breadcrumb">
      <ol>
        {crumbs.map((crumb, index) => {
          const last = index === crumbs.length - 1;
          return (
            <li key={`${crumb.path}-${crumb.name}`}>
              {last ? <span aria-current="page">{crumb.name}</span> : <Link to={crumb.path}>{crumb.name}</Link>}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
