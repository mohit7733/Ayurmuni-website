import { importGoogleLibrary } from './googleMaps';

// Google-backed geocoding and place search. Every function throws on failure so
// locationService can fall back to the OpenStreetMap services.

const abortError = () => {
  const err = new Error('Aborted');
  err.name = 'AbortError';
  return err;
};

const withSignal = (promise, signal) =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const onAbort = () => reject(abortError());
    signal?.addEventListener?.('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal?.removeEventListener?.('abort', onAbort);
        resolve(value);
      },
      (error) => {
        signal?.removeEventListener?.('abort', onAbort);
        reject(error);
      },
    );
  });

let geocoderPromise = null;
const getGeocoder = () => {
  if (!geocoderPromise) {
    geocoderPromise = importGoogleLibrary('geocoding').then(({ Geocoder }) => new Geocoder());
    geocoderPromise.catch(() => {
      geocoderPromise = null;
    });
  }
  return geocoderPromise;
};

const pick = (components, ...types) => {
  for (const type of types) {
    const found = components.find((c) => (c.types || []).includes(type));
    if (found) return found.long_name ?? found.longText ?? '';
  }
  return '';
};

const parseGoogleAddress = (components, formatted, coords, name = '') => {
  const unique = (list) => list.filter((v, i, arr) => v && arr.indexOf(v) === i);
  const sublocality1 = pick(components, 'sublocality_level_1', 'sublocality');
  const line1 =
    unique([
      pick(components, 'premise', 'subpremise'),
      pick(components, 'street_number'),
      pick(components, 'route'),
      pick(components, 'neighborhood', 'sublocality_level_2'),
    ]).join(', ') ||
    name ||
    String(formatted || '').split(',')[0] ||
    '';
  const city = pick(
    components,
    'locality',
    'administrative_area_level_3',
    'administrative_area_level_2',
  );
  const state = pick(components, 'administrative_area_level_1');
  const zipcode = pick(components, 'postal_code').replace(/[^0-9]/g, '').slice(0, 6);
  return {
    address_line_1: line1,
    address_line_2: sublocality1 && sublocality1 !== line1 ? sublocality1 : '',
    city,
    state,
    zipcode,
    country: pick(components, 'country') || 'India',
    formatted_address: formatted || [line1, city, state, zipcode].filter(Boolean).join(', '),
    latitude: coords.latitude,
    longitude: coords.longitude,
  };
};

const STREET_LEVEL = ['street_address', 'premise', 'subpremise', 'route'];

export const googleReverseGeocode = async (coords, { signal } = {}) => {
  const geocoder = await getGeocoder();
  const { results } = await withSignal(
    geocoder.geocode({
      location: { lat: Number(coords.latitude), lng: Number(coords.longitude) },
      region: 'in',
      language: 'en',
    }),
    signal,
  );
  if (!Array.isArray(results) || results.length === 0) throw new Error('Google: no result');
  const primary =
    results.find((r) => (r.types || []).some((t) => STREET_LEVEL.includes(t))) ||
    results.find((r) => !(r.types || []).includes('plus_code')) ||
    results[0];
  // Later results fill in anything the primary one lacks (usually the postcode).
  const components = [
    ...primary.address_components,
    ...results.filter((r) => r !== primary).flatMap((r) => r.address_components),
  ];
  return parseGoogleAddress(components, primary.formatted_address, {
    latitude: coords.latitude,
    longitude: coords.longitude,
  });
};

export const googleGeocodePincode = async (pincode) => {
  const geocoder = await getGeocoder();
  const { results } = await geocoder.geocode({
    address: pincode,
    componentRestrictions: { country: 'IN', postalCode: pincode },
    region: 'in',
    language: 'en',
  });
  const hit = Array.isArray(results) ? results[0] : null;
  if (!hit?.geometry?.location) return null;
  const parsed = parseGoogleAddress(hit.address_components, hit.formatted_address, {
    latitude: hit.geometry.location.lat(),
    longitude: hit.geometry.location.lng(),
  });
  return { ...parsed, zipcode: pincode };
};

let sessionToken = null;

export const googleSearchPlaces = async (query, { signal } = {}) => {
  const { AutocompleteSuggestion, AutocompleteSessionToken } = await importGoogleLibrary('places');
  if (!sessionToken) sessionToken = new AutocompleteSessionToken();
  const { suggestions } = await withSignal(
    AutocompleteSuggestion.fetchAutocompleteSuggestions({
      input: query,
      includedRegionCodes: ['in'],
      language: 'en',
      region: 'in',
      sessionToken,
    }),
    signal,
  );
  return (suggestions || [])
    .map((s) => s.placePrediction)
    .filter(Boolean)
    .slice(0, 6)
    .map((p) => ({
      place_id: p.placeId,
      description: p.text?.text || '',
      main_text: p.mainText?.text || p.text?.text || '',
      secondary_text: p.secondaryText?.text || '',
      source: 'google',
      prediction: p,
    }));
};

export const googlePlaceDetails = async (item) => {
  const place = item.prediction.toPlace();
  await place.fetchFields({
    fields: ['location', 'addressComponents', 'formattedAddress', 'displayName'],
  });
  sessionToken = null; // a session ends once details are fetched
  if (!place.location) throw new Error('Google: place has no location');
  return parseGoogleAddress(
    place.addressComponents || [],
    place.formattedAddress,
    { latitude: place.location.lat(), longitude: place.location.lng() },
    place.displayName || item.main_text,
  );
};

