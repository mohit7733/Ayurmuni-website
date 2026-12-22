import { Navigate, useLocation } from 'react-router-dom';
import {
  POLICY_HUB_PATH,
  policyPathForType,
} from '../content/policyRoutes';

/** Old shared URL. A known type moves to that policy; a bare visit opens the hub. */
export default function PolicyRedirect() {
  const location = useLocation();
  const params = location.state || {};
  const path = params.policyType ? policyPathForType(params.policyType) : POLICY_HUB_PATH;
  return <Navigate to={path} replace state={params.policyType ? params : undefined} />;
}
