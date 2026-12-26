// Applies the visitor's color choice before the page is drawn. With no choice, the page follows the device.
(() => {
  const apply = () => { let t = null; try { t = JSON.parse(localStorage.getItem('titan_theme')); } catch {}
    if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; };
  apply(); addEventListener('titan-theme', apply); addEventListener('storage', apply); // storage: changed in another tab
})();
