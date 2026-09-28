/* Progressive enhancement: all research and biography content is static HTML. */
(() => {
  const root = document.documentElement;
  const toggle = document.querySelector('#themeToggle');
  const syncTheme = () => {
    const dark = root.dataset.theme === 'dark';
    toggle.setAttribute('aria-pressed', String(dark));
    toggle.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
  };
  syncTheme();
  toggle.addEventListener('click', () => {
    const theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    root.dataset.theme = theme;
    try { localStorage.setItem('theme', theme); } catch (_) { /* Storage is optional. */ }
    syncTheme();
  });

  const portrait = document.querySelector('#myImage');
  const images = ['media/profile.jpg', 'media/profile_object.jpeg', 'media/profile_masked.png'];
  let current = 0;
  document.querySelector('.portrait-button').addEventListener('click', () => {
    current = (current + 1) % images.length;
    portrait.src = images[current];
  });
})();
