import { useEffect, useRef, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import {
  GOOGLE_MAPS_AUTH_ERROR_MESSAGE,
  GOOGLE_MAPS_LOAD_ERROR_MESSAGE,
  GOOGLE_MAPS_MISSING_KEY_MESSAGE,
  hasGoogleMapsKey,
  importGoogleLibrary,
  isGoogleMapsAuthFailed,
  onGoogleMapsAuthFailure,
} from '../services/googleMaps';

const SAME_SPOT = 0.00001;
const DEFAULT_ZOOM = 17;

const isSameSpot = (a, b) =>
  !!a && !!b && Math.abs(a.latitude - b.latitude) <= SAME_SPOT && Math.abs(a.longitude - b.longitude) <= SAME_SPOT;

const ERROR_MESSAGES = {
  missing_key: GOOGLE_MAPS_MISSING_KEY_MESSAGE,
  auth_error: GOOGLE_MAPS_AUTH_ERROR_MESSAGE,
  error: GOOGLE_MAPS_LOAD_ERROR_MESSAGE,
};

export default function InteractiveMapPicker({ center, onCenterChange, loading, children }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  // The last position the map and the parent agree on. Programmatic moves update
  // it first, so the resulting 'idle' is ignored and never loops back as a drag.
  const lastCoordsRef = useRef(null);
  const latestCenterRef = useRef(center);
  const onChangeRef = useRef(onCenterChange);
  const [status, setStatus] = useState(hasGoogleMapsKey() ? 'loading' : 'missing_key');

  useEffect(() => {
    onChangeRef.current = onCenterChange;
  }, [onCenterChange]);

  useEffect(() => {
    latestCenterRef.current = center;
  }, [center]);

  useEffect(() => {
    if (!hasGoogleMapsKey()) return undefined;
    let cancelled = false;
    let idleListener = null;
    const offAuth = onGoogleMapsAuthFailure(() => {
      if (!cancelled) setStatus('auth_error');
    });

    importGoogleLibrary('maps')
      .then(({ Map }) => {
        if (cancelled || !containerRef.current) return;
        const start = latestCenterRef.current || {};
        const lat = Number(start.latitude);
        const lng = Number(start.longitude);
        const zoom = Number(start.zoom);
        lastCoordsRef.current = { latitude: lat, longitude: lng };
        const map = new Map(containerRef.current, {
          center: { lat, lng },
          zoom: Number.isFinite(zoom) && zoom > 0 ? zoom : DEFAULT_ZOOM,
          maxZoom: 20,
          disableDefaultUI: true,
          zoomControl: false,
          gestureHandling: 'greedy',
          clickableIcons: false,
          keyboardShortcuts: false,
        });
        mapRef.current = map;
        idleListener = map.addListener('idle', () => {
          const c = map.getCenter();
          if (!c) return;
          const coords = { latitude: c.lat(), longitude: c.lng() };
          if (isSameSpot(coords, lastCoordsRef.current)) return;
          lastCoordsRef.current = coords;
          onChangeRef.current?.(coords);
        });
        setStatus(isGoogleMapsAuthFailed() ? 'auth_error' : 'ready');
      })
      .catch((error) => {
        if (cancelled) return;
        setStatus(error?.code === 'missing_key' ? 'missing_key' : 'error');
      });

    return () => {
      cancelled = true;
      offAuth();
      idleListener?.remove();
      mapRef.current = null;
    };
  }, []);

  const { latitude, longitude, zoom } = center || {};
  useEffect(() => {
    const lat = Number(latitude);
    const lng = Number(longitude);
    const map = mapRef.current;
    if (!map || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
    if (isSameSpot({ latitude: lat, longitude: lng }, lastCoordsRef.current)) return;
    lastCoordsRef.current = { latitude: lat, longitude: lng };
    const wanted = Number(zoom);
    const nextZoom = Number.isFinite(wanted) && wanted > 0 ? wanted : Math.max(map.getZoom() || 0, DEFAULT_ZOOM);
    map.setZoom(nextZoom);
    map.panTo({ lat, lng });
  }, [latitude, longitude, zoom, status]);

  const zoomBy = (delta) => {
    const map = mapRef.current;
    if (map) map.setZoom((map.getZoom() || DEFAULT_ZOOM) + delta);
  };

  const failed = status !== 'loading' && status !== 'ready';

  return (
    <div className="map-picker-wrap">
      <div ref={containerRef} className="map-picker" aria-label="Pin your location" />
      {status === 'ready' ? (
        <>
          <span className="locp-pin-shadow" aria-hidden />
          <span className="locp-pin" aria-hidden>
            <span className="locp-pin__dot" />
          </span>
          <div className="locp-zoom">
            <button type="button" onClick={() => zoomBy(1)} aria-label="Zoom in">
              <Plus size={16} aria-hidden />
            </button>
            <button type="button" onClick={() => zoomBy(-1)} aria-label="Zoom out">
              <Minus size={16} aria-hidden />
            </button>
          </div>
        </>
      ) : null}
      {status === 'loading' ? <div className="map-picker-overlay">Loading map…</div> : null}
      {failed ? (
        <div className="locp-map-error" role="alert">
          {ERROR_MESSAGES[status] || GOOGLE_MAPS_LOAD_ERROR_MESSAGE}
        </div>
      ) : null}
      {loading ? <div className="map-picker-overlay">Finding your location…</div> : null}
      {children}
    </div>
  );
}

