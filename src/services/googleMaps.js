// Lightweight Google Maps JavaScript API loader (no npm dependency).
// The browser key comes from VITE_GOOGLE_MAPS_API_KEY. It is public by design,
// so restrict it by HTTP referrer in Google Cloud Console.
const API_KEY = String(import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
const CALLBACK_NAME = '__ayurmuniGoogleMapsReady';
const LOAD_TIMEOUT_MS = 20000;

export const GOOGLE_MAPS_MISSING_KEY_MESSAGE =
  'Google Maps is not configured. Use search or pincode to pick your location.';
export const GOOGLE_MAPS_AUTH_ERROR_MESSAGE =
  'Google Maps could not authorise this website. Use search or pincode to pick your location.';
export const GOOGLE_MAPS_LOAD_ERROR_MESSAGE =
  'The map could not load. Check your connection, or use search or pincode instead.';

export const hasGoogleMapsKey = () => API_KEY.length > 0;

let loadPromise = null;
let authFailed = false;
const authListeners = new Set();

export const isGoogleMapsAuthFailed = () => authFailed;

export const onGoogleMapsAuthFailure = (listener) => {
  authListeners.add(listener);
  return () => authListeners.delete(listener);
};

const loadError = (code, message) => {
  const err = new Error(message);
  err.code = code;
  return err;
};

/** Resolves with `google.maps`. The script is injected once and shared. */
export const loadGoogleMaps = () => {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(loadError('no_window', 'Google Maps needs a browser.'));
  }
  if (window.google?.maps?.importLibrary) return Promise.resolve(window.google.maps);
  if (!API_KEY) return Promise.reject(loadError('missing_key', GOOGLE_MAPS_MISSING_KEY_MESSAGE));
  if (loadPromise) return loadPromise;

  loadPromise = new Promise((resolve, reject) => {
    // Google calls this when the key is invalid, restricted, or billing is off.
    window.gm_authFailure = () => {
      authFailed = true;
      authListeners.forEach((listener) => {
        try {
          listener();
        } catch {
          /* ignore */
        }
      });
    };

    const timer = window.setTimeout(() => {
      reject(loadError('timeout', GOOGLE_MAPS_LOAD_ERROR_MESSAGE));
    }, LOAD_TIMEOUT_MS);

    window[CALLBACK_NAME] = () => {
      window.clearTimeout(timer);
      delete window[CALLBACK_NAME];
      resolve(window.google.maps);
    };

    const params = new URLSearchParams({
      key: API_KEY,
      v: 'weekly',
      loading: 'async',
      libraries: 'places',
      language: 'en',
      region: 'IN',
      callback: CALLBACK_NAME,
    });
    const script = document.createElement('script');
    script.src = `https://maps.googleapis.com/maps/api/js?${params.toString()}`;
    script.async = true;
    script.defer = true;
    script.onerror = () => {
      window.clearTimeout(timer);
      script.remove();
      reject(loadError('load_failed', GOOGLE_MAPS_LOAD_ERROR_MESSAGE));
    };
    document.head.appendChild(script);
  });
  return loadPromise;
};

export const importGoogleLibrary = async (name) => {
  const maps = await loadGoogleMaps();
  return maps.importLibrary(name);
};

