// ===== Admin Panel — Full CRUD + AI Generator =====

// ======================================================
//  🔐 ADMIN GATE — password lock for the whole panel.
//  On success the server gives a 12h token; we attach it
//  to every API request automatically (fetch is patched),
//  so no other code in this file needed changes.
// ======================================================
(function adminGate() {
  let token = sessionStorage.getItem('adminToken') || '';
  const rawFetch = window.fetch.bind(window);

  // every fetch from this page carries the admin token
  window.fetch = (url, opts = {}) => {
    opts = opts || {};
    opts.headers = Object.assign({}, opts.headers || {}, token ? { 'x-admin-token': token } : {});
    return rawFetch(url, opts);
  };

  function showGate(msg) {
    if (document.getElementById('adminGate')) {
      document.getElementById('gateMsg').innerText = msg || '';
      return;
    }
    const ov = document.createElement('div');
    ov.id = 'adminGate';
    ov.style.cssText = 'position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;background:rgba(12,8,32,0.88);-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px)';
    ov.innerHTML = `
      <div style="background:rgba(38,30,74,0.92);border:1px solid rgba(255,255,255,0.25);border-radius:24px;padding:38px 30px;max-width:380px;width:92%;text-align:center;color:#f4f2ff;box-shadow:0 24px 70px rgba(0,0,0,0.5)">
        <i class="fas fa-lock" style="font-size:2.6rem;color:#a78bfa;filter:drop-shadow(0 0 18px rgba(167,139,250,0.7))"></i>
        <h2 style="margin:14px 0 6px;font-size:1.4rem">Admin Access</h2>
        <p style="color:rgba(244,242,255,0.65);font-size:0.9rem;margin-bottom:16px">Enter the admin password to unlock the panel</p>
        <p id="gateMsg" style="color:#fca5a5;min-height:20px;font-size:0.88rem;margin-bottom:8px"></p>
        <input id="gatePass" type="password" class="form-input" placeholder="Admin password" style="margin-bottom:14px" autocomplete="current-password">
        <button id="gateBtn" class="btn btn-primary" style="width:100%;justify-content:center"><i class="fas fa-unlock"></i> Unlock</button>
      </div>`;
    document.body.appendChild(ov);
    document.getElementById('gateMsg').innerText = msg || '';

    const tryLogin = () => {
      const pass = document.getElementById('gatePass').value;
      if (!pass) return;
      rawFetch('/api/admin/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: pass })
      }).then(r => r.json()).then(d => {
        if (d.success) {
          token = d.token;
          sessionStorage.setItem('adminToken', token);
          ov.remove();
        } else {
          document.getElementById('gateMsg').innerText = d.message || 'Wrong password';
          document.getElementById('gatePass').value = '';
        }
      }).catch(() => { document.getElementById('gateMsg').innerText = 'Network error — is the server running?'; });
    };
    document.getElementById('gateBtn').onclick = tryLogin;
    document.getElementById('gatePass').addEventListener('keydown', e => { if (e.key === 'Enter') tryLogin(); });
    setTimeout(() => document.getElementById('gatePass').focus(), 100);
  }

  // quietly verify any saved token; if invalid/expired, lock the panel
  rawFetch('/api/_admin/users', { headers: token ? { 'x-admin-token': token } : {} })
    .then(r => { if (r.status === 401) { sessionStorage.removeItem('adminToken'); token = ''; showGate(''); } })
    .catch(() => showGate('Could not reach the server'));
})();

const $ = id => document.getElementById(id);
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

// ---------------- 🤖 AI QUESTION GENERATOR ----------------
$('aiGenerateBtn').addEventListener('click', () => {
  const topic = $('aiTopic').value.trim();
  const language = $('aiLang').value.trim() || 'English';
  const count = Number($('aiCount').value);
  const difficulty = $('aiDifficulty').value;

  const btn = $('aiGenerateBtn');
  btn.disabled = true;
  btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Generating... (may take 10-30s)';
  $('aiResult').innerHTML = '';

  fetch('/api/admin/ai-generate', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ topic, language, count, difficulty })
  }).then(r => r.json()).then(d => {
    btn.disabled = false;
    btn.innerHTML = '<i class="fas fa-wand-magic-sparkles"></i> Generate with AI';
    if (!d.success) {
      alert(d.message || 'Generation failed');
      return;
    }
    let html = `<div><strong><i class="fas fa-check-circle" style="color:#34d399"></i> Done!</strong>
      <br><small>AI generated: ${d.generated} · valid: ${d.valid} · saved to bank: <strong>${d.inserted}</strong>
      ${d.skippedDuplicates ? ` · skipped duplicates: ${d.skippedDuplicates}` : ''}</small></div>`;
    (d.questions || []).forEach((q, i) => {
      html += `<div><small>${i + 1}. ${esc(q)}</small></div>`;
    });
    $('aiResult').innerHTML = html;
    alert(`${d.inserted} new questions saved to the question bank!`, 'success', 'AI Generation Complete');
    if (allQuestions.length) loadQuestions(); // refresh manage list if open
  }).catch(err => {
    btn.disabled = false;
    btn.innerHTML = '<i class="fas fa-wand-magic-sparkles"></i> Generate with AI';
    alert('Network error: ' + err.message);
  });
});

