import { Navigate, useLocation } from 'react-router-dom';
import { policyPathForType } from '../content/policyRoutes';

export default function TermsCondition() {
  const location = useLocation();
  const params = location.state || {};
  const agreed = params.agreed;
  const requireAccept = agreed === false;
  const policyType = params.policyType || 'terms_and_conditions';

  return (
    <Navigate
      to={policyPathForType(policyType)}
      replace
      state={{
        ...params,
        policyType,
        requireAccept,
        agreed,
        title:
          policyType === 'terms_of_service' || policyType === 'terms_and_conditions'
            ? 'Terms & Conditions'
            : policyType === 'privacy_policy'
              ? 'Privacy Policy'
              : params.title,
      }}
    />
  );
}
