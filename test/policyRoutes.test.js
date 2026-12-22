import { describe, expect, it } from 'vitest';
import {
  canonicalPolicySlug,
  findPolicyEntry,
  policyPathForType,
  policySlugForType,
  policyTypeForSlug,
  policyTypesMatch,
} from '../src/content/policyRoutes';

describe('policy public URLs', () => {
  it('maps each published policy to its own shareable path', () => {
    expect(policyPathForType('return')).toBe('/policies/return-policy');
    expect(policyPathForType('shipping_delivery')).toBe('/policies/shipping-policy');
    expect(policyPathForType('privacy_policy')).toBe('/policies/privacy-policy');
    expect(policyPathForType('editorial_policy')).toBe('/policies/editorial-policy');
    expect(policyPathForType('terms_of_service')).toBe('/policies/terms-policy');
    expect(policyPathForType('account_data_deletion')).toBe('/policies/account-deletion-policy');
  });

  it('reads the policy type back from the path slug', () => {
    expect(policyTypeForSlug('return-policy')).toBe('return');
    expect(policyTypeForSlug('shipping-policy')).toBe('shipping_delivery');
    expect(policyTypeForSlug('privacy-policy')).toBe('privacy_policy');
    expect(policyTypeForSlug('editorial-policy')).toBe('editorial_policy');
    expect(canonicalPolicySlug('shipping')).toBe('shipping-policy');
    expect(policySlugForType('refund')).toBe('refund-policy');
  });

  it('matches a requested policy and never treats the first list item as a fallback', () => {
    const list = [
      { policy_type: 'account_data_deletion', title: 'Account Deletion' },
      { policy: { policy_type: 'return', title: 'Return Policy' } },
    ];
    expect(findPolicyEntry(list, 'return')?.policy?.title).toBe('Return Policy');
    expect(findPolicyEntry(list, 'shipping_delivery')).toBeNull();
    expect(policyTypesMatch('terms_of_service', 'terms_and_conditions')).toBe(true);
  });
});
