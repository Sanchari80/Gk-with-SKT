// ===== Game Arena client (with AI question generation) =====
let currentUser = null;
let customQuestions = [];       // question list for a challenge being created
let acceptCustomQuestions = []; // question list while accepting a challenge
let acceptingGameId = null;
let acceptingGameCount = null;  // question count of the game being accepted

// playing state
let play = null; // { gameId, questions, timeLimit, index, score, answers, timerInterval, qStart }

function checkLoginStatus() {
  const storedUser = localStorage.getItem('currentUser');
  if (storedUser) {
    try { currentUser = JSON.parse(storedUser); }
    catch (e) { localStorage.removeItem('currentUser'); }
  }
}
checkLoginStatus();

const $ = id => document.getElementById(id);

function init() {
  if (!currentUser) {
    // Not logged in — games require a registered account
    $('loginNotice').classList.remove('hidden');
    $('gameArenaWrap').classList.add('hidden');
    return;
  }
  $('loginNotice').classList.add('hidden');
  $('gameArenaWrap').classList.remove('hidden');
  loadOpponents();
  loadMyGames();
  loadLeaderboard();
}

// ---------- opponents (registered users only) ----------
function loadOpponents() {
  fetch('/api/users/public').then(r => r.json()).then(d => {
    const sel = $('opponentSelect');
    sel.innerHTML = '';
    const others = (d.users || []).filter(u => u.username !== currentUser.username);
    if (!others.length) {
      sel.innerHTML = '<option value="">No opponents available yet</option>';
      return;
    }
    others.forEach(u => {
      const opt = document.createElement('option');
      opt.value = u.username;
      opt.textContent = `${u.username} (⭐ ${u.stars})`;
      sel.appendChild(opt);
    });

    // if arriving from the Search/Profile page (?opponent=name), preselect them
    const wanted = new URLSearchParams(window.location.search).get('opponent');
    if (wanted && others.some(u => u.username === wanted)) {
      sel.value = wanted;
      document.querySelector('.section-card').scrollIntoView({ behavior: 'smooth' });
    }
  });
}

// ---------- question builder (manual + AI) ----------
$('qSource').addEventListener('change', () => {
  $('customBuilder').classList.toggle('hidden', $('qSource').value !== 'custom');
});

// which list are we currently building?
function targetList() {
  return acceptingGameId ? acceptCustomQuestions : customQuestions;
}

// how many questions does the current game need in total?
function currentGameSize() {
  return acceptingGameId ? (acceptingGameCount || 10) : Number($('qCount').value);
}

// 🤖 AI generate — fills the list up to the game's question count automatically.
// Requests are made in batches of 25, so even a 100-question game works in one click.
$('aiGenBtn').addEventListener('click', async () => {
  const topic = $('aiTopic').value.trim();
  const language = $('aiLang').value.trim() || 'English';
  const difficulty = $('aiDifficulty').value;

  const list = targetList();
  const target = currentGameSize();
  let needed = target - list.length;
  if (needed <= 0) {
    return alert(`Your list already has ${list.length} question(s) — that fills the ${target}-question game. Delete some first if you want fresh AI ones.`);
  }

  const btn = $('aiGenBtn');
  btn.disabled = true;
  let added = 0;
  let emptyBatches = 0;   // consecutive batches that produced nothing new
  let attempts = 0;       // hard cap so we never loop forever

  try {
    while (needed > 0 && emptyBatches < 3 && attempts < 15) {
      attempts++;
      // ask for a few extra to compensate for duplicates/invalid ones (server caps at 25)
      const batch = Math.min(25, needed + 3);
      btn.innerHTML = `<i class="fas fa-spinner fa-spin"></i> Generating... ${added}/${added + needed} done`;

      const r = await fetch('/api/game/ai-questions', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: currentUser.username, topic, language, count: batch, difficulty,
          // tell the AI which questions already exist so it doesn't repeat them
          avoid: list.map(q => q.question)
        })
      });
      const d = await r.json();
      if (!d.success) { alert(d.message || 'AI generation failed'); break; }

      // skip duplicates (double safety on top of the avoid list)
      let newThisBatch = 0;
      d.questions.forEach(q => {
        if (needed - newThisBatch <= 0) return; // don't overfill past the game size
        const dup = list.some(x => x.question.trim().toLowerCase() === q.question.trim().toLowerCase());
        if (!dup) { list.push(q); newThisBatch++; }
      });
      added += newThisBatch;
      needed = target - list.length;
      renderCustomList();

      emptyBatches = newThisBatch === 0 ? emptyBatches + 1 : 0;
    }
  } catch (err) {
    alert('Network error: ' + err.message);
  }

  btn.disabled = false;
  btn.innerHTML = '<i class="fas fa-wand-magic-sparkles"></i> Generate with AI';
  if (added > 0 && needed === 0) {
    alert(`Done! Your list is complete: ${list.length}/${target} AI questions. Review below — you can delete any you don't like.`, 'success', 'AI Questions Ready');
  } else if (added > 0) {
    alert(`${added} questions added (${list.length}/${target}). The AI kept repeating itself for the rest — press Generate again to fill the remaining ${needed}, or they'll be filled randomly from the bank when you send.`, 'info');
  }
});

