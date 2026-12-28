import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  launchHomeRequests,
  loadCatalogFallback,
  loadDietPlansForHome,
  loadHomeDoctors,
  loadSuggestedCatalogWhenReady,
  resetHomeRequestMemo,
} from '../src/home/homeLoaders.js';

const doctor = (id, name) => ({ id, full_name: name });
const product = (id, name) => ({ id, name, variant_id: `v-${id}`, quantity: 5, out_of_stock: false });

afterEach(() => {
  resetHomeRequestMemo();
  vi.useRealTimers();
});

describe('suggested doctors', () => {
  it('keeps the suggested list and does not call browse', async () => {
    const api = {
      getSuggestedDoctor: vi.fn(async () => ({ data: [doctor('1', 'Asha')] })),
      getDoctorsBrowse: vi.fn(),
    };
    const list = await loadHomeDoctors('d1', api);
    expect(list.map((item) => item.full_name)).toEqual(['Asha']);
    expect(api.getDoctorsBrowse).not.toHaveBeenCalled();
  });

  it('browses only after suggested comes back empty', async () => {
    const order = [];
    const api = {
      getSuggestedDoctor: vi.fn(async () => {
        order.push('suggested');
        return { data: [] };
      }),
      getDoctorsBrowse: vi.fn(async () => {
        order.push('browse');
        return { data: [doctor('2', 'Dev')] };
      }),
    };
    const list = await loadHomeDoctors('d1', api);
    expect(order).toEqual(['suggested', 'browse']);
    expect(list[0].id).toBe('2');
  });

  it('browses when the suggested call fails', async () => {
    const api = {
      getSuggestedDoctor: vi.fn(async () => {
        throw new Error('down');
      }),
      getDoctorsBrowse: vi.fn(async () => ({ data: [doctor('3', 'Kai')] })),
    };
    const list = await loadHomeDoctors('d1', api);
    expect(list).toHaveLength(1);
    expect(api.getDoctorsBrowse).toHaveBeenCalledOnce();
  });
});

describe('suggested diet plans', () => {
  const plan = (id, name) => ({ id, name });

  it('keeps the suggested list and does not call browse', async () => {
    const api = {
      getSuggestedDietPlans: vi.fn(async () => ({ data: [plan('1', 'Kapha Reset')] })),
      getDietPlansBrowse: vi.fn(),
    };
    const list = await loadDietPlansForHome('d1', api);
    expect(list.map((item) => item.name)).toEqual(['Kapha Reset']);
    expect(api.getDietPlansBrowse).not.toHaveBeenCalled();
  });

  it('browses after suggested comes back empty', async () => {
    const order = [];
    const api = {
      getSuggestedDietPlans: vi.fn(async () => {
        order.push('suggested');
        return { data: [] };
      }),
      getDietPlansBrowse: vi.fn(async (params) => {
        order.push(params?.health_disease_id || 'all');
        return { data: [plan('2', 'Pitta Calm')] };
      }),
    };
    const list = await loadDietPlansForHome('d1', api);
    expect(order).toEqual(['suggested', 'd1']);
    expect(list[0].id).toBe('2');
  });

  it('browses when suggested fails or auth is missing', async () => {
    const api = {
      getSuggestedDietPlans: vi.fn(async () => {
        throw new Error('401');
      }),
      getDietPlansBrowse: vi.fn(async () => ({ data: [plan('3', 'Vata Balance')] })),
    };
    const list = await loadDietPlansForHome('d1', api);
    expect(list.map((item) => item.name)).toEqual(['Vata Balance']);
    expect(api.getDietPlansBrowse).toHaveBeenCalled();
  });

  it('loads the public browse list when there is no disease id', async () => {
    const api = {
      getSuggestedDietPlans: vi.fn(),
      getDietPlansBrowse: vi.fn(async () => ({ data: [plan('4', 'Seasonal')] })),
    };
    const list = await loadDietPlansForHome(null, api);
    expect(api.getSuggestedDietPlans).not.toHaveBeenCalled();
    expect(list[0].id).toBe('4');
  });
});