// ---------------- 🔧 AI FIX / UPDATE existing questions ----------------
$('aiFixBtn').addEventListener('click', async () => {
  const lang = $('fixLang').value.trim() || 'English';
  const ok = await customConfirm(
    `AI will rewrite and translate EVERY question in the bank into ${lang}, fixing options and answers. This updates the database directly (IDs are kept). Continue?`,
    'question', 'AI Fix All Questions'
  );
  if (!ok) return;

  const btn = $('aiFixBtn');
  btn.disabled = true;
  $('fixResult').innerHTML = '';

  // get all question ids from the bank
  let ids = [];
  try {
    const bank = await fetch('/api/recent').then(r => r.json());
    ids = bank.map(q => q.id);
  } catch (e) {
    btn.disabled = false;
    btn.innerHTML = '<i class="fas fa-screwdriver-wrench"></i> Fix All Questions with AI';
    return alert('Failed to load the question bank');
  }
  if (!ids.length) {
    btn.disabled = false;
    btn.innerHTML = '<i class="fas fa-screwdriver-wrench"></i> Fix All Questions with AI';
    return alert('The question bank is empty.');
  }

  let fixed = 0, failedBatches = 0;
  const BATCH = 15;
  for (let i = 0; i < ids.length; i += BATCH) {
    btn.innerHTML = `<i class="fas fa-spinner fa-spin"></i> Fixing ${Math.min(i + BATCH, ids.length)}/${ids.length}...`;
    try {
      const d = await fetch('/api/admin/ai-fix', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: ids.slice(i, i + BATCH), targetLanguage: lang })
      }).then(r => r.json());
      if (d.success) fixed += d.fixed;
      else failedBatches++;
    } catch (e) { failedBatches++; }
  }

  btn.disabled = false;
  btn.innerHTML = '<i class="fas fa-screwdriver-wrench"></i> Fix All Questions with AI';
  $('fixResult').innerHTML = `<div><strong><i class="fas fa-check-circle" style="color:#34d399"></i> Done!</strong>
    <br><small>${fixed}/${ids.length} questions fixed & translated to ${lang}${failedBatches ? ` · ${failedBatches} batch(es) failed — run again to retry them` : ''}</small></div>`;
  alert(`${fixed} questions updated to ${lang}!`, 'success', 'AI Fix Complete');
  if (allQuestions.length) loadQuestions(); // refresh manage list if open
});

// ---------------- ADD question (manual) ----------------
$('addRecentBtn').addEventListener('click', () => {
  const q = $('rq').value;
  const options = [$('ro1').value, $('ro2').value, $('ro3').value, $('ro4').value];
  const answer = $('ra').value;
  const topic = $('rtopic').value;
  const language = $('rlang').value;
  if (!q || !answer) return alert('Question and answer are required');
  fetch('/api/admin/add', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'recent', item: { question: q, options, answer, topic, language } })
  }).then(r => r.json()).then(d => {
    if (d.success) {
      alert('Question added');
      ['rq','ro1','ro2','ro3','ro4','ra','rtopic','rlang'].forEach(id => $(id).value = '');
      if (allQuestions.length) loadQuestions();
    }
  });
});

// ---------------- MANAGE questions ----------------
let allQuestions = [];

$('loadQuestionsBtn').addEventListener('click', loadQuestions);
$('qSearch').addEventListener('input', renderQuestions);

function loadQuestions() {
  fetch('/api/recent').then(r => r.json()).then(list => {
    allQuestions = list;
    renderQuestions();
  });
}

function renderQuestions() {
  const term = $('qSearch').value.trim().toLowerCase();
  const el = $('questionsList');
  el.innerHTML = '';
  let shown = 0;
  allQuestions.forEach((q, index) => {
    if (term && !q.question.toLowerCase().includes(term)) return;
    shown++;
    const div = document.createElement('div');
    div.dataset.index = index;
    div.innerHTML = questionRowHtml(q, index);
    el.appendChild(div);
  });
  if (!shown) el.innerHTML = '<div>No questions found.</div>';
}

