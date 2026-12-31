try {
  document.documentElement.dataset.theme = localStorage.getItem('triace-theme') === 'dark' ? 'dark' : 'light';
} catch { document.documentElement.dataset.theme = 'light'; }

if (location.pathname === '/triace') location.replace('/triace/' + location.search + location.hash);
else if (location.pathname.startsWith('/triace/')) import('../triace/web/main.jsx');
else import('./club.jsx');

if (import.meta.env.PROD && 'serviceWorker' in navigator) window.addEventListener('load', () => {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) window.dispatchEvent(new Event('traice:updated')); });
  navigator.serviceWorker.register('/sw.js');
});
