// ===================================================
//  navbar.js — Reusable navbar for ALL public pages
//  Edit the LINKS array below once → changes everywhere
//  Features: 💧 water-droplet buttons, splash on click,
//  synthesized water-drop sound, 🔍 live player search
//  (type a name → click → straight into their profile)
// ===================================================
(function () {
  'use strict';

  // 🔧 EDIT YOUR NAV LINKS HERE (one place for every page)
  // (the last item — My Profile / Login — is added automatically based on login state)
  const LINKS = [
    { href: '/',                 label: 'Home' },
    { href: '/questions.html',   label: 'GK Questions' },
    { href: '/weekly.html',      label: 'Weekly Test' },
    { href: '/game.html',        label: '🎮 Game Arena' },
    { href: '/leaderboard.html', label: '🏆 Leaderboard' }
  ];

  const BRAND = 'GK with SKT';

  // ---------- inject navbar CSS ----------
  const cssLink = document.createElement('link');
  cssLink.rel = 'stylesheet';
  cssLink.href = document.currentScript.src.replace(/navbar\.js.*$/, 'navbar.css');
  document.head.appendChild(cssLink);

  // ---------- build header HTML (same IDs as before, so mobile-menu.js keeps working) ----------
  // who is logged in? (drives the last nav droplet)
  let me = null;
  try { me = JSON.parse(localStorage.getItem('currentUser') || 'null'); } catch (e) {}

  let linksHtml = LINKS.map(l => {
    const active = isActive(l.href) ? ' class="nav-active"' : '';
    return `<a href="${l.href}"${active}>${l.label}</a>`;
  }).join('\n        ');

  // logged in  -> "👤 username" droplet that opens YOUR OWN profile (stars, photo, everything)
  // logged out -> "Login" droplet that opens the account page
  if (me && me.username) {
    const active = isActive('/profile.html') ? ' class="nav-active"' : '';
    linksHtml += `\n        <a href="/profile.html"${active}><i class="fas fa-user-circle"></i> ${escHtmlEarly(me.username)}</a>`;
  } else {
    const active = isActive('/account.html') ? ' class="nav-active"' : '';
    linksHtml += `\n        <a href="/account.html"${active}><i class="fas fa-right-to-bracket"></i> Login</a>`;
  }

  function escHtmlEarly(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }

  const headerHtml = `
  <header>
    <div class="header-content">
      <h1>${BRAND} <span id="visitorCount" style="font-size: 0.6em; color: var(--text-dim, #ccc); font-weight: normal;"></span></h1>

      <div class="nav-search">
        <i class="fas fa-magnifying-glass nav-search-icon"></i>
        <input id="navSearchInput" class="nav-search-input" placeholder="Search player..." autocomplete="off">
        <div id="navSearchResults" class="nav-search-results hidden"></div>
      </div>

      <button class="mobile-menu-toggle" id="mobileMenuToggle" aria-label="Toggle menu">
        <span></span>
        <span></span>
        <span></span>
      </button>
      <nav id="mainNav">
        ${linksHtml}
      </nav>
    </div>
  </header>`;

  document.body.insertAdjacentHTML('afterbegin', headerHtml);

  function isActive(href) {
    const path = window.location.pathname;
    if (href === '/') return path === '/' || path.endsWith('/index.html');
    if (href.startsWith('/#')) return false;
    return path.endsWith(href.replace('/', ''));
  }

  function escHtml(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }

  // ---------- 💧 water drop sound (Web Audio, no file) ----------
  // ---------- 🔊 click sound — loaded straight from the web ----------
  // (if the URL ever fails to load, the synthesized fallback below plays instead)
  const CLICK_SOUND_URL = 'https://actions.google.com/sounds/v1/cartoon/pop.ogg';
  let clickAudio = null;
  try {
    clickAudio = new Audio(CLICK_SOUND_URL);
    clickAudio.preload = 'auto';
    clickAudio.volume = 0.55;
  } catch (e) { clickAudio = null; }

  function playDropSound() {
    // try the web-hosted sound first
    if (clickAudio) {
      try {
        clickAudio.currentTime = 0;
        const pr = clickAudio.play();
        if (pr && pr.catch) pr.catch(() => synthDropSound());
        return;
      } catch (e) { /* fall through to synth */ }
    }
    synthDropSound();
  }

  // synthesized fallback (no file needed)
  let audioCtx = null;
  function synthDropSound() {
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const t = audioCtx.currentTime;

      // main "plip" — a quick downward pitch sweep
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(950, t);
      osc.frequency.exponentialRampToValueAtTime(260, t + 0.14);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.35, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(t);
      osc.stop(t + 0.25);

      // little "bloop" bounce right after — makes it feel like water
      const osc2 = audioCtx.createOscillator();
      const gain2 = audioCtx.createGain();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(420, t + 0.1);
      osc2.frequency.exponentialRampToValueAtTime(620, t + 0.2);
      gain2.gain.setValueAtTime(0.0001, t + 0.1);
      gain2.gain.exponentialRampToValueAtTime(0.12, t + 0.13);
      gain2.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      osc2.connect(gain2).connect(audioCtx.destination);
      osc2.start(t + 0.1);
      osc2.stop(t + 0.3);
    } catch (e) { /* audio not available — ignore */ }
  }

  // ---------- 💦 splash effect + delayed navigation ----------
  function splash(link, e) {
    const rect = link.getBoundingClientRect();
    const x = (e.clientX || rect.left + rect.width / 2) - rect.left;
    const y = (e.clientY || rect.top + rect.height / 2) - rect.top;

    // expanding ripple ring
    const ring = document.createElement('span');
    ring.className = 'nav-splash';
    ring.style.left = x + 'px';
    ring.style.top = y + 'px';
    link.appendChild(ring);
    setTimeout(() => ring.remove(), 600);

    // tiny droplets flying out
    for (let i = 0; i < 5; i++) {
      const drop = document.createElement('span');
      drop.className = 'nav-droplet';
      drop.style.left = x + 'px';
      drop.style.top = y + 'px';
      const angle = (Math.PI * 2 * i) / 5 + Math.random() * 0.8;
      drop.style.setProperty('--dx', Math.cos(angle) * (18 + Math.random() * 14) + 'px');
      drop.style.setProperty('--dy', Math.sin(angle) * (14 + Math.random() * 12) - 10 + 'px');
      link.appendChild(drop);
      setTimeout(() => drop.remove(), 650);
    }
  }

  document.querySelectorAll('#mainNav a').forEach(link => {
    link.addEventListener('click', function (e) {
      e.preventDefault();
      playDropSound();
      splash(link, e);
      const href = link.getAttribute('href');
      // let the splash + plip play, then navigate
      setTimeout(() => { window.location.href = href; }, 200);
    });
  });

  // ===================================================
  //  🔍 LIVE PLAYER SEARCH → straight into profiles
  // ===================================================
  const searchInput = document.getElementById('navSearchInput');
  const resultsBox = document.getElementById('navSearchResults');
  let searchTimer = null;
  let firstResult = null;

  function goToProfile(username) {
    playDropSound();
    setTimeout(() => {
      window.location.href = '/profile.html?user=' + encodeURIComponent(username);
    }, 180);
  }

  function renderResults(users) {
    resultsBox.innerHTML = '';
    firstResult = null;
    if (!users.length) {
      resultsBox.innerHTML = '<div class="nav-search-empty"><i class="fas fa-user-slash"></i> No player found</div>';
      resultsBox.classList.remove('hidden');
      return;
    }
    firstResult = users[0].username;
    users.slice(0, 8).forEach(u => {
      const item = document.createElement('div');
      item.className = 'nav-search-item';
      item.innerHTML = `
        <i class="fas ${u.role === 'admin' ? 'fa-user-shield' : 'fa-user-circle'}"></i>
        <span class="nav-search-name">${escHtml(u.username)}</span>
        ${u.role === 'admin' ? '<span class="nav-admin-badge">ADMIN</span>' : ''}
        <span class="nav-search-stars">⭐ ${u.stars}</span>`;
      // mousedown fires before the input's blur, so the click always lands
      item.addEventListener('mousedown', e => {
        e.preventDefault();
        goToProfile(u.username);
      });
      resultsBox.appendChild(item);
    });
    resultsBox.classList.remove('hidden');
  }

  function doSearch(q) {
    fetch('/api/users/search?q=' + encodeURIComponent(q))
      .then(r => r.json())
      .then(d => renderResults(d.users || []))
      .catch(() => renderResults([]));
  }

  searchInput.addEventListener('input', () => {
    const q = searchInput.value.trim();
    clearTimeout(searchTimer);
    if (!q) { resultsBox.classList.add('hidden'); firstResult = null; return; }
    searchTimer = setTimeout(() => doSearch(q), 250);
  });

  // Enter → go straight to the first matching player's profile
  searchInput.addEventListener('keydown', e => {
    if (e.key === 'Enter' && firstResult) {
      goToProfile(firstResult);
    } else if (e.key === 'Escape') {
      resultsBox.classList.add('hidden');
      searchInput.blur();
    }
  });

  // hide dropdown when clicking anywhere else
  document.addEventListener('click', e => {
    if (!e.target.closest('.nav-search')) resultsBox.classList.add('hidden');
  });
  searchInput.addEventListener('focus', () => {
    if (searchInput.value.trim()) doSearch(searchInput.value.trim());
  });
})();