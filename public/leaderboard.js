// ===================================================
//  leaderboard.js — Global Leaderboard
//  Section 1: worldwide game champions, searchable by
//             player name / city / country
//  Section 2: global weekly exam results per week,
//             with stars earned + profile stars
// ===================================================
(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }
  function profileLink(name) {
    return `<a href="/profile.html?user=${encodeURIComponent(name)}">${esc(name)}</a>`;
  }
  function locBadge(loc) {
    return loc ? `<span class="glb-loc"><i class="fas fa-location-dot"></i> ${esc(loc)}</span>` : '';
  }

  // =====================================================
  //  SECTION 1 — GLOBAL GAMES
  // =====================================================
  let gameTimer = null;

  function loadGames(q) {
    fetch('/api/global/games?q=' + encodeURIComponent(q || ''))
      .then(r => r.json())
      .then(d => renderGames(d.games || []))
      .catch(() => renderGames([]));
  }

  function renderGames(games) {
    const el = $('gamesList');
    el.innerHTML = '';
    if (!games.length) {
      el.innerHTML = '<div class="empty-note"><i class="fas fa-earth-asia"></i> No games found for this search.</div>';
      return;
    }
    games.forEach(g => {
      const [p1, p2] = g.players;
      const div = document.createElement('div');
      div.className = 'glb-row';
      div.innerHTML = `
        <div>
          ${g.draw
            ? `<strong><i class="fas fa-handshake"></i> Draw</strong> — ${profileLink(p1.username)}${locBadge(p1.location)} & ${profileLink(p2.username)}${locBadge(p2.location)}`
            : `<strong><i class="fas fa-trophy" style="color:#fbbf24"></i> ${profileLink(g.champion)}</strong>${locBadge(g.championLocation)} defeated ${profileLink(g.runnerUp)}`}
        </div>
        <small>${esc(p1.username)}: ${p1.points} pts (${p1.correct}/${p1.total})${p1.location ? ' · ' + esc(p1.location) : ''}
          &nbsp;·&nbsp; ${esc(p2.username)}: ${p2.points} pts (${p2.correct}/${p2.total})${p2.location ? ' · ' + esc(p2.location) : ''}</small>
        <small>${g.settings ? g.settings.questionCount + ' questions · ' : ''}${new Date(g.date).toLocaleString()}</small>`;
      el.appendChild(div);
    });
  }

  $('gameSearch').addEventListener('input', () => {
    clearTimeout(gameTimer);
    gameTimer = setTimeout(() => loadGames($('gameSearch').value.trim()), 300);
  });

  // =====================================================
  //  SECTION 2 — GLOBAL WEEKLY EXAMS
  // =====================================================
  let weeklyTimer = null;
  let weeksLoaded = false;

  function loadWeekly() {
    const week = $('weekFilter').value;
    const q = $('weeklySearch').value.trim();
    fetch(`/api/global/weekly?week=${encodeURIComponent(week)}&q=${encodeURIComponent(q)}`)
      .then(r => r.json())
      .then(d => {
        // fill the week dropdown once
        if (!weeksLoaded && Array.isArray(d.weeks)) {
          d.weeks.forEach(w => {
            const opt = document.createElement('option');
            opt.value = w;
            opt.textContent = w;
            $('weekFilter').appendChild(opt);
          });
          weeksLoaded = true;
        }
        renderWeekly(d.rows || []);
      })
      .catch(() => renderWeekly([]));
  }

  function renderWeekly(rows) {
    const el = $('weeklyList');
    el.innerHTML = '';
    if (!rows.length) {
      el.innerHTML = '<div class="empty-note"><i class="fas fa-clipboard"></i> No weekly results found.</div>';
      return;
    }
    rows.forEach((r, i) => {
      const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`;
      const div = document.createElement('div');
      div.className = 'wk-row' + (i === 0 ? ' top' : '');
      div.innerHTML = `
        <span class="wk-rank">${medal}</span>
        <span class="wk-name">${profileLink(r.username)}${locBadge(r.location)}</span>
        <span class="wk-stat"><i class="fas fa-calendar-week"></i> ${esc(r.weekKey)}</span>
        <span class="wk-stat"><i class="fas fa-bolt"></i> ${r.score} pts</span>
        <span class="wk-stat"><i class="fas fa-check"></i> ${r.correct}/${r.total}</span>
        <span class="wk-stat wk-stars"><i class="fas fa-star"></i> +${r.starsEarned} that week</span>
        <span class="wk-stat wk-stars"><i class="fas fa-user-astronaut"></i> ${r.profileStars} total</span>
        ${r.topic ? `<span class="wk-stat"><i class="fas fa-tag"></i> ${esc(r.topic)}</span>` : ''}`;
      el.appendChild(div);
    });
  }

  $('weeklySearch').addEventListener('input', () => {
    clearTimeout(weeklyTimer);
    weeklyTimer = setTimeout(loadWeekly, 300);
  });
  $('weekFilter').addEventListener('change', loadWeekly);

  // initial load
  loadGames('');
  loadWeekly();
})();