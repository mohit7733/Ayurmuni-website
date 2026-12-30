import { useEffect, useState } from 'react';
import { getYogaSession } from '../services/yogaService';
import { normalizeYogaSessionList } from './utils';

let cache = null;
let pending = null;
const listeners = new Set();

const emit = () => {
  listeners.forEach((listener) => listener(cache));
};

const readCount = (response) => {
  const data = response?.data ?? response;
  const listed = Number(data?.count ?? data?.total ?? response?.count);
  if (Number.isFinite(listed) && listed >= 0) return listed;
  return normalizeYogaSessionList(response).length;
};

export function getYogaAvailability() {
  return cache;
}

export function subscribeYogaAvailability(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function loadYogaAvailability() {
  if (cache?.ready) return Promise.resolve(cache);
  if (pending) return pending;

  pending = getYogaSession({ page: 1, page_size: 1 })
    .then((response) => {
      const count = readCount(response);
      cache = { ready: true, count, available: count > 0 };
      emit();
      return cache;
    })
    .catch(() => {
      // A failed request is not a zero count, so Yoga stays visible.
      cache = { ready: true, count: null, available: true, failed: true };
      emit();
      return cache;
    })
    .finally(() => {
      pending = null;
    });

  return pending;
}

export function useYogaSessionsAvailable() {
  const [state, setState] = useState(() => cache || { ready: false, count: null, available: false });

  useEffect(() => {
    const unsubscribe = subscribeYogaAvailability(setState);
    if (cache) setState(cache);
    else loadYogaAvailability();
    return unsubscribe;
  }, []);

  return state;
}
