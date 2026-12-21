(() => {
  const key = window.ARTVERSE_PAGE;
  const data = window.ARTVERSE_PUBLIC_DATA?.[key];
  const root = document.getElementById('publicPage');

  if (!data || !root) {
    root.innerHTML = '<section class="av-section"><div class="av-container"><h1>Page unavailable</h1></div></section>';
    return;
  }

  const cards = data.cards.map((card) => `
    <article class="av-card">
      <div class="av-card-icon">${card[0]}</div>
      <h3>${card[1]}</h3>
      <p>${card[2]}</p>
      ${card[3] ? `<a href="${card[3]}">Explore division →</a>` : ''}
    </article>
  `).join('');

  root.innerHTML = `
    <section class="av-page-hero">
      <div class="av-container av-hero-content">
        <div class="av-breadcrumb"><a href="/">Home</a> / ${data.title}</div>
        <div class="av-kicker">${data.kicker}</div>
        <h1>${data.title.split(' ').slice(0,2).join(' ')}
          <span class="av-gradient">${data.title.split(' ').slice(2).join(' ')}</span>
        </h1>
        <p>${data.intro}</p>
        <div class="av-hero-actions">
          <a class="av-btn av-btn-light" href="/explore.html">Explore the ecosystem →</a>
          <a class="av-btn av-btn-primary" href="/customer/">Join ARTVERSE</a>
        </div>
      </div>
    </section>

    <section class="av-section">
      <div class="av-container">
        <div class="av-section-heading">
          <small>Discover ARTVERSE</small>
          <h2>${data.heading}</h2>
          <p>${data.description}</p>
        </div>
        <div class="av-grid">${cards}</div>
      </div>
    </section>

    <section class="av-section av-section-white">
      <div class="av-container">
        <div class="av-cta">
          <div class="av-kicker">ARTVERSE GLOBAL</div>
          <h2>Where imagination becomes creation.</h2>
          <p>Explore a connected ecosystem for creative work, learning, collaboration and innovation.</p>
          <a class="av-btn av-btn-light" href="/explore.html">Discover all divisions →</a>
        </div>
      </div>
    </section>
  `;
})();