function questionRowHtml(q, index) {
  return `
    <div class="user-info">
      <div style="flex:1">
        <strong>#${q.id} ${esc(q.question)}</strong>
        <br><small>Answer: ${esc(q.answer)}
          ${q.topic ? ` · Topic: ${esc(q.topic)}` : ''}
          ${q.language ? ` · Lang: ${esc(q.language)}` : ''}</small>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn btn-primary btn-small" onclick="editQuestion(${index})"><i class="fas fa-edit"></i> Edit</button>
        <button class="btn btn-secondary btn-small" onclick="deleteQuestion(${index})"><i class="fas fa-trash"></i> Delete</button>
      </div>
    </div>`;
}

window.editQuestion = function (index) {
  const q = allQuestions[index];
  const row = document.querySelector(`#questionsList div[data-index="${index}"]`);
  const opts = q.options || [];
  row.innerHTML = `
    <div class="form-group"><input class="form-input" id="eq_q" value="${esc(q.question)}"></div>
    <div class="form-row">
      <input class="form-input" id="eq_o1" value="${esc(opts[0] || '')}" placeholder="Option 1">
      <input class="form-input" id="eq_o2" value="${esc(opts[1] || '')}" placeholder="Option 2">
    </div>
    <div class="form-row">
      <input class="form-input" id="eq_o3" value="${esc(opts[2] || '')}" placeholder="Option 3">
      <input class="form-input" id="eq_o4" value="${esc(opts[3] || '')}" placeholder="Option 4">
    </div>
    <div class="form-group"><input class="form-input" id="eq_a" value="${esc(q.answer)}" placeholder="Correct answer"></div>
    <div class="form-row">
      <input class="form-input" id="eq_t" value="${esc(q.topic || '')}" placeholder="Topic">
      <input class="form-input" id="eq_l" value="${esc(q.language || '')}" placeholder="Language">
    </div>
    <div style="display:flex;gap:10px;flex-wrap:wrap">
      <button class="btn btn-primary btn-small" onclick="saveQuestion(${index})"><i class="fas fa-save"></i> Save</button>
      <button class="btn btn-secondary btn-small" onclick="renderQuestions()"><i class="fas fa-times"></i> Cancel</button>
    </div>`;
};

window.saveQuestion = function (index) {
  const item = {
    question: $('eq_q').value.trim(),
    options: [$('eq_o1').value, $('eq_o2').value, $('eq_o3').value, $('eq_o4').value].map(v => v.trim()),
    answer: $('eq_a').value.trim(),
    topic: $('eq_t').value.trim(),
    language: $('eq_l').value.trim()
  };
  if (!item.question || !item.answer) return alert('Question and answer are required');
  fetch('/api/admin/update', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'recent', index, item })
  }).then(r => r.json()).then(d => {
    if (d.success) { alert('Question updated successfully'); loadQuestions(); }
    else alert(d.message || 'Update failed');
  });
};

window.deleteQuestion = function (index) {
  customConfirm(`Delete question #${allQuestions[index].id}?`).then(ok => {
    if (!ok) return;
    fetch('/api/admin/delete', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'recent', index })
    }).then(r => r.json()).then(d => {
      if (d.success) { alert('Question deleted successfully'); loadQuestions(); }
      else alert(d.message || 'Delete failed');
    });
  });
};

// ---------------- ADD weekly ----------------
$('addWeeklyBtn').addEventListener('click', () => {
  const week = $('wdate').value;
  const q = $('wq').value;
  const options = [$('wo1').value, $('wo2').value, $('wo3').value, $('wo4').value];
  const answer = $('wa').value;
  if (!week || !q || !answer) return alert('Please fill in all fields');
  const item = { week, questions: [{ id: 'w' + Date.now(), question: q, options, answer }] };
  fetch('/api/admin/add', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'weekly', item })
  }).then(r => r.json()).then(d => {
    if (d.success) {
      alert('Weekly question added');
      ['wq','wo1','wo2','wo3','wo4','wa'].forEach(id => $(id).value = '');
      if (weeklyData.length) loadWeekly();
    }
  });
});

// ---------------- MANAGE weekly ----------------
let weeklyData = [];
$('loadWeeklyBtn').addEventListener('click', loadWeekly);