describe('product catalog', () => {
  it('returns suggested products without waiting for categories', async () => {
    const categoriesPromise = new Promise(() => {});
    const api = {
      getSuggestedProducts: vi.fn(async () => ({ data: [product('p1', 'Ashwagandha')] })),
      getHomeProducts: vi.fn(),
      getServiceCategoryId: vi.fn(),
    };
    const list = await loadSuggestedCatalogWhenReady('products', ['d1'], categoriesPromise, api);
    expect(list.map((item) => item.name)).toEqual(['Ashwagandha']);
    expect(api.getHomeProducts).not.toHaveBeenCalled();
    expect(api.getServiceCategoryId).not.toHaveBeenCalled();
  });

  it('uses the disease browse and stops when that list has items', async () => {
    const calls = [];
    const api = {
      getSuggestedProducts: vi.fn(async () => ({ data: [] })),
      getHomeProducts: vi.fn(async (params) => {
        calls.push(params.health_disease_id || 'none');
        return { data: [product('p2', 'Tulsi')] };
      }),
      getServiceCategoryId: () => 'cat-1',
    };
    const list = await loadSuggestedCatalogWhenReady(
      'products',
      ['d1'],
      Promise.resolve([{ id: 'cat-1' }]),
      api,
    );
    expect(calls).toEqual(['d1']);
    expect(list).toHaveLength(1);
  });

  it('hides out-of-stock products and falls back when suggestions are unavailable', async () => {
    const soldOut = { ...product('sold', 'Sold out'), quantity: 0, out_of_stock: true };
    const available = product('ok', 'Available');
    const api = {
      getSuggestedProducts: vi.fn(async () => ({ data: [soldOut] })),
      getHomeProducts: vi.fn(async (params) => ({
        data: params.health_disease_id ? [soldOut] : [available, soldOut],
      })),
      getServiceCategoryId: () => 'cat-1',
    };

    const personalized = await loadSuggestedCatalogWhenReady('products', ['d1'], Promise.resolve([]), api);
    expect(personalized.map((item) => item.id)).toEqual(['ok']);
    expect(api.getHomeProducts).toHaveBeenCalledTimes(2);

    const guest = await loadSuggestedCatalogWhenReady('products', null, Promise.resolve([]), api);
    expect(guest.map((item) => item.id)).toEqual(['ok']);

    api.getSuggestedProducts.mockResolvedValue({ data: [soldOut, available] });
    const suggested = await loadSuggestedCatalogWhenReady('products', ['d1'], Promise.resolve([]), api);
    expect(suggested.map((item) => item.id)).toEqual(['ok']);
  });

  it('shares one request when two rails ask for the same product query', async () => {
    const api = {
      getHomeProducts: vi.fn(async () => ({ data: [product('p', 'Neem')] })),
      getServiceCategoryId: () => '',
    };
    const [a, b] = await Promise.all([
      loadCatalogFallback('products', [], null, api),
      loadCatalogFallback('medicines', [], null, api),
    ]);
    expect(api.getHomeProducts).toHaveBeenCalledTimes(1);
    expect(a).toHaveLength(1);
    expect(b).toHaveLength(1);
  });
});