// ✍️ manual add
function readCustomForm() {
  const q = $('cq').value.trim();
  const options = [$('co1').value, $('co2').value, $('co3').value, $('co4').value]
    .map(v => v.trim()).filter(Boolean);
  const answer = $('ca').value.trim();
  const topic = $('ctopic').value.trim();
  const language = $('clang').value.trim();
  if (!q || options.length < 2 || !answer) {
    alert('A question, at least 2 options and the correct answer are required');
    return null;
  }
  if (!options.includes(answer)) {
    alert('The correct answer must exactly match one of the options');
    return null;
  }
  return { question: q, options, answer, topic, language };
}

function clearCustomForm() {
  ['cq','co1','co2','co3','co4','ca','ctopic','clang'].forEach(id => $(id).value = '');
}

$('addCustomQBtn').addEventListener('click', () => {
  const data = readCustomForm();
  if (!data) return;
  targetList().push(data);
  clearCustomForm();
  renderCustomList();
});

function renderCustomList() {
  const list = targetList();
  const el = $('customQList');
  el.innerHTML = '';
  if (list.length) {
    const head = document.createElement('div');
    head.className = 'empty-note';
    head.innerHTML = `<strong>${list.length}</strong> question(s) in your list — the rest (if any) will be filled randomly from the bank.`;
    el.appendChild(head);
  }
  list.forEach((q, i) => {
    const div = document.createElement('div');
    div.className = 'custom-q-item';
    div.innerHTML = `
      <span><strong>${i + 1}.</strong> ${escapeHtml(q.question)}
        ${q.topic ? `<em class="q-tag">${escapeHtml(q.topic)}</em>` : ''}
        ${q.language ? `<em class="q-tag">${escapeHtml(q.language)}</em>` : ''}
        <br><small class="answer-preview"><i class="fas fa-check"></i> Answer: <strong>${escapeHtml(q.answer)}</strong> <em>(only you can see this — your opponent gets the question only)</em></small>
      </span>
      <button class="btn btn-secondary btn-small" data-i="${i}"><i class="fas fa-trash"></i></button>`;
    div.querySelector('button').onclick = () => { list.splice(i, 1); renderCustomList(); };
    el.appendChild(div);
  });
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

// ---------- create challenge ----------
$('sendChallengeBtn').addEventListener('click', () => {
  const opponent = $('opponentSelect').value;
  if (!opponent) return alert('Please select an opponent');
  const body = {
    challenger: currentUser.username,
    opponent,
    questionCount: Number($('qCount').value),
    customQuestions: $('qSource').value === 'custom' ? customQuestions : []
  };
  fetch('/api/game/create', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  }).then(r => r.json()).then(d => {
    if (d.success) {
      alert(`Challenge sent! The game will start once ${opponent} accepts.`);
      customQuestions = [];
      renderCustomList();
      loadMyGames();
    } else alert(d.message || 'Error');
  });
});

// ---------- my games ----------
$('refreshGamesBtn').addEventListener('click', loadMyGames);

function loadMyGames() {
  fetch(`/api/games/${encodeURIComponent(currentUser.username)}`)
    .then(r => r.json()).then(d => {
      const el = $('myGamesList');
      el.innerHTML = '';
      const games = d.games || [];
      if (!games.length) {
        el.innerHTML = '<div class="empty-note">No games yet — send a challenge above!</div>';
        return;
      }
      games.forEach(g => el.appendChild(renderGameCard(g)));
    });
}

