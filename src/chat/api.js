import { BaseUrl } from '../config/key';

const normalizeBase = (url) => String(url || '').replace(/\/+$/, '');

export const getChatApiBase = () => normalizeBase(BaseUrl.base_url);

export const getWsBase = () =>
  import.meta.env.DEV
    ? `${typeof window !== 'undefined' && window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${
        typeof window !== 'undefined' ? window.location.host : 'localhost:5173'
      }`
    : getChatApiBase().replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:');
