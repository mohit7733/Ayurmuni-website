// Fallback when index.html did not start the hero read. It must preload the same
// single format the carousel will request.
import { BaseUrl } from '../config/key';
import { deliverBanner, detectBannerFormat } from './bannerFormat';

function apiRoot() {
  return String(BaseUrl.base_url || '').replace(/\/*$/, '/');
}

function firstImage(json) {
  if (!json || json.success === false) return '';
  const media = json.data?.media;
  if (Array.isArray(media)) {
    for (const item of media) {
      const kind = String(item?.media_type || 'image').toLowerCase();
      if (item?.media_url && kind === 'image') return item.media_url;
    }
  }
  const list = Array.isArray(json.data) ? json.data : [];
  for (const row of list) {
    const url = row?.image_url || row?.media_url || row?.banner_url;
    if (url) return url;
  }
  return '';
}

function preload(url, format) {
  if (!url || window.__AM_LCP_URL__) return;
  window.__AM_LCP_URL__ = url;
  const link = document.createElement('link');
  link.rel = 'preload';
  link.as = 'image';
  link.href = url;
  if (format === 'avif' || format === 'webp') link.type = `image/${format}`;
  link.setAttribute('fetchpriority', 'high');
  document.head.appendChild(link);
}

export function startHeroPrefetch() {
  if (typeof window === 'undefined' || window.__AM_HERO_PREFETCH__) return window.__AM_HERO_PREFETCH__;
  const API = apiRoot();
  const headers = { Accept: 'application/json' };
  const hero = fetch(`${API}banners/events/?mode=production&scope=hero`, { headers })
    .then((response) => response.json())
    .catch(() => null);
  const list = fetch(`${API}customers/banners/`, { headers })
    .then((response) => response.json())
    .catch(() => null);
  window.__AM_HERO_PREFETCH__ = Promise.all([hero, list, detectBannerFormat()]).then((pair) => {
    const image = deliverBanner(firstImage(pair[0]) || firstImage(pair[1]), pair[2]);
    if (image) preload(image, pair[2]);
    return { api: API, hero: pair[0], banners: pair[1], format: pair[2] };
  });
  return window.__AM_HERO_PREFETCH__;
}
