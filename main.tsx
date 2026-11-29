import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { StoreProvider } from './store';
import { App } from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoreProvider>
      <App />
    </StoreProvider>
  </StrictMode>,
);

/**
 * Service worker: caches the app for offline use. New versions activate immediately and the page
 * reloads once, so the app never stays on an outdated build. IndexedDB data is never touched.
 */
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  let reloading = false;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    location.reload();
  });

  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' });
      const activate = (w: ServiceWorker | null) => w?.postMessage({ type: 'SKIP_WAITING' });
      if (reg.waiting) activate(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const w = reg.installing;
        w?.addEventListener('statechange', () => {
          if (w.state === 'installed' && navigator.serviceWorker.controller) activate(w);
        });
      });
      const check = () => navigator.onLine && reg.update().catch(() => undefined);
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check());
      setInterval(check, 60 * 60 * 1000);
    } catch (e) {
      console.warn('Service worker registration failed', e);
    }
  });
}
