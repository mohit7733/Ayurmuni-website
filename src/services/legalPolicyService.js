import { apiClient } from './apiClient';
import {
  getPoliciesList,
  getPolicyDocument,
  normalizePolicyContent,
} from './policyService';

/**
 * Public Play Store legal policy document.
 * Uses project BaseUrl via apiClient (VITE_API_BASE).
 * GET policies/legal/?policy_type=privacy_policy|terms_of_service
 */
export const getLegalPolicy = async (policyType) => {
  const endpoint = policyType
    ? `policies/legal/required/?policy_type=${encodeURIComponent(policyType)}`
    : 'policies/legal/';
  return apiClient(endpoint, { method: 'GET' }, false);
};

/** Normalize API payload into a single policy document. */
export const pickLegalPolicy = (response, policyType) => {
  const list = getPoliciesList(response);
  if (!list.length) return null;

  if (policyType) {
    const matched = list.find((item) => {
      const doc = getPolicyDocument(item);
      return doc?.policy_type === policyType;
    });
    if (matched) return getPolicyDocument(matched);
  }

  return getPolicyDocument(list[0]);
};

export const getLegalPolicyContent = (policy) =>
  normalizePolicyContent(policy?.content);
