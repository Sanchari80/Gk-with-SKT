// ===== Admin Panel — Full CRUD =====
const $ = id => document.getElementById(id);
function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

// ---------------- ADD recent question ----------------
$('addRecentBtn').addEventListener('click', () => {
  const q = $('rq').value;
  const options = [$('ro1').value, $('ro2').value, $('ro3').value, $('ro4').value];
  const answer = $('ra').value;
  const topic = $('rtopic').value;
  const language = $('rlang').value;
  if (!q || !answer) return alert('প্রশ্ন ও উত্তর দরকার');
  fetch('/api/admin/add', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'recent', item: { question: q, options, answer, topic, language } })
  }).then(r => r.json()).then(d => {
    if (d.success) {
      alert('Recent question added');
      ['rq','ro1','ro2','ro3','ro4','ra','rtopic','rlang'].forEach(id => $(id).value = '');
      if (allQuestions.length) loadQuestions(); // refresh list if open
    }
  });
});

// ---------------- MANAGE recent questions (Read/Update/Delete) ----------------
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
  if (!shown) el.innerHTML = '<div>কোনো প্রশ্ন পাওয়া যায়নি।</div>';
}

function questionRowHtml(q, index) {
  return `
    <div class="user-info">
      <div style="flex:1">
        <strong>#${q.id} ${esc(q.question)}</strong>
        <br><small>উত্তর: ${esc(q.answer)}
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
      <input class="form-input" id="eq_o1" value="${esc(opts[0] || '')}" placeholder="অপশন 1">
      <input class="form-input" id="eq_o2" value="${esc(opts[1] || '')}" placeholder="অপশন 2">
    </div>
    <div class="form-row">
      <input class="form-input" id="eq_o3" value="${esc(opts[2] || '')}" placeholder="অপশন 3">
      <input class="form-input" id="eq_o4" value="${esc(opts[3] || '')}" placeholder="অপশন 4">
    </div>
    <div class="form-group"><input class="form-input" id="eq_a" value="${esc(q.answer)}" placeholder="সঠিক উত্তর"></div>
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
  if (!item.question || !item.answer) return alert('প্রশ্ন ও উত্তর দরকার');
  fetch('/api/admin/update', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'recent', index, item })
  }).then(r => r.json()).then(d => {
    if (d.success) { alert('Question updated successfully'); loadQuestions(); }
    else alert(d.message || 'Update failed');
  });
};

window.deleteQuestion = function (index) {
  customConfirm(`প্রশ্ন #${allQuestions[index].id} ডিলিট করবেন?`).then(ok => {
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
  if (!week || !q || !answer) return alert('সব ফিল্ড পূরণ করুন');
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

// ---------------- MANAGE weekly (Read/Delete) ----------------
let weeklyData = [];
$('loadWeeklyBtn').addEventListener('click', loadWeekly);

function loadWeekly() {
  fetch('/api/weekly').then(r => r.json()).then(data => {
    weeklyData = data;
    const el = $('weeklyList');
    el.innerHTML = '';
    if (!data.length) { el.innerHTML = '<div>কোনো weekly exam নেই।</div>'; return; }
    data.forEach((w, wi) => {
      const div = document.createElement('div');
      let qHtml = '';
      (w.questions || []).forEach((q, qi) => {
        qHtml += `
          <div style="margin:8px 0;padding:8px;background:white;border-radius:8px;display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap">
            <span>${qi + 1}. ${esc(q.question)} <small>(উত্তর: ${esc(q.answer)})</small></span>
            <button class="btn btn-secondary btn-small" onclick="deleteWeeklyQ(${wi},${qi})"><i class="fas fa-trash"></i></button>
          </div>`;
      });
      div.innerHTML = `
        <div class="user-info">
          <strong><i class="fas fa-calendar"></i> ${esc(w.week)} — ${w.questions.length}টি প্রশ্ন</strong>
          <button class="btn btn-secondary btn-small" onclick="deleteWeeklyExam(${wi})"><i class="fas fa-trash"></i> পুরো Exam Delete</button>
        </div>
        ${qHtml}`;
      el.appendChild(div);
    });
  });
}

window.deleteWeeklyExam = function (wi) {
  customConfirm(`${weeklyData[wi].week} তারিখের পুরো exam ডিলিট করবেন?`).then(ok => {
    if (!ok) return;
    fetch('/api/admin/delete', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'weekly', index: wi })
    }).then(r => r.json()).then(d => { if (d.success) { alert('Exam deleted successfully'); loadWeekly(); } });
  });
};

