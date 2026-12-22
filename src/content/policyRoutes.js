/** Stable public URLs for legal policies. Identity lives in the path, not router state. */

export const POLICY_HUB_PATH = '/profile/legal-policies';

const POLICY_TYPE_SLUGS = {
  privacy_policy: 'privacy-policy',
  editorial_policy: 'editorial-policy',
  return: 'return-policy',
  refund: 'refund-policy',
  cancellation: 'cancellation-policy',
  shipping_delivery: 'shipping-policy',
  grievance_redressal: 'grievance-policy',
  medical_disclaimer_telemedicine: 'medical-disclaimer-policy',
  terms_and_conditions: 'terms-policy',
  account_data_deletion: 'account-deletion-policy',
};

const POLICY_TYPE_ALIASES = {
  terms_of_service: 'terms_and_conditions',
  terms: 'terms_and_conditions',
  privacy: 'privacy_policy',
  editorial: 'editorial_policy',
  return_policy: 'return',
  refund_policy: 'refund',
  cancellation_policy: 'cancellation',
  shipping: 'shipping_delivery',
  shipping_policy: 'shipping_delivery',
  grievance: 'grievance_redressal',
  grievance_policy: 'grievance_redressal',
  account_deletion: 'account_data_deletion',
  account_deletion_policy: 'account_data_deletion',
  medical_disclaimer: 'medical_disclaimer_telemedicine',
};

const POLICY_SLUG_ALIASES = {
  privacy: 'privacy-policy',
  editorial: 'editorial-policy',
  return: 'return-policy',
  refund: 'refund-policy',
  cancellation: 'cancellation-policy',
  shipping: 'shipping-policy',
  'shipping-delivery': 'shipping-policy',
  grievance: 'grievance-policy',
  'grievance-redressal': 'grievance-policy',
  terms: 'terms-policy',
  'terms-and-conditions': 'terms-policy',
  'terms-of-service': 'terms-policy',
  'account-deletion': 'account-deletion-policy',
  'medical-disclaimer': 'medical-disclaimer-policy',
  'medical-disclaimer-telemedicine': 'medical-disclaimer-policy',
};

const SLUG_TO_TYPE = Object.fromEntries(
  Object.entries(POLICY_TYPE_SLUGS).map(([type, slug]) => [slug, type]),
);

export function canonicalPolicyType(value) {
  const raw = String(value || '')
    .trim()
    .toLowerCase();
  if (!raw) return '';
  const underscored = raw.replace(/-/g, '_');
  return POLICY_TYPE_ALIASES[underscored] || POLICY_TYPE_ALIASES[raw] || underscored;
}

export function policySlugForType(type) {
  const canonical = canonicalPolicyType(type);
  if (!canonical) return '';
  if (POLICY_TYPE_SLUGS[canonical]) return POLICY_TYPE_SLUGS[canonical];
  const base = canonical.replace(/_/g, '-');
  return base.endsWith('-policy') ? base : `${base}-policy`;
}

export function policyPathForType(type) {
  const slug = policySlugForType(type);
  return slug ? `/policies/${slug}` : POLICY_HUB_PATH;
}

export function policyTypeForSlug(slug) {
  const raw = String(slug || '')
    .trim()
    .toLowerCase()
    .replace(/^\/+|\/+$/g, '');
  if (!raw) return '';
  const canonicalSlug = POLICY_SLUG_ALIASES[raw] || raw;
  if (SLUG_TO_TYPE[canonicalSlug]) return SLUG_TO_TYPE[canonicalSlug];
  const guessed = canonicalSlug.replace(/-policy$/, '').replace(/-/g, '_');
  return canonicalPolicyType(guessed);
}

export function canonicalPolicySlug(slug) {
  return policySlugForType(policyTypeForSlug(slug));
}

export function policyTypesMatch(left, right) {
  const a = canonicalPolicyType(left);
  const b = canonicalPolicyType(right);
  return Boolean(a && b && a === b);
}

export function findPolicyEntry(list, policyType) {
  if (!Array.isArray(list) || !policyType) return null;
  return (
    list.find((item) => {
      const doc = item?.policy ?? item;
      return policyTypesMatch(doc?.policy_type, policyType);
    }) || null
  );
}
