/** API origin — build-time in production; live `.env` in Vite dev. */

export const DEFAULT_API_BASE = 'https://ayurmuni.aimantra.info/';

export const normalizeApiBase = (raw) =>
  String(raw || DEFAULT_API_BASE)
    .trim()
    .replace(/\/*$/, '/');

const bakedBase = normalizeApiBase(import.meta.env.VITE_API_BASE);

let devOverride = null;
const DEV_ENV_POLL_MS = 400;

export const getApiBaseUrl = () => {
  if (import.meta.env.DEV) return normalizeApiBase(devOverride ?? bakedBase);
  return bakedBase;
};

export const setDevApiBase = (url) => {
  if (!import.meta.env.DEV) return;
  devOverride = url ? normalizeApiBase(url) : null;
};

const applyDevBase = (nextRaw) => {
  const next = normalizeApiBase(nextRaw);
  const prev = getApiBaseUrl();
  setDevApiBase(next);
  return next !== prev ? next : null;
};

/** Read current `VITE_API_BASE` from the dev server (no restart). */
export const syncDevApiBaseFromServer = async () => {
  if (!import.meta.env.DEV) return getApiBaseUrl();
  try {
    const res = await fetch(`/__ayurmuni/dev-env.json?_=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return getApiBaseUrl();
    const data = await res.json();
    if (data?.VITE_API_BASE) return applyDevBase(data.VITE_API_BASE) ?? getApiBaseUrl();
  } catch {
    /* dev middleware only */
  }
  return getApiBaseUrl();
};

const broadcastEnvChange = (base) => {
  console.info('[ayurmuni] VITE_API_BASE updated →', base);
  window.dispatchEvent(new CustomEvent('ayurmuni-env-changed', { detail: { base } }));
};

const startDevEnvPoll = () => {
  const tick = async () => {
    if (document.hidden) return;
    const changed = await syncDevApiBaseFromServer();
    if (changed) broadcastEnvChange(changed);
  };
  window.setInterval(tick, DEV_ENV_POLL_MS);
  window.addEventListener('focus', () => {
    void tick();
  });
};

export const bootstrapDevEnv = async () => {
  if (!import.meta.env.DEV) return getApiBaseUrl();
  const base = await syncDevApiBaseFromServer();
  if (import.meta.hot) {
    import.meta.hot.on('ayurmuni:env-changed', async () => {
      const changed = await syncDevApiBaseFromServer();
      if (changed) broadcastEnvChange(changed);
    });
  }
  startDevEnvPoll();
  return base;
};