describe('homepage request schedule', () => {
  it('overlaps independent reads and starts disease-specific reads only after the profile', async () => {
    vi.useFakeTimers();
    const events = [];
    const delay = (ms, value) =>
      new Promise((resolve) => {
        setTimeout(() => resolve(value), ms);
      });
    const slow = {
      categories: 400,
      customer: 700,
      banners: 350,
      concerns: 300,
      trending: 250,
      featured: 250,
      recent: 200,
      doctors: 500,
      medicines: 450,
      products: 450,
      yoga: 300,
      diet: 400,
    };
    const pending = launchHomeRequests(
      {
        loadCategories: () => delay(slow.categories, [{ id: 'c' }]),
        loadCustomer: () =>
          delay(slow.customer, { profile: { health_disease_ids: ['d1'] }, authed: true }),
        resolveDisease: async (customer) => customer?.profile?.health_disease_ids || null,
        loadBanners: () => delay(slow.banners, []),
        loadTrending: () => delay(slow.trending, []),
        loadFeatured: () => delay(slow.featured, []),
        loadRecent: () => delay(slow.recent, []),
        loadConcerns: () => delay(slow.concerns, []),
        loadDoctors: () => delay(slow.doctors, []),
        loadMedicines: () => delay(slow.medicines, [{ id: 'm' }]),
        loadProducts: () => delay(slow.products, []),
        loadYoga: () => delay(slow.yoga, []),
        loadDiet: () => delay(slow.diet, []),
      },
      { onEvent: (event) => events.push(event) },
    );
    await vi.runAllTimersAsync();
    await pending;

    const start = (name) => events.find((event) => event.phase === 'start' && event.name === name).at;
    const end = (name) => events.find((event) => event.phase === 'end' && event.name === name).at;

    expect(start('banners')).toBe(0);
    expect(start('trending')).toBe(0);
    expect(start('featured')).toBe(0);
    expect(start('recent')).toBe(0);
    expect(start('categories')).toBe(0);
    expect(start('customer')).toBe(0);
    expect(start('concerns')).toBe(slow.categories);
    expect(start('doctors')).toBe(slow.customer);
    expect(start('medicines')).toBe(slow.customer);
    expect(start('products')).toBe(slow.customer);
    expect(start('yoga')).toBe(slow.customer);
    expect(start('diet')).toBe(slow.customer);
    expect(end('banners')).toBe(slow.banners);
    expect(end('doctors')).toBe(slow.customer + slow.doctors);

    const parallelFinish = Math.max(
      ...['banners', 'trending', 'featured', 'recent', 'categories', 'concerns', 'doctors', 'medicines', 'products', 'yoga', 'diet', 'customer'].map(end),
    );
    const sequentialFinish = Object.values(slow).reduce((sum, ms) => sum + ms, 0);
    expect(parallelFinish).toBe(slow.customer + slow.doctors);
    expect(parallelFinish).toBeLessThan(sequentialFinish);
  });

  it('publishes each section when it finishes, even if another section fails', async () => {
    const done = [];
    await launchHomeRequests({
      loadCategories: async () => [{ id: 'c' }],
      loadCustomer: async () => ({ profile: null, authed: false }),
      resolveDisease: async () => null,
      loadBanners: async () => {
        throw new Error('banner down');
      },
      loadTrending: async () => ['t'],
      loadFeatured: async () => [],
      loadRecent: async () => [],
      loadConcerns: async () => [],
      loadDoctors: async () => ['doc'],
      loadMedicines: async () => [],
      loadProducts: async () => [],
      loadYoga: async () => [],
      loadDiet: async () => [],
      publish: (name, phase, value) => {
        if (phase === 'done') done.push([name, value]);
      },
    });
    expect(done.find(([name]) => name === 'banners')[1]).toBeUndefined();
    expect(done.find(([name]) => name === 'trending')[1]).toEqual(['t']);
    expect(done.find(([name]) => name === 'doctors')[1]).toEqual(['doc']);
    expect(done.find(([name]) => name === 'categories')[1]).toEqual([{ id: 'c' }]);
  });

  it('drops a stale generation so an older response cannot overwrite newer data', async () => {
    vi.useFakeTimers();
    const published = [];
    let current = true;
    const pending = launchHomeRequests(
      {
        loadCategories: () => new Promise((resolve) => {
          setTimeout(() => resolve([{ id: 'old' }]), 50);
        }),
        loadCustomer: async () => ({ profile: null, authed: false }),
        resolveDisease: async () => null,
        loadBanners: async () => [],
        loadTrending: async () => [],
        loadFeatured: async () => [],
        loadRecent: async () => [],
        loadConcerns: async () => [],
        loadDoctors: async () => [],
        loadMedicines: async () => [],
        loadProducts: async () => [],
        loadYoga: async () => [],
        loadDiet: async () => [],
        publish: (name, phase, value) => published.push([name, phase, value]),
      },
      { isCurrent: () => current },
    );
    current = false;
    await vi.runAllTimersAsync();
    await pending;
    expect(published.filter(([, phase]) => phase === 'done')).toEqual([]);
  });
});
