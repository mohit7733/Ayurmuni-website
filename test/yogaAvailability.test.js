import { beforeEach, describe, expect, it, vi } from 'vitest';

const apiClient = vi.fn();
vi.mock('../src/services/apiClient', () => ({ apiClient: (...args) => apiClient(...args) }));

describe('yoga availability', () => {
  beforeEach(() => {
    vi.resetModules();
    apiClient.mockReset();
  });

  it('marks yoga unavailable when the catalog is empty', async () => {
    apiClient.mockResolvedValue({ success: true, data: { count: 0, results: [] } });
    const yoga = await import('../src/yoga/yogaAvailability.js');
    await expect(yoga.loadYogaAvailability()).resolves.toMatchObject({
      ready: true,
      count: 0,
      available: false,
    });
  });

  it('marks yoga available when sessions exist', async () => {
    apiClient.mockResolvedValue({
      success: true,
      data: { count: 4, results: [{ id: 'yoga-1', title: 'Morning flow' }] },
    });
    const yoga = await import('../src/yoga/yogaAvailability.js');
    await expect(yoga.loadYogaAvailability()).resolves.toMatchObject({
      ready: true,
      count: 4,
      available: true,
    });
    expect(apiClient.mock.calls[0][0]).toContain('yoga/sessions/');
  });

  it('keeps yoga visible when the catalog request fails', async () => {
    apiClient.mockRejectedValue(new Error('offline'));
    const yoga = await import('../src/yoga/yogaAvailability.js');
    await expect(yoga.loadYogaAvailability()).resolves.toMatchObject({
      ready: true,
      available: true,
      failed: true,
    });
  });
});
