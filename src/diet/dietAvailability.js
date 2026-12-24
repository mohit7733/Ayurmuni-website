import { useEffect, useState } from 'react';
import { getDietPlans } from '../services/dietService';
import { normalizeDietPlanList } from './utils';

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
  return normalizeDietPlanList(response).length;
};

export function getDietAvailability() {
  return cache;
}

export function subscribeDietAvailability(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function loadDietAvailability() {
  if (cache?.ready) return Promise.resolve(cache);
  if (pending) return pending;

  pending = getDietPlans({ page: 1, page_size: 1 })
    .then((response) => {
      const count = readCount(response);
      cache = { ready: true, count, available: count > 0 };
      emit();
      return cache;
    })
    .catch(() => {
      // A failed request is not a zero count, so Diet stays visible.
      cache = { ready: true, count: null, available: true, failed: true };
      emit();
      return cache;
    })
    .finally(() => {
      pending = null;
    });

  return pending;
}

export function useDietPlansAvailable() {
  const [state, setState] = useState(() => cache || { ready: false, count: null, available: false });

  useEffect(() => {
    const unsubscribe = subscribeDietAvailability(setState);
    if (cache) setState(cache);
    else loadDietAvailability();
    return unsubscribe;
  }, []);

  return state;
}
