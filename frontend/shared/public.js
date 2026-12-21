(() => {
  const links = [
    ['Home','/'],
    ['Explore','/explore.html'],
    ['About','/about.html'],
    ['Gallery','/gallery.html'],
    ['Academy','/academy.html'],
    ['Market','/market.html'],
    ['Contact','/contact.html']
  ];

  const current = location.pathname;
  const nav = document.querySelector('.av-nav');

  if (nav) {
    nav.innerHTML = `
      <a class="av-brand" href="/">
        <span class="av-mark">A</span>
        <span>ARTVERSE <em>GLOBAL</em></span>
      </a>
      <div class="av-links" id="avLinks">
        ${links.map(([name,url]) =>
          `<a href="${url}" class="${current === url ? 'active' : ''}">${name}</a>`
        ).join('')}
      </div>
      <div class="av-nav-actions">
        <a class="av-btn av-btn-outline" href="/customer/">Sign in</a>
        <a class="av-btn av-btn-primary" href="/customer/">Join ARTVERSE</a>
      </div>
      <button class="av-menu" id="avMenu" aria-label="Open navigation">☰</button>
    `;

    document.getElementById('avMenu')?.addEventListener('click', () => {
      document.getElementById('avLinks')?.classList.toggle('open');
    });
  }

  const footer = document.querySelector('.av-footer');
  if (footer) {
    footer.innerHTML = `
      <div class="av-container av-footer-inner">
        <a class="av-brand" href="/">
          <span class="av-mark">A</span>
          <span>ARTVERSE <em>GLOBAL</em></span>
        </a>
        <div class="av-footer-links">
          <a href="/about.html">About</a>
          <a href="/explore.html">Explore</a>
          <a href="/contact.html">Contact</a>
          <a href="/customer/">Sign in</a>
        </div>
        <p>© ${new Date().getFullYear()} ARTVERSE GLOBAL. Where imagination becomes creation.</p>
      </div>
    `;
  }
})();