window.deleteWeeklyQ = function (wi, qi) {
  customConfirm('এই প্রশ্নটি ডিলিট করবেন?').then(ok => {
    if (!ok) return;
    fetch('/api/admin/delete', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'weekly', index: wi, subIndex: qi })
    }).then(r => r.json()).then(d => { if (d.success) { alert('Question deleted successfully'); loadWeekly(); } });
  });
};

// ---------------- USERS (Read/Update/Delete) ----------------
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
        <br><span class="stars-info"><i class="fas fa-star" style="color: #ffd700;"></i> ${u.stars || 0} stars</span>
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
      <input class="form-input" id="eu_pass" type="text" placeholder="নতুন password (ফাঁকা রাখলে পুরনোটাই থাকবে)">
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
  customConfirm(`"${username}" ইউজারকে ডিলিট করবেন? (তার pending/active গেমও মুছে যাবে)`).then(ok => {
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

// ---------------- GAMES (Read/Delete) ----------------
$('loadGamesBtn').addEventListener('click', loadGames);

function loadGames() {
  fetch('/api/admin/games').then(r => r.json()).then(d => {
    const el = $('gamesList');
    el.innerHTML = '';
    const games = d.games || [];
    if (!games.length) { el.innerHTML = '<div>কোনো গেম নেই।</div>'; return; }
    games.forEach(g => {
      const div = document.createElement('div');
      const result = g.result
        ? (g.result.draw ? 'ড্র' : `চ্যাম্পিয়ন: ${esc(g.result.champion)} (${g.result.championPoints} vs ${g.result.runnerUpPoints})`)
        : '—';
      div.innerHTML = `
        <div class="user-info">
          <div>
            <strong><i class="fas fa-khanda"></i> ${esc(g.challenger.username)} vs ${esc(g.opponent.username)}</strong>
            <br><small>Status: ${esc(g.status)} · ${g.settings.questionCount} প্রশ্ন · ${g.settings.timePerQuestion}s · ${new Date(g.createdAt).toLocaleString()}</small>
            <br><small>ফলাফল: ${result}</small>
          </div>
          <button class="btn btn-secondary btn-small" onclick="deleteGame('${esc(g.id)}')"><i class="fas fa-trash"></i> Delete</button>
        </div>`;
      el.appendChild(div);
    });
  });
}

window.deleteGame = function (gameId) {
  customConfirm('এই গেমটি ডিলিট করবেন?').then(ok => {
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

// ---------------- LEADERBOARD (Read/Delete) ----------------
$('loadLbBtn').addEventListener('click', loadLb);

function loadLb() {
  fetch('/api/leaderboard').then(r => r.json()).then(d => {
    const el = $('lbList');
    el.innerHTML = '';
    const entries = d.recentGames || [];
    if (!entries.length) { el.innerHTML = '<div>Leaderboard খালি।</div>'; return; }
    entries.forEach(e => {
      const [p1, p2] = e.players;
      const div = document.createElement('div');
      div.innerHTML = `
        <div class="user-info">
          <div>
            <strong><i class="fas fa-trophy" style="color:#ffd700"></i> ${e.draw ? 'ড্র' : esc(e.champion)}</strong>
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
  customConfirm('এই leaderboard entry ডিলিট করবেন?').then(ok => {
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