function statusBadge(g) {
  const map = {
    pending: ['pending', 'Pending'],
    active: ['active', 'Active'],
    finished: ['finished', 'Finished'],
    declined: ['declined', 'Declined'],
    cancelled: ['declined', 'Cancelled']
  };
  const [cls, label] = map[g.status] || ['pending', g.status];
  return `<span class="badge badge-${cls}">${label}</span>`;
}

function renderGameCard(g) {
  const me = g.challenger.username === currentUser.username ? g.challenger : g.opponent;
  const them = g.challenger.username === currentUser.username ? g.opponent : g.challenger;
  const iAmChallenger = g.challenger.username === currentUser.username;

  const div = document.createElement('div');
  div.className = 'game-card';

  let body = `
    <div class="game-card-top">
      <strong><i class="fas fa-khanda"></i> ${escapeHtml(g.challenger.username)} vs ${escapeHtml(g.opponent.username)}</strong>
      ${statusBadge(g)}
    </div>
    <small>${g.settings.questionCount} questions · ${g.settings.timePerQuestion}s/question · ${new Date(g.createdAt).toLocaleString()}</small>
  `;

  const actions = document.createElement('div');
  actions.className = 'game-card-actions';

  if (g.status === 'pending') {
    if (iAmChallenger) {
      body += `<div class="game-note">Waiting for ${escapeHtml(them.username)} to accept...</div>`;
      addBtn(actions, 'Cancel', 'btn-secondary', () => cancelGame(g.id), 'fa-times');
    } else {
      body += `<div class="game-note">${escapeHtml(them.username)} has challenged you! When you accept, you'll build the question set they will play.</div>`;
      addBtn(actions, 'Accept', 'btn-primary', () => startAcceptFlow(g), 'fa-check');
      addBtn(actions, 'Decline', 'btn-secondary', () => declineGame(g.id), 'fa-times');
    }
  } else if (g.status === 'active') {
    if (g.deadline) {
      const msLeft = new Date(g.deadline) - Date.now();
      if (msLeft > 0) {
        const m = Math.floor(msLeft / 60000), s = Math.floor((msLeft % 60000) / 1000);
        body += `<div class="game-note">⏳ Game auto-finishes in <strong>${m}m ${s}s</strong> — play before time runs out!</div>`;
      } else {
        body += `<div class="game-note">⏳ Time is up — refresh to see the final result.</div>`;
      }
    }
    if (!me.finished) {
      addBtn(actions, 'Play Now!', 'btn-primary', () => startPlaying(g.id), 'fa-play');
    } else {
      body += `<div class="game-note">Your score: <strong>${me.score}</strong> points (${me.correct}/${me.total} correct). Waiting for ${escapeHtml(them.username)} to play...</div>`;
    }
  } else if (g.status === 'finished' && g.result) {
    if (g.result.draw) {
      body += `<div class="game-result draw"><i class="fas fa-handshake"></i> Draw! Both scored ${g.result.championPoints} points (+1 ⭐ each)</div>`;
    } else {
      const won = g.result.champion === currentUser.username;
      body += `<div class="game-result ${won ? 'won' : 'lost'}">
        <i class="fas fa-trophy"></i> Champion: <strong>${escapeHtml(g.result.champion)}</strong>
        (${g.result.championPoints} vs ${g.result.runnerUpPoints} points)
        ${won ? ' — You won! +3 ⭐' : ''}
      </div>`;
    }
  }

  div.innerHTML = body;
  if (actions.children.length) div.appendChild(actions);
  return div;
}

function addBtn(parent, text, cls, onclick, icon) {
  const b = document.createElement('button');
  b.className = `btn ${cls} btn-small`;
  b.innerHTML = `<i class="fas ${icon}"></i> ${text}`;
  b.onclick = onclick;
  parent.appendChild(b);
}

function cancelGame(id) {
  customConfirm('Cancel this challenge?').then(ok => {
    if (!ok) return;
    fetch('/api/game/cancel', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameId: id, username: currentUser.username })
    }).then(r => r.json()).then(d => { alert(d.success ? 'Challenge cancelled' : d.message); loadMyGames(); });
  });
}

