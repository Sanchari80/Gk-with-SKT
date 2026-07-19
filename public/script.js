// ===================================================
//  script.js — Homepage only
//  (Weekly Test logic now lives in weekly.js / weekly.html)
// ===================================================
(function () {
  'use strict';

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }

  // load the GK question bank into the homepage list
  fetch('/api/recent')
    .then(r => r.json())
    .then(list => {
      const el = document.getElementById('recentList');
      if (!el) return;
      if (!list.length) {
        el.innerHTML = '<div>No questions in the bank yet.</div>';
        return;
      }
      list.forEach((q, i) => {
        const div = document.createElement('div');
        div.innerHTML = `
          <strong>${i + 1}. ${esc(q.question)}</strong>
          <br><small>Answer: ${esc(q.answer)}
            ${q.topic ? ` · <em>${esc(q.topic)}</em>` : ''}
            ${q.language ? ` · <em>${esc(q.language)}</em>` : ''}</small>`;
        el.appendChild(div);
      });
    })
    .catch(err => console.error('Error loading questions:', err));
})();