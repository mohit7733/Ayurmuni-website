import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { startHeroPrefetch } from './home/heroPrefetch';
import { prefetchCatalogSlugs } from './site/catalogLinks';
import { prefetchContentSlugs } from './site/contentLinks';
import { reloadForNewBuild } from './components/ErrorBoundary';
import { relayEmbeddedPaymentReturn } from './payment/cashfreeReturnRelay';

// After a redeploy, tabs still on the old build request chunk files that no longer exist.
window.addEventListener('vite:preloadError', (event) => {
  if (reloadForNewBuild()) event.preventDefault();
});

if (!relayEmbeddedPaymentReturn()) {
  startHeroPrefetch();
  prefetchCatalogSlugs();
  prefetchContentSlugs();
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
