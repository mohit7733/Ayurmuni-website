/** API origin from Vite env (`VITE_API_BASE`). */

export const DEFAULT_API_BASE = 'https://ayurmuni.aimantra.info/';

export const normalizeApiBase = (raw) =>
  String(raw || DEFAULT_API_BASE)
    .trim()
    .replace(/\/*$/, '/');

export const getApiBaseUrl = () => normalizeApiBase(import.meta.env.VITE_API_BASE);
