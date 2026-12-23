let currentLabel = '';
const listeners = new Set();

export const getBreadcrumbLabel = () => currentLabel;

export const setBreadcrumbLabel = (label) => {
  currentLabel = String(label || '').trim();
  listeners.forEach((listener) => listener(currentLabel));
};

export const subscribeBreadcrumbLabel = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
