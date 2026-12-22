import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  if (import.meta.env.PROD) {
    registerSW({ immediate: true });
  } else {
    navigator.serviceWorker
      .getRegistrations?.()
      .then((regs) => {
        regs.forEach((reg) => {
          const urls = [
            reg.active?.scriptURL,
            reg.installing?.scriptURL,
            reg.waiting?.scriptURL,
          ].filter(Boolean) as string[];
          if (urls.some((u) => u.includes('dev-sw'))) {
            void reg.unregister();
          }
        });
      })
      .catch(() => {});
  }
}

createRoot(document.getElementById('root')!).render(<App />);