function declineGame(id) {
  customConfirm('Decline this challenge?').then(ok => {
    if (!ok) return;
    fetch('/api/game/decline', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameId: id, username: currentUser.username })
    }).then(r => r.json()).then(d => { alert(d.success ? 'Challenge declined' : d.message); loadMyGames(); });
  });
}

// ---------- accept flow (opponent builds challenger's set) ----------
function startAcceptFlow(g) {
  customConfirm(
    `Accepting will create the ${g.settings.questionCount}-question set that ${g.challenger.username} will play.\n\nDo you want to add your own or AI questions? (Cancel = fill everything randomly from the bank)`,
    'question', 'Accept Challenge'
  ).then(wantsCustom => {
    if (wantsCustom) {
      acceptingGameId = g.id;
      acceptingGameCount = g.settings.questionCount;
      acceptCustomQuestions = [];
      $('qSource').value = 'custom';
      $('customBuilder').classList.remove('hidden');
      renderCustomList();
      alert('Add questions below (manually or with AI), then press "Finish Accept".', 'info');
      showAcceptFinishBtn(g.id);
      $('customBuilder').scrollIntoView({ behavior: 'smooth' });
    } else {
      doAccept(g.id, []);
    }
  });
}

function showAcceptFinishBtn(gameId) {
  let btn = $('finishAcceptBtn');
  if (!btn) {
    btn = document.createElement('button');
    btn.id = 'finishAcceptBtn';
    btn.className = 'btn btn-primary btn-large';
    btn.innerHTML = '<i class="fas fa-check-double"></i> Finish Accept';
    $('customBuilder').appendChild(btn);
  }
  btn.classList.remove('hidden');
  btn.onclick = () => doAccept(gameId, acceptCustomQuestions);
}

function doAccept(gameId, customQs) {
  fetch('/api/game/accept', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ gameId, username: currentUser.username, customQuestions: customQs })
  }).then(r => r.json()).then(d => {
    if (d.success) {
      alert('Game is now active! Click "Play Now!" whenever you are ready.');
      acceptingGameId = null;
      acceptingGameCount = null;
      acceptCustomQuestions = [];
      const btn = $('finishAcceptBtn');
      if (btn) btn.classList.add('hidden');
      $('customBuilder').classList.add('hidden');
      $('qSource').value = 'bank';
      renderCustomList();
      loadMyGames();
    } else alert(d.message || 'Error');
  });
}

// ---------- playing ----------
function startPlaying(gameId) {
  fetch(`/api/game/${encodeURIComponent(gameId)}/play?username=${encodeURIComponent(currentUser.username)}`)
    .then(r => r.json()).then(d => {
      if (!d.success) return alert(d.message || 'Error');
      play = {
        gameId,
        questions: d.questions,
        timeLimit: d.settings.timePerQuestion,
        index: 0,
        score: 0,
        answers: [],
        timerInterval: null,
        qStart: 0
      };
      $('playSection').classList.remove('hidden');
      $('playSection').scrollIntoView({ behavior: 'smooth' });
      showQuestion();
    });
}

function showQuestion() {
  const q = play.questions[play.index];
  $('playProgress').innerText = `Question ${play.index + 1} / ${play.questions.length}`;
  $('playScore').innerHTML = `<i class="fas fa-bolt"></i> ${play.score} points`;
  $('questionMeta').innerHTML =
    (q.topic ? `<span class="q-tag">${escapeHtml(q.topic)}</span>` : '') +
    (q.language ? `<span class="q-tag">${escapeHtml(q.language)}</span>` : '');
  $('questionText').innerText = q.question;

  const wrap = $('optionsWrap');
  wrap.innerHTML = '';
  q.options.forEach(opt => {
    const b = document.createElement('button');
    b.className = 'option-btn';
    b.innerText = opt;
    b.onclick = () => answerQuestion(opt);
    wrap.appendChild(b);
  });

  // per-question countdown
  play.qStart = Date.now();
  let left = play.timeLimit;
  updateTimerUI(left);
  clearInterval(play.timerInterval);
  play.timerInterval = setInterval(() => {
    left -= 0.1;
    if (left <= 0) {
      clearInterval(play.timerInterval);
      answerQuestion(null); // time out
    } else {
      updateTimerUI(left);
    }
  }, 100);
}