function loadWeekly() {
  fetch('/api/weekly').then(r => r.json()).then(data => {
    weeklyData = data;
    const el = $('weeklyList');
    el.innerHTML = '';
    if (!data.length) { el.innerHTML = '<div>No weekly exams found.</div>'; return; }
    data.forEach((w, wi) => {
      const div = document.createElement('div');
      let qHtml = '';
      (w.questions || []).forEach((q, qi) => {
        qHtml += `
          <div style="margin:8px 0;padding:10px;background:rgba(255,255,255,0.06);border-radius:10px;display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap">
            <span>${qi + 1}. ${esc(q.question)} <small>(Answer: ${esc(q.answer)})</small></span>
            <button class="btn btn-secondary btn-small" onclick="deleteWeeklyQ(${wi},${qi})"><i class="fas fa-trash"></i></button>
          </div>`;
      });
      div.innerHTML = `
        <div class="user-info">
          <strong><i class="fas fa-calendar"></i> ${esc(w.week)} — ${w.questions.length} question(s)</strong>
          <button class="btn btn-secondary btn-small" onclick="deleteWeeklyExam(${wi})"><i class="fas fa-trash"></i> Delete Entire Exam</button>
        </div>
        ${qHtml}`;
      el.appendChild(div);
    });
  });
}

window.deleteWeeklyExam = function (wi) {
  customConfirm(`Delete the entire exam for ${weeklyData[wi].week}?`).then(ok => {
    if (!ok) return;
    fetch('/api/admin/delete', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'weekly', index: wi })
    }).then(r => r.json()).then(d => { if (d.success) { alert('Exam deleted successfully'); loadWeekly(); } });
  });
};

window.deleteWeeklyQ = function (wi, qi) {
  customConfirm('Delete this question?').then(ok => {
    if (!ok) return;
    fetch('/api/admin/delete', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'weekly', index: wi, subIndex: qi })
    }).then(r => r.json()).then(d => { if (d.success) { alert('Question deleted successfully'); loadWeekly(); } });
  });
};

// ---------------- USERS ----------------
let allUsers = [];
$('loadUsers').addEventListener('click', loadUsersFromData);

function loadUsersFromData() {
  fetch('/api/_admin/users').then(r => r.json()).then(d => {
    allUsers = d.users || [];
    const el = $('usersList');
    el.innerHTML = '';
    allUsers.forEach((u, i) => {
      const div = document.createElement('div');
      div.dataset.uindex = i;
      div.innerHTML = userRowHtml(u, i);
      el.appendChild(div);
    });
  });
}

function userRowHtml(u, i) {
  return `
    <div class="user-info">
      <div>
        <strong><i class="fas fa-user"></i> ${esc(u.username)}</strong>
        ${u.email ? `<br><small><i class="fas fa-envelope"></i> ${esc(u.email)}</small>` : ''}
        <br><span class="stars-info"><i class="fas fa-star"></i> ${u.stars || 0} stars</span>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button onclick="addStar('${esc(u.username)}')" class="btn btn-secondary btn-small"><i class="fas fa-plus"></i> +1 Star</button>
        <button onclick="editUser(${i})" class="btn btn-primary btn-small"><i class="fas fa-edit"></i> Edit</button>
        <button onclick="deleteUser('${esc(u.username)}')" class="btn btn-secondary btn-small"><i class="fas fa-trash"></i> Delete</button>
      </div>
    </div>`;
}

window.addStar = function (username) {
  fetch('/api/user/addStar', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, stars: 1 })
  }).then(r => r.json()).then(d => {
    if (d.success) { alert('Added 1 star. New total: ' + d.stars); loadUsersFromData(); }
  });
};

window.editUser = function (i) {
  const u = allUsers[i];
  const row = document.querySelector(`#usersList div[data-uindex="${i}"]`);
  row.innerHTML = `
    <strong><i class="fas fa-user"></i> ${esc(u.username)}</strong>
    <div class="form-row" style="margin-top:10px">
      <input class="form-input" id="eu_email" value="${esc(u.email || '')}" placeholder="Email">
      <input class="form-input" id="eu_stars" type="number" min="0" value="${u.stars || 0}" placeholder="Stars">
    </div>
    <div class="form-group">
      <input class="form-input" id="eu_pass" type="text" placeholder="New password (leave blank to keep the old one)">
    </div>
    <div style="display:flex;gap:10px;flex-wrap:wrap">
      <button class="btn btn-primary btn-small" onclick="saveUser('${esc(u.username)}')"><i class="fas fa-save"></i> Save</button>
      <button class="btn btn-secondary btn-small" onclick="loadUsersFromData()"><i class="fas fa-times"></i> Cancel</button>
    </div>`;
};

