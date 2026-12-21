/** Browser Google Maps JS API loader (Maps + Places). Key: VITE_GOOGLE_MAPS_API_KEY. */

const MAPS_KEY = String(import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();

export const isGoogleMapsConfigured = () => Boolean(MAPS_KEY);

let loadPromise = null;

export const getGoogleMapsApiKey = () => MAPS_KEY;

export const loadGoogleMaps = () => {
  if (!MAPS_KEY) return Promise.reject(new Error('Google Maps API key is not configured'));
  if (typeof window === 'undefined') return Promise.reject(new Error('window unavailable'));
  if (window.google?.maps?.places) return Promise.resolve(window.google.maps);

  if (loadPromise) return loadPromise;

  loadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-ayurmuni-google-maps]');
    if (existing) {
      const wait = () => {
        if (window.google?.maps?.places) resolve(window.google.maps);
        else setTimeout(wait, 50);
      };
      wait();
      return;
    }

    const callbackName = `__ayurmuniGoogleMapsReady_${Date.now()}`;
    window[callbackName] = () => {
      try {
        delete window[callbackName];
      } catch {
        window[callbackName] = undefined;
      }
      if (window.google?.maps) resolve(window.google.maps);
      else {
        loadPromise = null;
        reject(new Error('Google Maps failed to initialize'));
      }
    };

    const script = document.createElement('script');
    script.dataset.ayurmuniGoogleMaps = '1';
    script.async = true;
    script.defer = true;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      MAPS_KEY,
    )}&libraries=places&callback=${callbackName}`;
    script.onerror = () => {
      loadPromise = null;
      try {
        delete window[callbackName];
      } catch {
        window[callbackName] = undefined;
      }
      reject(new Error('Google Maps script failed to load'));
    };
    document.head.appendChild(script);
  });

  return loadPromise;
};