function updateTimerUI(left) {
  const pct = Math.max(0, (left / play.timeLimit) * 100);
  const bar = $('timerBar');
  bar.style.width = pct + '%';
  bar.classList.toggle('danger', pct < 30);
  $('timerText').innerText = `⏱ ${Math.ceil(left)} seconds`;
}

function answerQuestion(answer) {
  clearInterval(play.timerInterval);
  const q = play.questions[play.index];
  const timeTaken = Math.min(play.timeLimit, (Date.now() - play.qStart) / 1000);
  play.answers.push({ id: q.id, answer, timeTaken: Number(timeTaken.toFixed(1)) });

  play.index++;
  if (play.index < play.questions.length) {
    showQuestion();
  } else {
    submitGame();
  }
}

function submitGame() {
  $('optionsWrap').innerHTML = '<div class="empty-note">Submitting your answers...</div>';
  fetch('/api/game/submit', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ gameId: play.gameId, username: currentUser.username, answers: play.answers })
  }).then(r => r.json()).then(d => {
    $('playSection').classList.add('hidden');
    if (!d.success) return alert(d.message || 'Submit error');

    // update stars locally
    currentUser.stars = d.stars;
    localStorage.setItem('currentUser', JSON.stringify(currentUser));

    let msg = `Your score: ${d.score} points\nCorrect answers: ${d.correct}/${d.total}`;
    if (d.gameFinished && d.result) {
      if (d.result.draw) msg += `\n\n🤝 It's a draw! You both earned +1 ⭐.`;
      else if (d.result.champion === currentUser.username) msg += `\n\n🏆 You are the CHAMPION! +3 ⭐\n(${d.result.championPoints} vs ${d.result.runnerUpPoints})`;
      else msg += `\n\nChampion: ${d.result.champion} (${d.result.championPoints} vs ${d.result.runnerUpPoints})`;
    } else {
      msg += `\n\nThe result will be revealed once your opponent finishes playing.`;
    }
    alert(msg, 'success', 'Game Complete!');
    play = null;
    loadMyGames();
    loadLeaderboard();
  });
}

// ---------- leaderboard ----------
function loadLeaderboard() {
  fetch('/api/leaderboard').then(r => r.json()).then(d => {
    const ch = $('championsList');
    ch.innerHTML = '';
    if (!d.champions || !d.champions.length) {
      ch.innerHTML = '<div class="empty-note">No finished games yet.</div>';
    } else {
      d.champions.slice(0, 10).forEach((c, i) => {
        const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `${i + 1}.`;
        const div = document.createElement('div');
        div.className = 'lb-row' + (i === 0 ? ' lb-top' : '');
        div.innerHTML = `
          <span class="lb-rank">${medal}</span>
          <span class="lb-name">${escapeHtml(c.username)}</span>
          <span class="lb-stat"><i class="fas fa-trophy"></i> ${c.wins} wins</span>
          <span class="lb-stat"><i class="fas fa-bolt"></i> ${c.totalPoints} points</span>
          <span class="lb-stat"><i class="fas fa-gamepad"></i> ${c.gamesPlayed} games</span>`;
        ch.appendChild(div);
      });
    }

    const rg = $('recentGamesList');
    rg.innerHTML = '';
    if (!d.recentGames || !d.recentGames.length) {
      rg.innerHTML = '<div class="empty-note">No recent games.</div>';
    } else {
      d.recentGames.forEach(e => {
        const [p1, p2] = e.players;
        const div = document.createElement('div');
        div.className = 'lb-game';
        div.innerHTML = `
          <div>
            ${e.draw
              ? `<strong><i class="fas fa-handshake"></i> Draw</strong> — ${escapeHtml(p1.username)} & ${escapeHtml(p2.username)}`
              : `<strong><i class="fas fa-trophy" style="color:#fbbf24"></i> ${escapeHtml(e.champion)}</strong> defeated ${escapeHtml(e.runnerUp)}`}
          </div>
          <small>${escapeHtml(p1.username)}: ${p1.points} pts (${p1.correct}/${p1.total}) · ${escapeHtml(p2.username)}: ${p2.points} pts (${p2.correct}/${p2.total})</small>
          <small>${e.settings.questionCount} questions · ${e.settings.timePerQuestion}s/question · ${new Date(e.date).toLocaleString()}</small>`;
        rg.appendChild(div);
      });
    }
  });
}

init();