window.saveUser = function (username) {
  fetch('/api/admin/user/update', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      username,
      email: $('eu_email').value,
      stars: $('eu_stars').value,
      password: $('eu_pass').value
    })
  }).then(r => r.json()).then(d => {
    if (d.success) { alert('User updated successfully'); loadUsersFromData(); }
    else alert(d.message || 'Update failed');
  });
};

window.deleteUser = function (username) {
  customConfirm(`Delete user "${username}"? (Their pending/active games will also be removed)`).then(ok => {
    if (!ok) return;
    fetch('/api/admin/user/delete', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username })
    }).then(r => r.json()).then(d => {
      if (d.success) { alert('User deleted successfully'); loadUsersFromData(); }
      else alert(d.message || 'Delete failed');
    });
  });
};

// ---------------- GAMES ----------------
$('loadGamesBtn').addEventListener('click', loadGames);

function loadGames() {
  fetch('/api/admin/games').then(r => r.json()).then(d => {
    const el = $('gamesList');
    el.innerHTML = '';
    const games = d.games || [];
    if (!games.length) { el.innerHTML = '<div>No games found.</div>'; return; }
    games.forEach(g => {
      const div = document.createElement('div');
      const result = g.result
        ? (g.result.draw ? 'Draw' : `Champion: ${esc(g.result.champion)} (${g.result.championPoints} vs ${g.result.runnerUpPoints})`)
        : '—';
      div.innerHTML = `
        <div class="user-info">
          <div>
            <strong><i class="fas fa-khanda"></i> ${esc(g.challenger.username)} vs ${esc(g.opponent.username)}</strong>
            <br><small>Status: ${esc(g.status)} · ${g.settings.questionCount} questions · ${g.settings.timePerQuestion}s · ${new Date(g.createdAt).toLocaleString()}</small>
            <br><small>Result: ${result}</small>
          </div>
          <button class="btn btn-secondary btn-small" onclick="deleteGame('${esc(g.id)}')"><i class="fas fa-trash"></i> Delete</button>
        </div>`;
      el.appendChild(div);
    });
  });
}

window.deleteGame = function (gameId) {
  customConfirm('Delete this game?').then(ok => {
    if (!ok) return;
    fetch('/api/admin/game/delete', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameId })
    }).then(r => r.json()).then(d => {
      if (d.success) { alert('Game deleted successfully'); loadGames(); }
      else alert(d.message || 'Delete failed');
    });
  });
};

// ---------------- LEADERBOARD ----------------
$('loadLbBtn').addEventListener('click', loadLb);

function loadLb() {
  fetch('/api/leaderboard').then(r => r.json()).then(d => {
    const el = $('lbList');
    el.innerHTML = '';
    const entries = d.recentGames || [];
    if (!entries.length) { el.innerHTML = '<div>Leaderboard is empty.</div>'; return; }
    entries.forEach(e => {
      const [p1, p2] = e.players;
      const div = document.createElement('div');
      div.innerHTML = `
        <div class="user-info">
          <div>
            <strong><i class="fas fa-trophy" style="color:#fbbf24"></i> ${e.draw ? 'Draw' : esc(e.champion)}</strong>
            <br><small>${esc(p1.username)}: ${p1.points} pts (${p1.correct}/${p1.total}) · ${esc(p2.username)}: ${p2.points} pts (${p2.correct}/${p2.total})</small>
            <br><small>${new Date(e.date).toLocaleString()}</small>
          </div>
          <button class="btn btn-secondary btn-small" onclick="deleteLb('${esc(e.id)}')"><i class="fas fa-trash"></i> Delete</button>
        </div>`;
      el.appendChild(div);
    });
  });
}

window.deleteLb = function (id) {
  customConfirm('Delete this leaderboard entry?').then(ok => {
    if (!ok) return;
    fetch('/api/admin/leaderboard/delete', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id })
    }).then(r => r.json()).then(d => {
      if (d.success) { alert('Entry deleted successfully'); loadLb(); }
      else alert(d.message || 'Delete failed');
    });
  });
};

// ---------------- Visitor stats ----------------
function loadVisitors() {
  fetch("/api/visitor-stats")
    .then(res => res.json())
    .then(data => {
      $("visitorCount").innerText = "Total Visitors: " + data.total + " | Today: " + data.today;
    })
    .catch(() => { $("visitorCount").innerText = "Error loading visitors"; });
}
loadVisitors();