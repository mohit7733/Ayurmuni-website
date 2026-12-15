import { useEffect, useRef } from 'react';
import { loadGoogleMaps } from '../services/googleMaps';

/**
 * Google Maps address pin picker — map pans under a fixed centre pin.
 * Same onCenterChange / center / loading contract as the Leaflet iframe picker.
 */
export default function GoogleMapPicker({ center, onCenterChange, loading, children }) {
  const hostRef = useRef(null);
  const mapRef = useRef(null);
  const skipIdleRef = useRef(false);
  const idleTimerRef = useRef(null);
  const lastCoords = useRef(center);
  const onCenterChangeRef = useRef(onCenterChange);
  onCenterChangeRef.current = onCenterChange;

  useEffect(() => {
    let cancelled = false;
    let idleListener = null;

    (async () => {
      try {
        const maps = await loadGoogleMaps();
        if (cancelled || !hostRef.current || mapRef.current) return;

        const lat = Number(center?.latitude) || 28.4595;
        const lng = Number(center?.longitude) || 77.0266;
        const map = new maps.Map(hostRef.current, {
          center: { lat, lng },
          zoom: 17,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
          clickableIcons: false,
          gestureHandling: 'greedy',
          // Keep branding/legal attribution; hide noisy UI.
        });
        mapRef.current = map;

        idleListener = map.addListener('idle', () => {
          if (skipIdleRef.current) {
            skipIdleRef.current = false;
            return;
          }
          clearTimeout(idleTimerRef.current);
          idleTimerRef.current = setTimeout(() => {
            const c = map.getCenter();
            if (!c) return;
            const coords = { latitude: c.lat(), longitude: c.lng() };
            lastCoords.current = coords;
            onCenterChangeRef.current?.(coords);
          }, 350);
        });
      } catch (error) {
        if (import.meta.env.DEV) {
          console.warn('[google-map] init failed:', error?.message || error);
        }
      }
    })();

    return () => {
      cancelled = true;
      clearTimeout(idleTimerRef.current);
      if (idleListener && window.google?.maps?.event) {
        window.google.maps.event.removeListener(idleListener);
      }
    };
    // Mount once; later centre updates go through the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const lat = Number(center?.latitude);
    const lng = Number(center?.longitude);
    if (!map || !Number.isFinite(lat) || !Number.isFinite(lng)) return;

    const moved =
      !lastCoords.current ||
      Math.abs(lat - lastCoords.current.latitude) > 0.00001 ||
      Math.abs(lng - lastCoords.current.longitude) > 0.00001;
    if (!moved) return;

    lastCoords.current = { latitude: lat, longitude: lng };
    skipIdleRef.current = true;
    const zoom = Number(center?.zoom);
    map.panTo({ lat, lng });
    if (Number.isFinite(zoom) && zoom > 0) map.setZoom(zoom);
    else if (map.getZoom() < 17) map.setZoom(17);
  }, [center.latitude, center.longitude, center.zoom, center]);

  return (
    <div className="map-picker-wrap">
      <div ref={hostRef} className="map-picker map-picker--google" role="presentation" />
      <div className="map-picker-pin" aria-hidden>
        <span className="map-picker-pin__shadow" />
        <span className="map-picker-pin__marker" />
      </div>
      {loading ? <div className="map-picker-overlay">Finding your location…</div> : null}
      {children}
    </div>
  );
}
