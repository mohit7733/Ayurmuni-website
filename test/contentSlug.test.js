import { describe, expect, it } from 'vitest';
import { buildContentSection, contentRequestParts, findMealBySlug, mealSlug } from '../src/site/contentSlug.js';
import { buildContentIndex, contentIdForKey, contentRedirect } from '../src/site/contentIndex.js';

const A = 'cd723778-e1ed-4a10-9101-f4cdfcf48348';
const B = '1a11f8ce-8167-4695-a2a6-a75d63b41963';

const bodies = {
  'customers/doctors/': { data: { next: null, results: [{ id: A, full_name: 'Dr. CKk Khanna', approval_status: 'approved' }] } },
  'customers/dashboard/categories/': { data: [] },
  'customers/health-categories/': { data: [{ id: B, name: "Kid's Health", description: 'Kids' }] },
  'yoga/sessions/': { next: null, data: [{ id: A, title: 'Morning Flow' }] },
  'packages/plans/': { data: { next: null, results: [{ id: B, name: 'Care Plan' }] } },
  'patients/diet-plans/': { data: [{ id: A, name: 'Detox' }, { id: B, name: 'Detox' }] },
};
const get = async (endpoint) => bodies[endpoint.split('?')[0]] || null;
const fetchImpl = async (url) => {
  const body = await get(new URL(url).pathname.slice(1));
  return { ok: Boolean(body), json: async () => body };
};

describe('readable content links', () => {
  it('builds slugs for every public detail page', async () => {
    const index = await buildContentIndex(get);
    expect(index.doctor.byId[A].slug).toBe('dr-ckk-khanna');
    expect(index.concern.byId[B]).toMatchObject({ slug: 'kids-health', description: 'Kids' });
    expect(index.yoga.byId[A].slug).toBe('morning-flow');
    expect(index.package.byId[B].slug).toBe('care-plan');
    expect(index.diet.byId[A].slug).toBe('detox');
    expect(index.diet.byId[B].slug).toBe('detox-1a11f8ce');
  });

  it('redirects old IDs and resolves slugs', async () => {
    await expect(contentRedirect(`/consult/doctors/${A}/slots`, { fetchImpl })).resolves.toBe(
      '/consult/doctors/dr-ckk-khanna/slots',
    );
    await expect(contentRedirect('/yoga/morning-flow', { fetchImpl })).resolves.toBe('');
    await expect(contentIdForKey('doctor', 'dr-ckk-khanna', { fetchImpl })).resolves.toBe(A);
  });

  it('leaves static pages alone', () => {
    expect(contentRequestParts('/diet/weekly')).toBeNull();
    expect(buildContentSection('diet', [{ id: A, name: 'Weekly' }]).byId[A].slug).toBe('weekly-cd723778');
  });

  it('round-trips meal slugs', () => {
    const meals = [
      { id: 'day_1-breakfast', dayKey: 'day_1', mealKey: 'breakfast', title: 'Oats Porridge' },
      { id: 'day_1-lunch', dayKey: 'day_1', mealKey: 'lunch', title: 'Rice' },
    ];
    expect(mealSlug(meals[0])).toBe('day-1-breakfast-oats-porridge');
    expect(findMealBySlug(meals, 'day-1-lunch-rice').id).toBe('day_1-lunch');
    expect(findMealBySlug(meals, 'day-1-breakfast-other').id).toBe('day_1-breakfast');
  });
});
