// The theme and the behaviour of the components of the screen kit. A page puts this script inline in its <head>: the theme attribute
// is set on <html> before the first paint, the listeners are added when the DOM is there.
(function () {
  const D = document;
  const R = D.documentElement;
  const query = new URLSearchParams(location.search).get('theme');
  const system = window.matchMedia('(prefers-color-scheme: dark)');
  const systemTheme = () => (system.matches ? 'dark' : 'light');
  // A theme the reader chose (by the address or by a click) goes with the kept links and no longer follows the system.
  let chosen = query === 'light' || query === 'dark';
  R.setAttribute('data-theme', chosen ? query : systemTheme());

  function ready() {
    const switches = D.querySelectorAll('[data-theme-switch]');
    const current = () => R.getAttribute('data-theme');
    const sync = () => switches.forEach((b) => b.setAttribute('aria-checked', String(current() === 'dark')));
    const keep = () => D.querySelectorAll('a[data-keep]').forEach((a) => {
      const url = new URL(a.getAttribute('href'), location.href);
      url.searchParams.set('theme', current());
      a.href = url.href;
    });
    if (chosen) keep();
    sync();
    switches.forEach((b) => b.addEventListener('click', () => {
      chosen = true;
      R.setAttribute('data-theme', current() === 'dark' ? 'light' : 'dark');
      const url = new URL(location.href);
      url.searchParams.set('theme', current());
      history.replaceState(null, '', url.href);
      keep();
      sync();
    }));
    system.addEventListener('change', () => {
      if (chosen) return;
      R.setAttribute('data-theme', systemTheme());
      sync();
    });

    D.querySelectorAll('.cl-switch[role=switch]').forEach((b) => b.addEventListener('click', () => {
      b.setAttribute('aria-checked', String(b.getAttribute('aria-checked') !== 'true'));
    }));
    D.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', () => {
      const text = D.getElementById(b.getAttribute('data-copy'));
      if (text && navigator.clipboard) navigator.clipboard.writeText(text.innerText).catch(() => {});
      (b.querySelector('.wa-btn__content') || b).textContent = 'Copied';
    }));
    // a quiet line closed by Escape stays closed until the pointer or the focus leaves it
    const quiet = D.querySelectorAll('.cl-qw');
    quiet.forEach((line) => {
      line.addEventListener('mouseleave', () => line.classList.remove('off'));
      line.addEventListener('focusout', () => line.classList.remove('off'));
    });
    D.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') quiet.forEach((line) => line.classList.add('off'));
    });
  }

  if (D.readyState === 'loading') D.addEventListener('DOMContentLoaded', ready);
  else ready();
})();
