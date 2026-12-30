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

function isHomePath(pathname) {
  const path = pathname || '/';
  return path === '/' || path === '/home' || path === '/index.html';
}

function heroHeaders() {
  const headers = {
    Accept: 'application/json',
    'ngrok-skip-browser-warning': '1',
  };
  try {
    const raw = localStorage.getItem('ayurmuni__TOKEN');
    const token = raw ? JSON.parse(raw) : null;
    if (token) headers.Authorization = `Bearer ${token}`;
  } catch {
    // Guest or unreadable token: the hero event still loads without auth.
  }
  return headers;
}

export function startHeroPrefetch() {
  if (typeof window === 'undefined' || window.__AM_HERO_PREFETCH__) return window.__AM_HERO_PREFETCH__;
  if (!isHomePath(window.location?.pathname)) return null;
  const API = apiRoot();
  const hero = fetch(`${API}banners/events/?mode=production&scope=hero`, { headers: heroHeaders() })
    .then((response) => response.json())
    .catch(() => null);
  window.__AM_HERO_PREFETCH__ = Promise.all([hero, detectBannerFormat()]).then((pair) => {
    const image = deliverBanner(firstImage(pair[0]), pair[1]);
    if (image) preload(image, pair[1]);
    return { api: API, hero: pair[0], format: pair[1] };
  });
  return window.__AM_HERO_PREFETCH__;
}
