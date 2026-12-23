import { Navigate, useLocation, useParams } from 'react-router-dom';

/** Keep query strings when sending short notification URLs to canonical website routes. */
export default function DeepLinkAlias({ buildTo }) {
  const params = useParams();
  const location = useLocation();
  const to = `${buildTo(params)}${location.search || ''}`;
  return <Navigate to={to} replace />;
}
