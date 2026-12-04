// Runs in the head before styles paint: no flash of the wrong saved theme.
(() => {
  const root = document.documentElement;
  let preference = root.dataset.defaultTheme === 'dark' ? 'dark' : 'light';
  if (root.dataset.themeLocked === undefined) {
    try {
      const savedPreference = localStorage.getItem('sjm-theme');
      if (savedPreference === 'dark' || savedPreference === 'light') preference = savedPreference;
    } catch {
      // Storage may be blocked; the toggle still works for this page.
    }
  }
  root.dataset.themePreference = preference;
  root.classList.toggle('site-theme-dark', preference === 'dark' || root.classList.contains('journal-theme-cyberpunk'));
})();
